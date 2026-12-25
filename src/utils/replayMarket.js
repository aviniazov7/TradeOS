// Which price history a backtest replay uses for a symbol, and how its candles
// are grouped into trading days and higher timeframes.
//
// Crypto comes straight from the exchange to the browser. Gold, forex, index
// CFDs, CME futures and stocks come from the Worker's /candles route (Yahoo),
// which keeps 5m-30m candles for 59 days and 1H candles for about two years.
//
// Pure: no network here. See src/services/replayCandles.js for the requests.

import { COINS } from './constants';
import { categoryForSymbol, priceDecimalsForSymbol, resolveTypedSymbol } from './pairCatalog';
import { cfdCandleRequest } from './cfdCandles';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
export const DAY_MS = 24 * HOUR;

// Every step divides the next one, so any of them can be built from a finer one.
export const TF_MS = {
  '1m': MIN,
  '5m': 5 * MIN,
  '15m': 15 * MIN,
  '30m': 30 * MIN,
  '1H': HOUR,
  '2H': 2 * HOUR,
  '4H': 4 * HOUR,
  '1D': DAY_MS,
  '1W': 7 * DAY_MS,
};
export const REPLAY_TIMEFRAMES = Object.keys(TF_MS);

/** '4h', '4H' → '4H'. Null for a timeframe the replay does not offer. */
export function replayTimeframe(token) {
  const text = String(token || '').trim();
  // '1M' is a month, not a minute.
  const wanted = /^\d+M$/.test(text) ? '' : text.toLowerCase();
  return REPLAY_TIMEFRAMES.find((tf) => tf.toLowerCase() === wanted) || null;
}

// ── Symbol → price source ──────────────────────────────────────────────

const CURRENCIES = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'ILS', 'SEK', 'NOK', 'DKK',
  'PLN', 'TRY', 'MXN', 'ZAR', 'SGD', 'HKD', 'CNH', 'HUF', 'CZK',
]);
const COIN_SYMBOLS = new Set(COINS.map((c) => c.symbol));
// Index CFDs that follow a CME future. cfdCandleRequest covers gold, silver and Nasdaq.
const INDEX_FUTURE = { US30: 'YM', DJ30: 'YM', US500: 'ES', SPX500: 'ES' };
// Roots the Worker's /candles route knows (worker/candles.js YAHOO_FUT).
const FUTURE_ROOTS = new Set([
  'ES', 'MES', 'NQ', 'MNQ', 'YM', 'MYM', 'RTY', 'M2K', 'CL', 'MCL', 'NG', 'GC', 'MGC', 'SI', 'ZB', 'ZN',
]);
const FUTURE_NAME = { GC: 'חוזה זהב', SI: 'חוזה כסף', NQ: 'חוזה נאסד"ק', YM: 'חוזה דאו', ES: 'חוזה S&P' };

const worker = (asset, symbol, label) => ({ id: 'worker', asset, symbol, label });
const bybit = (symbol, category = 'linear') => ({ id: 'bybit', category, symbol, label: category === 'spot' ? 'Bybit ספוט' : 'Bybit' });
const binance = (symbol) => ({ id: 'binance', symbol, label: 'Binance ספוט' });

/**
 * { symbol, kind, decimals, sources } for a symbol the replay has history for,
 * or null. `sources` is in order of preference. `decimals` is null for a coin:
 * its tick is read from the candles.
 */
export function resolveReplayMarket(raw) {
  const symbol = resolveTypedSymbol(raw);
  if (!symbol) return null;
  const compact = symbol.replace(/[^A-Z0-9]/g, '');
  const category = categoryForSymbol(compact);
  const decimals = priceDecimalsForSymbol(compact);

  const future = cfdCandleRequest(compact)?.symbol || INDEX_FUTURE[compact];
  if (future) {
    const metal = category === 'Metals';
    return {
      symbol,
      kind: metal ? 'metal' : 'index',
      decimals,
      sources: [
        worker('futures', future, `${FUTURE_NAME[future] || 'חוזה'} (${future})`),
        // The exchange's own gold and silver contracts reach further back than
        // the 59 days of the free futures history.
        ...(metal ? [bybit(`${compact.slice(0, 3)}USDT`)] : []),
      ],
    };
  }
  // The DAX and FTSE have no free history the Worker can serve.
  if (category === 'Indices') return null;

  if (compact.length === 6 && CURRENCIES.has(compact.slice(0, 3)) && CURRENCIES.has(compact.slice(3))) {
    return { symbol, kind: 'forex', decimals, sources: [worker('stocks', `${compact}=X`, 'Yahoo')] };
  }

  // "BTCUSDT", and also a listed coin written as "BTCUSD" or just "BTC".
  const quoted = compact.match(/^([A-Z0-9]{1,12}?)(USDT|USDC|BUSD|PERP)$/);
  const bare = compact.replace(/USD$/, '');
  const base = quoted?.[1] || (COIN_SYMBOLS.has(bare) ? bare : null);
  if (base) {
    const pair = `${base}USDT`;
    return { symbol, kind: 'crypto', decimals: null, sources: [bybit(pair), bybit(pair, 'spot'), binance(pair)] };
  }

  if (FUTURE_ROOTS.has(compact)) {
    return { symbol, kind: 'future', decimals, sources: [worker('futures', compact, `חוזה ${compact}`)] };
  }
  // US stocks. A dot is another exchange (TEVA.TA, SAP.DE), whose hours do not
  // sit on New York's.
  if (/^[A-Z][A-Z0-9-]{0,9}$/.test(symbol)) {
    return { symbol, kind: 'stock', decimals: 2, sources: [worker('stocks', symbol, 'Yahoo')] };
  }
  return null;
}

/**
 * Timeframes a source returns ready-made. The others are built from hours.
 * An exchange starts its 4H and daily candles at 00:00 UTC, which is not when
 * the gold day opens, so for gold those are built here too. A week is built
 * from days: Yahoo starts one wherever the request starts.
 */
export function nativeTimeframes(kind, source) {
  if (source?.id === 'worker') return ['1m', '5m', '15m', '30m', '1H', '1D'];
  if (kind !== 'crypto') return ['1m', '5m', '15m', '30m', '1H'];
  return REPLAY_TIMEFRAMES;
}

// Days of history behind the /candles route. Keep in sync with YAHOO_INTERVALS
// in worker/candles.js.
const WORKER_DAYS = { '1m': 29, '5m': 59, '15m': 59, '30m': 59, '1H': 729 };
const WORKER_EARLIEST = Date.UTC(2000, 0, 1);

/**
 * First moment a source has candles for, or null when it depends on when the
 * exchange listed the symbol. Whole UTC days, so the same request (and its
 * cached answer) serves the whole day.
 */
export function historyStart(source, tf, now = Date.now()) {
  if (source?.id !== 'worker') return null;
  const days = WORKER_DAYS[tf];
  if (!days) return WORKER_EARLIEST;
  return Math.ceil((now - days * DAY_MS) / DAY_MS) * DAY_MS;
}

/**
 * Until when the ready-made days of a source are used. Later ones are built
 * from its hours. Yahoo closes a forex day at the price it opened, and its
 * futures days can come from another contract than the hours next to them, so
 * its own days only stand in where there are no hours any more. Its stock days
 * are right.
 */
export function readyDaysEnd(source, kind, now = Date.now()) {
  if (source?.id !== 'worker' || kind === 'stock') return Infinity;
  return bucketEnd(bucketStart(historyStart(source, '1H', now), '1D', kind), '1D', kind);
}

// ── Trading day and candle boundaries ──────────────────────────────────

// When a trading day opens: midnight UTC for crypto, 17:00 New York for forex,
// 18:00 New York for CME futures (after their daily hour off) and 09:30 for
// US stocks. Other exchanges ('world') open and close inside one UTC day.
const DAY_OPEN = {
  crypto: { ny: false, at: 0 },
  world: { ny: false, at: 0 },
  forex: { ny: true, at: 17 * HOUR },
  metal: { ny: true, at: 18 * HOUR },
  index: { ny: true, at: 18 * HOUR },
  future: { ny: true, at: 18 * HOUR },
  stock: { ny: true, at: 9 * HOUR + 30 * MIN },
};
const openOf = (kind) => DAY_OPEN[kind] || DAY_OPEN.crypto;

const nyParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
});
const nyDayOffset = new Map();

function readNyOffset(ms) {
  const p = {};
  for (const { type, value } of nyParts.formatToParts(ms)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / MIN) * MIN;
}

/** New York's offset from UTC in ms (-5h or -4h). Read once per day. */
export function newYorkOffset(ms) {
  const day = Math.floor(ms / DAY_MS);
  let known = nyDayOffset.get(day);
  if (known === undefined) {
    const first = readNyOffset(day * DAY_MS);
    // null: the clock changes inside this day, so ask for the exact minute.
    known = first === readNyOffset((day + 1) * DAY_MS - MIN) ? first : null;
    nyDayOffset.set(day, known);
  }
  return known ?? readNyOffset(ms);
}

/** Open of the trading day that contains `ms`. */
export function dayStart(ms, kind) {
  const { ny, at } = openOf(kind);
  if (!ny) return Math.floor((ms - at) / DAY_MS) * DAY_MS + at;
  const offset = newYorkOffset(ms);
  const local = Math.floor((ms + offset - at) / DAY_MS) * DAY_MS + at;
  // The clock may have changed between that open and `ms`.
  return local - newYorkOffset(local - offset);
}

// `start` is the open of a day. A day is 23 to 25 hours long, so 27 hours after
// its open is always inside the next one.
const nextDayStart = (start, kind) => dayStart(start + DAY_MS + 3 * HOUR, kind);

/**
 * The date a trading day is called by, as a Date to read with getUTC*. Gold's
 * day that opens on Sunday at 18:00 New York is Monday's.
 */
export function tradingDate(ms, kind) {
  const start = dayStart(ms, kind);
  const offset = openOf(kind).ny ? newYorkOffset(start) : 0;
  return new Date(start + offset + DAY_MS / 2);
}

/** 0 Sunday … 6 Saturday, of the trading day. */
export const tradingWeekday = (ms, kind) => tradingDate(ms, kind).getUTCDay();

function weekStart(ms, kind) {
  const back = (tradingWeekday(ms, kind) + 6) % 7; // days since Monday
  return dayStart(dayStart(ms, kind) - back * DAY_MS + 3 * HOUR, kind);
}

/** Open time of the `tf` candle that contains `ms`. */
export function bucketStart(ms, tf, kind) {
  if (tf === '1W') return weekStart(ms, kind);
  if (tf === '1D') return dayStart(ms, kind);
  const size = TF_MS[tf];
  // Up to 30 minutes follow the clock everywhere. Hours do not: a stock's
  // hour opens at 09:30 and a gold 4H candle at 18:00 New York.
  if (size <= 30 * MIN || !openOf(kind).ny) return Math.floor(ms / size) * size;
  const day = dayStart(ms, kind);
  return day + Math.floor((ms - day) / size) * size;
}

/** When the `tf` candle that opened at `start` closes. */
export function bucketEnd(start, tf, kind) {
  if (tf === '1W') return weekStart(start + 7 * DAY_MS + 3 * HOUR, kind);
  if (tf === '1D') return nextDayStart(start, kind);
  const end = start + TF_MS[tf];
  if (TF_MS[tf] <= HOUR || !openOf(kind).ny) return end;
  // The last one of the day is cut short when the clocks move forward.
  return Math.min(end, nextDayStart(dayStart(start, kind), kind));
}

// How long after its open a day trades: futures rest for its last hour, and US
// stocks close at 16:00. Holidays are not known here.
const DAY_LENGTH = { metal: 23 * HOUR, index: 23 * HOUR, future: 23 * HOUR, stock: 6.5 * HOUR };

/** Whether this kind of market trades at `ms`. */
export function marketOpen(ms, kind) {
  if (!openOf(kind).ny) return true;
  const weekday = tradingWeekday(ms, kind);
  return weekday !== 0 && weekday !== 6 && ms - dayStart(ms, kind) < (DAY_LENGTH[kind] || Infinity);
}

/** When the next `count` candles after the one that opened at `start` open, over nights and weekends. */
export function nextCandles(start, tf, kind, count) {
  const opens = [];
  let t = start;
  while (opens.length < count) {
    t = bucketEnd(t, tf, kind);
    // Every rest ends with the open of a day.
    while (!marketOpen(t, kind)) t = nextDayStart(dayStart(t, kind), kind);
    opens.push(t);
  }
  return opens;
}

/** Merge ascending candles into `tf` candles. Volume is kept when present. */
export function aggregateCandles(candles, tf, kind) {
  const out = [];
  let current = null;
  let end = -Infinity;
  for (const c of candles) {
    if (!current || c.t >= end) {
      const start = bucketStart(c.t, tf, kind);
      end = bucketEnd(start, tf, kind);
      current = { t: start, o: c.o, h: c.h, l: c.l, c: c.c };
      if (c.v != null) current.v = c.v;
      out.push(current);
    } else {
      if (c.h > current.h) current.h = c.h;
      if (c.l < current.l) current.l = c.l;
      current.c = c.c;
      if (c.v != null) current.v = (current.v || 0) + c.v;
    }
  }
  return out;
}

/**
 * The timeframes needed to show `tf` at any moment, coarse to fine, ending
 * with `base`: closed candles come ready-made, and the part since the last
 * close is built from the next one down.
 */
export function timeframeChain(tf, base, natives) {
  const chain = [tf];
  const add = (next) => {
    if (natives.includes(next) && TF_MS[next] < TF_MS[chain[chain.length - 1]] && TF_MS[next] > TF_MS[base]) chain.push(next);
  };
  if (tf === '1W') add('1D');
  if (chain.length === 1 && !natives.includes(tf)) add('1H');
  add('30m');
  if (TF_MS[base] < TF_MS[tf]) chain.push(base);
  return chain;
}

/** The finest timeframe on screen, as one the source really has. */
export function baseTimeframe(tfs, natives) {
  const finest = [...tfs].sort((a, b) => TF_MS[a] - TF_MS[b])[0];
  if (natives.includes(finest)) return finest;
  // 2H and 4H are built from hours, and so is a daily candle that is not ready-made.
  return finest === '1W' && natives.includes('1D') ? '1D' : '1H';
}

/**
 * The same panes at an older moment. The free history of 5m-30m candles ends
 * after 59 days, so a timeframe with nothing at `clock` gives way to the
 * finest one that still has something.
 */
export function fitTimeframes(tfs, source, kind, clock, now = Date.now()) {
  const natives = nativeTimeframes(kind, source);
  const has = (tf) => (historyStart(source, baseTimeframe([tf], natives), now) ?? 0) <= clock;
  const finest = REPLAY_TIMEFRAMES.find(has) || '1D';
  return tfs.map((tf) => (has(tf) ? tf : finest));
}

/** Decimals of a coin's price, read from its candles (at most 8). */
export function decimalsFromCandles(candles, sample = 60) {
  let decimals = 0;
  for (const c of candles.slice(-sample)) {
    for (const price of [c.o, c.h, c.l, c.c]) {
      const text = String(price);
      const small = text.match(/^(?:\d+\.?(\d*))e-(\d+)$/);
      const n = small ? small[1].length + Number(small[2]) : (text.split('.')[1] || '').length;
      if (n > decimals) decimals = n;
    }
  }
  return Math.min(8, decimals);
}
