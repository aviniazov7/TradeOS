// Closed MetaTrader 5 positions → journal trades.
//
// The TradeOS program in MetaTrader (src/assets/mt5/TradeOS.mq5) sends every
// deal of a position that closed, as the terminal recorded it. One position
// becomes one trade. A netting account can turn a position around in a single
// deal; each direction is then its own trade. Pure, so the Worker and the
// tests run the same code.

import { isStopOnRiskSide } from './calculations';
import {
  closestPointValue, MT5_SYNC_SOURCE, mt5ExternalId, mtInstrumentFor, mtPlainSymbol, paidPointValue,
} from './mtStatement';
import { getSessionFromDate } from './sessions';
import { costFields } from './tradeCosts';

const MAX_POSITIONS = 40;
const MAX_DEALS = 500;
const MAX_PARTS = 10; // fills or exits kept one by one; more than that and only the average is kept
const DUST = 1e-7;

const DEAL_TYPES = new Set(['buy', 'sell']);
const DEAL_ENTRIES = new Set(['in', 'out', 'inout', 'out_by']);

/** Cent accounts count in hundredths. Their amounts are kept in whole money. */
const CENT_CURRENCIES = { USC: 'USD', EUC: 'EUR', GBC: 'GBP' };

/** What closed the position, as MetaTrader names it → what the journal keeps (CLOSE_REASON_LABELS). */
const CLOSE_REASONS = {
  sl: 'stop', tp: 'target', so: 'stopout', expert: 'expert', client: 'manual', mobile: 'manual', web: 'manual',
};

const text = (value, max) => String(value ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, max);
const number = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const digits = (value) => (/^\d{1,20}$/.test(String(value ?? '')) ? String(value) : '');
const tidy = (n, places = 8) => Number(n.toFixed(places)) || 0;
const price = (n) => Number(n.toPrecision(10));

function readDeal(raw, unit) {
  const deal = {
    ticket: digits(raw?.deal),
    time: Math.floor(number(raw?.time)),
    type: text(raw?.type, 10),
    entry: text(raw?.entry, 10),
    volume: tidy(number(raw?.volume)),
    price: number(raw?.price),
    sl: Math.max(0, number(raw?.sl)),
    tp: Math.max(0, number(raw?.tp)),
    commission: number(raw?.commission) * unit,
    fee: number(raw?.fee) * unit,
    swap: number(raw?.swap) * unit,
    profit: number(raw?.profit) * unit,
    reason: text(raw?.reason, 12),
  };
  const ok = deal.ticket && deal.time > 0 && DEAL_TYPES.has(deal.type) && DEAL_ENTRIES.has(deal.entry)
    && deal.volume > 0 && deal.price > 0;
  return ok ? deal : null;
}

function readPosition(raw, unit) {
  const id = digits(raw?.id);
  const symbol = text(raw?.symbol, 60);
  const rows = Array.isArray(raw?.deals) ? raw.deals : [];
  const deals = rows.slice(0, MAX_DEALS).map((deal) => readDeal(deal, unit));
  return {
    id,
    symbol,
    stop: Math.max(0, number(raw?.stop)),
    deals,
    ok: !!id && !!symbol && rows.length > 0 && rows.length <= MAX_DEALS && deals.every(Boolean),
  };
}

function readSymbols(rows, unit) {
  const map = new Map();
  for (const raw of Array.isArray(rows) ? rows.slice(0, 200) : []) {
    const name = text(raw?.name, 60);
    if (!name) continue;
    map.set(name, {
      digits: Math.min(10, Math.max(0, Math.floor(number(raw.digits)))),
      contractSize: Math.max(0, number(raw.contract)),
      tickSize: Math.max(0, number(raw.tick)),
      tickValue: Math.max(0, number(raw.tickValue)) * unit,
      profitCurrency: text(raw.profit, 10).toUpperCase(),
    });
  }
  return map;
}

/** The program's message, checked and in one shape. Null when it is not one. */
export function readMt5Message(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const login = digits(body.account?.login);
  const server = text(body.account?.server, 80);
  if (!login || login === '0' || !server) return null;
  const positions = Array.isArray(body.positions) ? body.positions : [];
  if (positions.length > MAX_POSITIONS) return null;
  const currency = text(body.account.currency, 10).toUpperCase();
  const unit = CENT_CURRENCIES[currency] ? 0.01 : 1;
  return {
    program: text(body.program, 12),
    start: body.start === true,
    account: {
      login,
      server,
      company: text(body.account.company, 80),
      currency: CENT_CURRENCIES[currency] || currency,
      demo: text(body.account.mode, 10) !== 'real',
    },
    brokerTime: Math.floor(number(body.time?.broker)),
    computerUtc: Math.floor(number(body.time?.utc)),
    done: Math.max(0, Math.floor(number(body.done))),
    symbols: readSymbols(body.symbols, unit),
    positions: positions.map((position) => readPosition(position, unit)).filter((position) => position.id),
  };
}

const ticketOrder = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

const newLeg = (direction) => ({ direction, open: 0, entries: [], exits: [] });

/**
 * Deals of one position → its closed legs, in order.
 * `open`: something is still open. `broken`: an exit without its entry, which
 * is what an account with trimmed history returns.
 */
export function positionLegs(deals) {
  const legs = [];
  let leg = null;
  const ordered = [...deals].sort((a, b) => a.time - b.time || ticketOrder(a.ticket, b.ticket));
  for (const deal of ordered) {
    const direction = deal.type === 'sell' ? 'short' : 'long';
    const commission = deal.commission + deal.fee;
    if (deal.entry === 'in') {
      if (!leg) leg = newLeg(direction);
      leg.entries.push({ time: deal.time, price: deal.price, volume: deal.volume, commission, swap: deal.swap, sl: deal.sl, tp: deal.tp });
      leg.open = tidy(leg.open + deal.volume);
      continue;
    }
    if (!leg) return { legs, open: false, broken: true };
    if (deal.entry === 'inout') {
      // One deal closes the position and opens the opposite one. Its stop and
      // target belong to the new direction, and its costs to both by size.
      const closing = Math.min(leg.open, deal.volume);
      const opening = tidy(deal.volume - closing);
      leg.exits.push({
        time: deal.time, price: deal.price, volume: closing, profit: deal.profit,
        commission: commission * (closing / deal.volume), swap: deal.swap, sl: 0, tp: 0, reason: deal.reason,
      });
      legs.push(leg);
      leg = null;
      if (opening > DUST) {
        leg = newLeg(direction);
        leg.open = opening;
        leg.entries.push({
          time: deal.time, price: deal.price, volume: opening, commission: commission * (opening / deal.volume), swap: 0, sl: deal.sl, tp: deal.tp,
        });
      }
      continue;
    }
    leg.exits.push({
      time: deal.time, price: deal.price, volume: Math.min(leg.open, deal.volume), profit: deal.profit,
      commission, swap: deal.swap, sl: deal.sl, tp: deal.tp, reason: deal.reason,
    });
    leg.open = tidy(leg.open - deal.volume);
    if (leg.open <= DUST) {
      legs.push(leg);
      leg = null;
    }
  }
  return { legs, open: !!leg, broken: false };
}

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
const average = (rows) => price(rows.reduce((total, row) => total + row.price * row.volume, 0) / sum(rows, 'volume'));

/** Fills of one order arrive as several deals in the same second. Count them as one. */
function mergeParts(rows) {
  const parts = [];
  for (const row of rows) {
    const last = parts[parts.length - 1];
    if (last && last.time === row.time) {
      last.price = price((last.price * last.volume + row.price * row.volume) / (last.volume + row.volume));
      last.volume = tidy(last.volume + row.volume);
    } else {
      parts.push({ time: row.time, price: row.price, volume: row.volume });
    }
  }
  return parts;
}

/**
 * The account's money for one lot moving 1.0. A tick that is priced in the
 * account's own currency never changes, so it is exact. Otherwise the profit
 * the broker paid says it best: it holds the exchange rate of that moment.
 */
function pointValueOf({ leg, entryPrice, exitPrice, lots, info, spec, currency }) {
  const paid = paidPointValue({
    direction: leg.direction, entryPrice, exitPrice, lots, profit: sum(leg.exits, 'profit'),
  });
  const quoted = info?.tickSize > 0 && info.tickValue > 0 ? Number((info.tickValue / info.tickSize).toPrecision(8)) : 0;
  const sameMoney = !!info?.profitCurrency && info.profitCurrency === currency;
  const steady = sameMoney ? (quoted || info.contractSize) : 0;
  if (steady > 0) return closestPointValue(steady, paid);
  if (paid > 0) return paid;
  return quoted || spec?.pointValue || info?.contractSize || 1;
}

function stopsOf(leg, entryPrice, remembered) {
  const onRiskSide = (stop) => (isStopOnRiskSide(leg.direction, entryPrice, stop) ? stop : 0);
  const last = leg.exits[leg.exits.length - 1].sl;
  // A stop added right after the entry is not on the entry deal. The program
  // remembers the first one it saw while the position was open.
  const first = onRiskSide(leg.entries.find((e) => e.sl > 0)?.sl) || onRiskSide(remembered) || onRiskSide(last);
  return { originalStopLoss: price(first), stopLoss: price(last > 0 ? last : first) };
}

/** One closed leg → the trade the journal keeps. */
export function tradeFromLeg(position, { leg }, { symbols, currency, clock }) {
  const info = symbols?.get(position.symbol) || null;
  const lots = tidy(sum(leg.entries, 'volume'));
  const entryPrice = average(leg.entries);
  const exitPrice = average(leg.exits);
  const entryAt = clock.toUtc(leg.entries[0].time);
  const exitAt = clock.toUtc(leg.exits[leg.exits.length - 1].time);
  const spec = mtInstrumentFor(position.symbol);
  const pair = spec?.symbol || mtPlainSymbol(position.symbol) || position.symbol.slice(0, 30);
  const pointValue = pointValueOf({ leg, entryPrice, exitPrice, lots, info, spec, currency });
  const tickSize = info?.tickSize || (info?.digits ? 10 ** -info.digits : 0) || spec?.tickSize || 0.01;

  // MetaTrader writes a charge with a minus. On a trade a charge is a positive cost.
  const deals = [...leg.entries, ...leg.exits];
  const costs = costFields(-sum(deals, 'commission'), -sum(deals, 'swap'));

  const fills = mergeParts(leg.entries);
  const exits = mergeParts(leg.exits);
  const target = leg.exits[leg.exits.length - 1].tp || leg.entries[0].tp;
  const entryDate = new Date(entryAt * 1000);
  const closeReason = CLOSE_REASONS[leg.exits[leg.exits.length - 1].reason] || '';
  const foreign = Boolean(currency) && currency !== 'USD';

  return {
    pair,
    direction: leg.direction,
    orderType: 'market',
    marketType: 'futures',
    assetClass: 'futures_cme',
    strategy: '',
    timeframe: '',
    entryPrice,
    exitPrice,
    ...stopsOf(leg, entryPrice, position.stop),
    ...(target > 0 ? { takeProfit: price(target) } : {}),
    quantity: lots,
    leverage: 1,
    ...costs,
    contract: {
      symbol: pair, pointValue, tickSize: Number(tickSize.toPrecision(6)), contracts: lots, kind: 'cfd', ...(foreign ? { currency } : {}),
    },
    ...(fills.length > 1 && fills.length <= MAX_PARTS ? {
      entries: fills.map((f) => ({ price: f.price, quantity: f.volume, date: new Date(clock.toUtc(f.time) * 1000) })),
    } : {}),
    ...(exits.length > 1 && exits.length <= MAX_PARTS ? {
      exits: exits.map((e) => ({
        price: e.price, contracts: e.volume, percent: tidy((e.volume / lots) * 100, 2), date: new Date(clock.toUtc(e.time) * 1000),
      })),
    } : {}),
    pnlFromExchange: tidy(sum(leg.exits, 'profit')),
    entryDate,
    exitDate: new Date(exitAt * 1000),
    session: getSessionFromDate(entryDate) || '',
    notes: '',
    status: 'closed',
    source: MT5_SYNC_SOURCE,
    externalId: mt5ExternalId(position.id),
    ...(closeReason ? { closeReason } : {}),
    // Every amount is in the money of the account. tradeCurrency.js turns them into dollars.
    ...(foreign ? { accountCurrency: currency } : {}),
  };
}

/**
 * What closed in one position from the program: one leg, or one for every
 * direction it had. `index` numbers them for good, and a leg only closes after
 * the ones before it. The times are on the broker's clock.
 * @returns {{ legs: { position: string, index: number, openedAt: number, closedAt: number, leg: object }[],
 *   open: boolean, skipped: boolean }} `skipped`: the position could not be read whole.
 */
export function closedLegs(position) {
  if (!position.ok) return { legs: [], open: false, skipped: true };
  const { legs, open, broken } = positionLegs(position.deals);
  return {
    legs: legs.map((leg, index) => ({
      position: position.id,
      index,
      openedAt: leg.entries[0].time,
      closedAt: leg.exits[leg.exits.length - 1].time,
      leg,
    })),
    open,
    skipped: broken,
  };
}
