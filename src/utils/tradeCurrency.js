// A trade in dollars, whatever its instrument is quoted in.
//
// Price × size comes out in the quote currency: yen on USDJPY, pounds on
// EURGBP, euros on the DAX. The journal and the account are in dollars, so a
// contract is kept with the value of a point in dollars, at the rate of the day
// the trade closed. P&L, risk and size all follow from that number:
//
//   { pointValue: 657.89, currency: 'USD', quote: 'JPY', usdRate: 0.0065789 }
//
// There is one rate for the whole trade, so its R is what the prices say.
// Trades from before this file are in the quote currency. They are turned into
// dollars when they are read (tradeInDollars) and stay as they are on the server.

import {
  calculateFuturesNotional, calculateNetPnL, calculateWeightedExitPrice, getTradeResult, usesContractMath,
} from './calculations';
import { getContractSpec } from './constants';
import { costFields, tradeCosts } from './tradeCosts';

const DAY_MS = 86400000;
/** A weekend and a holiday beside it. */
const LOOK_BACK_DAYS = 7;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
// Ten digits: far below a cent, and 100,000 yen a point comes back as 100,000.
const tidy = (v) => Number(v.toPrecision(10));

/** 'YYYY-MM-DD' of a Date, a Firestore timestamp or an ISO string, '' for none. */
export function dayOf(value) {
  if (value == null || value === '') return '';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

const specOf = (trade) => getContractSpec(trade.pair || trade.symbol || trade.contract?.symbol);

/**
 * The currency the money of a trade is still in, '' once it is in dollars.
 *
 * A trade typed in the form names its currency. An import and an API call do
 * not: the listed value of a point (constants.js) is in the quote currency, and
 * any other value came from the broker, in the currency of the account.
 */
export function foreignQuote(trade) {
  if (!usesContractMath(trade)) return '';
  const { currency, pointValue } = trade.contract;
  if (currency) return currency === 'USD' ? '' : currency;
  const spec = specOf(trade);
  return spec?.currency && spec.currency !== 'USD' && num(pointValue) === spec.pointValue ? spec.currency : '';
}

/**
 * MetaTrader on an account in euros: every amount of the trade is in euros, also
 * the P&L that the broker paid, whatever the pair is quoted in.
 */
const inAccountMoney = (trade) => Boolean(trade.accountCurrency) && trade.accountCurrency === trade.contract?.currency;

/** On USDJPY the price is the rate. EURJPY and the DAX need the rate of the day. */
export const priceIsRate = (symbol, quote) => getContractSpec(symbol)?.symbol === `USD${quote}`;

/** Where the trade closed. One that is still running is counted from its entry. */
function closeOf(trade) {
  const exits = (Array.isArray(trade.exits) ? trade.exits : [])
    .map((e) => ({ price: num(e?.price), percent: num(e?.percent) }))
    .filter((e) => e.price > 0 && e.percent > 0);
  return {
    // A stored trade has the average of its exits in exitPrice.
    price: num(trade.exitPrice) || calculateWeightedExitPrice(exits) || num(trade.entryPrice),
    day: dayOf(trade.exitDate) || dayOf(trade.entryDate),
  };
}

/**
 * The rate the broker itself used: what it paid, over what the move is worth in
 * the quote currency. 0 when no broker paid, or when it is too little to divide.
 */
function paidRate(trade) {
  const paid = trade.pnlFromExchange;
  if (!isNumber(paid) || Math.abs(paid) < 1 || inAccountMoney(trade)) return 0;
  const move = (closeOf(trade).price - num(trade.entryPrice)) * (trade.direction === 'short' ? -1 : 1);
  const rate = paid / (move * num(trade.contract.pointValue) * num(trade.contract.contracts));
  return rate > 0 && Number.isFinite(rate) ? rate : 0;
}

/** What one unit of `quote` was worth in dollars when the trade closed. 0 while it is not known. */
function rateOf(trade, quote, rateOn) {
  const paid = paidRate(trade);
  if (paid) return paid;
  const { price, day } = closeOf(trade);
  if (priceIsRate(trade.pair || trade.symbol || trade.contract.symbol, quote)) return price > 0 ? 1 / price : 0;
  return (day && rateOn?.(quote, day)) || 0;
}

function dollarContract({ costs, ...contract }, quote, rate) {
  return { ...contract, pointValue: tidy(num(contract.pointValue) * rate), currency: 'USD', quote, usdRate: tidy(rate) };
}

// No rate yet. A file and the API do not say the currency of the P&L, and their
// costs are in dollars, so both are written down for the day there is one. What
// a broker paid is in dollars, so it goes on counting.
const waiting = (trade, quote) => (trade.contract.currency || isNumber(trade.pnlFromExchange)
  ? trade
  : { ...trade, contract: { ...trade.contract, currency: quote, costs: 'USD' } });

/** The contract as the instrument is listed, before it was turned into dollars. */
export function listedContract(contract) {
  if (!contract?.quote || !(contract.usdRate > 0)) return contract;
  const { quote, usdRate, ...rest } = contract;
  return { ...rest, pointValue: tidy(num(contract.pointValue) / usdRate), currency: quote };
}

/**
 * A trade on its way to the journal, with its contract in dollars. The costs,
 * and a P&L that a broker reported, are in dollars already. While the rate is
 * not known the contract says which currency it is in, and the trade is turned
 * when it is read. One that is still in the money of its account waits for that
 * too: its P&L has to be turned with it.
 *
 * @param {(currency: string, day: string) => number} [rateOn] see makeRateOn
 */
export function withDollarContract(trade, rateOn) {
  const quote = foreignQuote(trade);
  if (!quote || inAccountMoney(trade)) return trade;
  const rate = rateOf(trade, quote, rateOn);
  return rate ? { ...trade, contract: dollarContract(trade.contract, quote, rate) } : waiting(trade, quote);
}

/**
 * What the position is worth in dollars. A lot of USDJPY is 100,000 dollars at
 * any price; everything else is worth its price where it opened.
 */
export function contractNotional({ entryPrice, contract, pair, symbol }) {
  const { quote, usdRate, pointValue, contracts } = contract;
  const inDollars = usdRate > 0 && priceIsRate(pair || symbol || contract.symbol, quote);
  return calculateFuturesNotional(inDollars ? tidy(1 / usdRate) : entryPrice, pointValue, contracts);
}

const cents = (v) => Math.round(v * 100) / 100 || 0;

/** The costs at `rate`, in whole cents. A commission and a swap go on adding up to the total. */
function costsInDollars(trade, rate) {
  const { commission, swap, split } = tradeCosts(trade);
  if (split) return costFields(cents(commission * rate), cents(swap * rate));
  return isNumber(trade.fees) ? { fees: cents(trade.fees * rate) } : {};
}

/** A stored trade in dollars. One that is already, or whose rate is not known, comes back as it is. */
export function tradeInDollars(trade, rateOn) {
  const quote = foreignQuote(trade);
  if (!quote) return trade;
  const rate = rateOf(trade, quote, rateOn);
  if (!rate) return waiting(trade, quote);

  const contract = dollarContract(trade.contract, quote, rate);
  const notional = contractNotional({ ...trade, contract });
  const out = { ...trade, contract, positionSize: notional, margin: notional };
  const convert = (...fields) => {
    for (const field of fields) if (isNumber(trade[field])) out[field] = trade[field] * rate;
  };
  // How far the price went against and for the trade was priced by the size.
  convert('mae', 'mfe');
  const whole = inAccountMoney(trade);
  if (whole) convert('pnlFromExchange');
  else if (isNumber(trade.pnlFromExchange)) return out;
  convert('pnl');
  // The form asked for the costs in the currency of the pair. An import and the
  // API had them in dollars, and took them off an amount that was not.
  if (whole || (trade.contract.currency && trade.contract.costs !== 'USD')) Object.assign(out, costsInDollars(trade, rate));
  if (!isNumber(out.pnl)) {
    convert('netPnl');
    return out;
  }
  out.netPnl = calculateNetPnL(out.pnl, tradeCosts(out).total);
  if (trade.result) out.result = getTradeResult(out.netPnl);
  return out;
}

/** The same list while nothing in it changed, so screens that remember it do not work again. */
export function tradesInDollars(trades, rateOn) {
  let changed = false;
  const out = trades.map((trade) => {
    const next = tradeInDollars(trade, rateOn);
    if (next !== trade) changed = true;
    return next;
  });
  return changed ? out : trades;
}

/** The calendar years of rates these trades wait for. Empty for most journals. */
export function rateYears(trades) {
  const years = new Set();
  for (const trade of trades) {
    const quote = foreignQuote(trade);
    if (!quote || priceIsRate(trade.pair || trade.symbol || trade.contract.symbol, quote) || paidRate(trade)) continue;
    const { day } = closeOf(trade);
    if (day) years.add(Number(day.slice(0, 4)));
  }
  return [...years].sort((a, b) => a - b);
}

/**
 * The dollar value of a currency on a day.
 * @param {object[]} tables one a year: { JPY: { '2026-12-24': 0.0061784 }, … }.
 *   A day without a rate (a weekend, a holiday, today before it opens) takes the last one before it.
 */
export function makeRateOn(tables) {
  return (currency, day) => {
    const start = Date.parse(`${day}T00:00:00Z`);
    if (Number.isNaN(start)) return 0;
    for (let back = 0; back <= LOOK_BACK_DAYS; back += 1) {
      const key = dayOf(start - back * DAY_MS);
      for (const table of tables) {
        const rate = table?.[currency]?.[key];
        if (rate > 0) return rate;
      }
    }
    return 0;
  };
}

// The market writes the euro, the pound, the Australian and the New Zealand
// dollar in dollars, and the others as how many of them a dollar buys.
const IN_DOLLARS = new Set(['EUR', 'GBP', 'AUD', 'NZD']);

/** The rate of a trade as the market writes it: "152.00" for the yen, "1.0712" for the euro. '' when it needed none. */
export function rateNumber(contract) {
  const { quote, usdRate } = contract || {};
  if (!quote || !(usdRate > 0)) return '';
  return IN_DOLLARS.has(quote) ? usdRate.toFixed(4) : (1 / usdRate).toFixed(quote === 'JPY' ? 2 : 4);
}

/** "1 USD = 152.00 JPY", "1 EUR = 1.0712 USD", or ''. */
export function rateText(contract) {
  const rate = rateNumber(contract);
  if (!rate) return '';
  return IN_DOLLARS.has(contract.quote) ? `1 ${contract.quote} = ${rate} USD` : `1 USD = ${rate} ${contract.quote}`;
}
