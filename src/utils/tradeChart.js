// What the chart of one journal trade shows: where its prices come from, which
// timeframes suit it, its lines and its marks. Pure: no network, no chart.

import { initialStopLoss, isClosedTrade, positionUnits } from './calculations';
import { isDemoTrade } from './demoData';
import { fillsOrder, mayWait } from './limitOrders';
import { shortR } from './replayDraft';
import {
  DAY_MS, REPLAY_TIMEFRAMES, TF_MS, baseTimeframe, historyStart, marketOpen, nativeTimeframes, replayTimeframe, resolveReplayMarket,
} from './replayMarket';
import { stockSymbol, usMarketSession } from './stocks';
import { asList } from './tradeLists';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

const num = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};
const toMs = (value) => {
  if (!value) return null;
  // '2026-12-01' alone is that day here, and not midnight in London.
  const date = value.toDate ? value.toDate() : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value);
  const ms = date.getTime();
  return Number.isFinite(ms) ? ms : null;
};
const signOf = (trade) => (trade.direction === 'short' ? -1 : 1);

// ── Prices ──────────────────────────────────────────────────────────────

// The Worker serves these by the index itself, in the hours of its exchange.
export const EUROPE = { GER40: 'מדד DAX', UK100: 'מדד FTSE' };
const yahoo = (asset, symbol, label = 'Yahoo') => ({ id: 'worker', asset, symbol, label });
const bybit = (symbol, category = 'linear') => ({ id: 'bybit', category, symbol, label: category === 'spot' ? 'Bybit ספוט' : 'Bybit' });

function stockMarket(trade) {
  const symbol = stockSymbol(trade.pair || trade.symbol);
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(symbol)) return null;
  // BRK.B is a class of an American share. TEVA.TA and SAP.DE trade elsewhere.
  const share = symbol.replace(/\.([AB])$/, '-$1');
  return {
    symbol, kind: share.includes('.') ? 'world' : 'stock', decimals: num(trade.entryPrice) < 1 ? 4 : 2, sources: [yahoo('stocks', share)],
  };
}

/**
 * { symbol, kind, decimals, sources, near } of a trade, or null when no source
 * has its prices. `near`: the source is not the instrument itself but one that
 * moves with it, some points away, so the candles are moved to the trade.
 */
export function tradeMarket(trade) {
  if (!trade || isDemoTrade(trade)) return null;
  if (trade.assetClass === 'stocks') return stockMarket(trade);
  const typed = String(trade.contract?.symbol || trade.pair || trade.symbol || '').toUpperCase();
  const compact = typed.replace(/[^A-Z0-9]/g, '');
  if (EUROPE[compact]) return { symbol: compact, kind: 'world', decimals: 1, near: true, sources: [yahoo('futures', compact, EUROPE[compact])] };
  // ESH7 is the March contract of ES. The history is one line of all of them.
  const root = trade.assetClass === 'futures_cme' ? compact.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, '') : typed;
  const market = resolveReplayMarket(typed);
  const known = market && market.kind !== 'stock' ? market : resolveReplayMarket(root);
  if (known && known.kind !== 'stock') {
    // Bybit's gold follows the spot price, now too. The future is late, and further from it.
    const sources = known.kind === 'metal' ? [...known.sources].reverse() : [...known.sources];
    // Hyperliquid's kPEPE is a thousand coins, like Bybit's 1000PEPE.
    const thousand = compact.match(/^K([A-Z]{3,}?)(USDT|USDC|PERP)?$/);
    if (known.kind === 'crypto' && thousand) sources.push(bybit(`1000${thousand[1]}USDT`));
    return { ...known, sources, near: ['metal', 'index', 'future'].includes(known.kind) };
  }
  if (trade.assetClass === 'futures_cme' || !/^[A-Z0-9]{2,20}$/.test(compact)) return null;
  // A coin that is not in our list, or one priced in another coin (ETHBTC).
  return { symbol: typed, kind: 'crypto', decimals: null, near: false, sources: [bybit(`${compact}USDT`), bybit(`${compact}USDT`, 'spot'), bybit(compact, 'spot')] };
}

// ── Times ───────────────────────────────────────────────────────────────

const isMidnight = (ms) => {
  const d = new Date(ms);
  return !d.getHours() && !d.getMinutes() && !d.getSeconds();
};

/**
 * When a trade went in and out, and at which prices. Times are in ms, and null
 * when nobody wrote them down.
 * @returns { open, days, entryAt, closedAt, entries: [{ at, price }], exits: [{ at, price, percent }] }, or
 *   null without an entry. `days`: the dates came without an hour, as in some reports.
 */
export function tradeTimes(trade) {
  const start = toMs(trade?.entryDate);
  const price = num(trade?.entryPrice);
  if (start === null || !(price > 0)) return null;
  const open = !isClosedTrade(trade);
  const end = toMs(trade.exitDate);
  const days = !open && end !== null && isMidnight(start) && isMidnight(end);
  // In the evening here every market is on the candle of that date.
  const at = (ms) => (days && ms !== null ? ms + 18 * HOUR : ms);
  const after = (ms) => (ms === null ? null : Math.max(at(start), at(ms)));

  const fills = asList(trade.entries).map((e) => ({ at: at(toMs(e?.date) ?? start), price: num(e?.price) })).filter((e) => e.price > 0);
  const parts = asList(trade.exits).map((e) => ({ at: after(toMs(e?.date) ?? end), price: num(e?.price), percent: num(e?.percent) })).filter((e) => e.price > 0);
  const exits = parts.length ? parts : num(trade.exitPrice) > 0 ? [{ at: after(end), price: num(trade.exitPrice), percent: 100 }] : [];
  const closes = open ? [] : [after(end), ...exits.map((e) => e.at)].filter((ms) => ms !== null);
  return {
    open, days, entryAt: at(start), closedAt: closes.length ? Math.max(...closes) : null, entries: fills.length ? fills : [{ at: at(start), price }], exits,
  };
}

// ── Timeframes ──────────────────────────────────────────────────────────

const OFFERED = ['1m', '5m', '15m', '1H', '4H', '1D'];
// A closed trade longer than this many candles would take many screens to cross.
const MOST_BARS = 3000;
// How much of a day, and of a week, a market trades.
const NIGHTS = { stock: 0.27, world: 0.35 };
const WEEKENDS = 5 / 7;

/** A stretch of time without the nights and weekends in it, more or less. */
function tradedTime(span, kind) {
  if (kind === 'crypto') return span;
  return span * (span >= DAY_MS ? NIGHTS[kind] || 1 : 1) * (span >= 4 * DAY_MS ? WEEKENDS : 1);
}

/**
 * The timeframes to choose from, fine to coarse. The one the trade was planned
 * on is always among them, when the source still has it for that date.
 */
export function chartTimeframes({ market, source, times, own, now = Date.now() }) {
  if (times.days) return ['1D'];
  const natives = nativeTimeframes(market.kind, source);
  const mine = replayTimeframe(own);
  return REPLAY_TIMEFRAMES.filter((tf) => OFFERED.includes(tf) || tf === mine).filter((tf) => {
    // An open trade is looked at from now, and there every source has all of them.
    if (times.open) return true;
    const start = historyStart(source, baseTimeframe([tf], natives), now) ?? 0;
    return start <= times.entryAt && ((times.closedAt ?? times.entryAt) - times.entryAt) / TF_MS[tf] <= MOST_BARS;
  });
}

/**
 * The timeframe a trade is first shown on: its own when that shows all of it,
 * or the finest one that does so well.
 * @param fits how many candles of a trade the screen has room for
 */
export function firstTimeframe({ timeframes, times, kind, own, fits, now = Date.now() }) {
  const span = (times.open ? now : times.closedAt ?? times.entryAt) - times.entryAt;
  const bars = (tf) => tradedTime(span, kind) / TF_MS[tf];
  const mine = replayTimeframe(own);
  // Closed in the minute it was opened: nobody wrote down when it really closed.
  const short = !times.open && span < 2 * MIN;
  if (timeframes.includes(mine) && bars(mine) <= fits * 1.3 && (times.open || short || bars(mine) >= 2)) return mine;
  // A trade that has just been opened is not looked at by the minute.
  const least = short ? 15 * MIN : times.open ? 5 * MIN : 0;
  const list = timeframes.filter((tf) => TF_MS[tf] >= least);
  return list.find((tf) => bars(tf) <= fits * 0.7) || timeframes[timeframes.length - 1];
}

// ── The trade against the market ────────────────────────────────────────

/** Lowest and highest price around a moment, give or take a minute or two: people round the time. */
function rangeAt(candles, tf, at) {
  let low = Infinity;
  let high = -Infinity;
  for (const c of candles) {
    if (c.t >= at + 2 * MIN || c.t + TF_MS[tf] <= at - MIN) continue;
    low = Math.min(low, c.l);
    high = Math.max(high, c.h);
  }
  return high >= low ? { low, high } : null;
}

// Gold and index futures stand up to about 2% from the spot price. More than
// this is a mistake in the trade and not a distance between two markets.
const MOST_SHIFT = 0.03;

/**
 * How much to add to the candles of a future so they pass through the prices of
 * the trade. 0 when they already do. Null when there is nothing to compare, or
 * when the trade is too far from the market.
 */
export function priceShift(fills, candles, tf) {
  let low = -Infinity;
  let high = Infinity;
  for (const { at, price } of fills) {
    const range = at === null ? null : rangeAt(candles, tf, at);
    if (!range) continue;
    const [from, to] = [price - range.high, price - range.low];
    // The distance changes over weeks. The first fill decides.
    if (from > high || to < low) continue;
    low = Math.max(low, from);
    high = Math.min(high, to);
  }
  if (low === -Infinity) return null;
  if (low <= 0 && high >= 0) return 0;
  const shift = (low + high) / 2;
  return Math.abs(shift) <= fills[0].price * MOST_SHIFT ? shift : null;
}

/**
 * How the entry sits with the candles: 'ok', 'off' when that price was not
 * traded at that time, 'far' when it is nowhere near the market (another
 * instrument, a split of the share), or null when there is nothing to compare.
 */
export function entryFit({ times, candles, tf, kind }) {
  const { at, price } = times.entries[0];
  const range = rangeAt(candles, tf, at);
  if (!range) return null;
  const gap = Math.max(range.low - price, price - range.high, 0);
  if (gap > price * 0.25 || gap > range.high * 0.25) return 'far';
  // Before the bell and after it shares trade too, and these candles do not have it.
  if (!marketOpen(at, kind)) return 'ok';
  return gap > Math.max(price * (kind === 'forex' ? 0.001 : 0.002), (range.high - range.low) * 0.25) ? 'off' : 'ok';
}

/** A limit order whose price did not come since it was written down. */
export function waitsForEntry({ trade, times, candles, tf }) {
  if (!mayWait(trade)) return false;
  return !candles.some((c) => {
    if (c.t + TF_MS[tf] <= times.entryAt) return false;
    // The journal looked inside this candle already: its price came only before the order did.
    const before = trade.limitTriggered === false && c.t < times.entryAt;
    return fillsOrder(trade, before ? { l: c.c, h: c.c } : c);
  });
}

/**
 * What an open trade makes at `price`, before costs.
 * @returns { pnl, r }: `pnl` in the currency of the trade, or null without a size. `r` is null without a stop.
 */
export function floatingResult(trade, price) {
  const entry = num(trade?.entryPrice);
  if (!(entry > 0) || !(price > 0)) return null;
  const move = signOf(trade) * (price - entry);
  const stop = initialStopLoss(trade);
  const units = positionUnits(trade);
  return { pnl: units > 0 ? move * units : null, r: stop ? move / Math.abs(entry - stop) : null };
}

// ── Lines and marks ─────────────────────────────────────────────────────

const toneOf = (move) => (move > 0 ? 'profit' : move < 0 ? 'loss' : 'flat');
const MOST_LINES = 3;

/**
 * What to draw of a trade, for the chart of the simulator.
 * @param waits the entry is an order that was not filled yet
 * @returns { lines, box, marks: { entries, exits } }
 */
export function tradeDrawing(trade, times, { waits = false } = {}) {
  const sign = signOf(trade);
  const entry = num(trade.entryPrice);
  const first = initialStopLoss(trade);
  const risk = first ? Math.abs(entry - first) : 0;
  const move = (price) => sign * (price - entry);
  const inR = (price) => (risk ? shortR(move(price) / risk) : '');
  const near = (a, b) => Math.abs(a - b) <= Math.max(risk * 0.03, entry * 0.0001);
  const targets = [...new Set([...asList(trade.tps).map(num), num(trade.takeProfit)])]
    .filter((price) => price > 0 && move(price) > 0)
    .sort((a, b) => move(a) - move(b));

  const lines = [{ id: 'entry', price: entry, tone: 'entry', words: waits ? 'כניסה בלימיט' : 'כניסה', number: '', dashed: waits }];
  const marks = {
    entries: waits ? [] : times.entries,
    exits: times.exits.filter((e) => e.at !== null).map(({ at, price }) => ({ at, price, tone: toneOf(move(price)) })),
  };

  if (times.open) {
    const stop = num(trade.stopLoss) || first;
    if (stop > 0) lines.push({ id: 'stop', price: stop, tone: 'stop', words: 'סטופ', number: inR(stop), dashed: false });
    targets.forEach((price, i) => lines.push({ id: `target:${i}`, price, tone: 'target', words: targets.length > 1 ? `TP${i + 1}` : 'יעד', number: inR(price), dashed: false }));
    return {
      lines, marks, box: { at: times.entryAt, until: null, entry, stop: stop > 0 && move(stop) < 0 ? stop : undefined, target: targets[targets.length - 1] },
    };
  }

  // Fills of one exit at one price are one line. Its name is the one the details use.
  const exits = [];
  times.exits.forEach(({ price, percent }, i) => {
    const same = exits.find((e) => near(e.price, price));
    if (same) same.percent += percent;
    else exits.push({ price, percent, name: `TP${i + 1}` });
  });
  const many = exits.length > MOST_LINES;
  const shown = many ? [{ price: num(trade.exitPrice), percent: 100 }].filter((e) => e.price > 0) : exits;
  const atStop = (price) => first > 0 && near(price, first);
  if (first && !shown.some((e) => atStop(e.price))) lines.push({ id: 'stop', price: first, tone: 'stop', words: 'סטופ', number: '', dashed: true });
  shown.forEach(({ price, percent, name }, i) => lines.push({
    id: `exit:${i}`,
    price,
    tone: toneOf(move(price)),
    words: many ? 'יציאה ממוצעת' : atStop(price) ? 'יציאה בסטופ' : shown.length > 1 ? name : 'יציאה',
    number: shown.length > 1 && percent > 0 ? `${Math.round(percent)}%` : '',
    dashed: false,
  }));
  // Targets it did not get to.
  targets.filter((price) => !exits.some((e) => near(e.price, price) || move(e.price) > move(price)))
    .forEach((price, i) => lines.push({ id: `target:${i}`, price, tone: 'target', words: 'יעד', number: '', dashed: true }));

  const prices = exits.map((e) => e.price);
  const best = Math.max(0, ...[...prices, ...targets].map(move));
  const worst = Math.min(0, ...prices.map(move));
  return {
    lines,
    marks,
    box: {
      at: times.entryAt,
      until: times.closedAt,
      entry,
      stop: first || (worst < 0 ? entry + sign * worst : undefined),
      target: best > 0 ? entry + sign * best : undefined,
    },
  };
}

// ── Words ───────────────────────────────────────────────────────────────

/** 'live' while the price of an open trade streams in, 'closed' when its market is closed, or null. */
export function freshness({ source, kind, streaming, now = Date.now() }) {
  const open = kind === 'stock' ? usMarketSession(new Date(now)) === 'REGULAR' : marketOpen(now, kind);
  if (!open) return 'closed';
  return source.id === 'bybit' && streaming ? 'live' : null;
}

/** A line under the chart, when there is something to know about it. Null when there is not. */
export function chartNote({ market, source, times, fit, now = Date.now() }) {
  if (fit === 'off') return 'מחיר הכניסה לא מתאים לשעה שנרשמה. אפשר לתקן את התאריך והשעה בעריכה.';
  // Yahoo gets futures ten minutes late, and exchanges out of America a quarter of an hour.
  const late = source.id !== 'worker' ? 0 : market.kind === 'world' ? 15 : source.asset === 'futures' ? 10 : 0;
  if (times.open && late) return `המחירים ${market.near ? `לפי ${source.label}, ` : ''}באיחור של כ-${late} דקות.`;
  if (market.near && source.id === 'worker') return `המחירים לפי ${source.label}, מותאמים למחיר של העסקה.`;
  if (!times.open && !times.days && historyStart(source, '5m', now) > times.entryAt) return 'לעסקה מלפני יותר מ-60 יום יש רק נרות של שעה ומעלה.';
  return null;
}
