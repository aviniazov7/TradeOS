// Price history for a backtest replay, one window at a time.
//
//   bybit    public v5 kline, straight from the browser (CORS-enabled, serves
//            Israeli ISPs; see bybitDirect.js). No load on the Worker.
//   binance  public data mirror, straight from the browser. Spot prices.
//   worker   the /candles route: Yahoo for gold, forex, indices and stocks.
//            Signed-in only, rate-limited per user and edge-cached.

import { fetchCandles } from './exchangeService';
import { DAY_MS, TF_MS, aggregateCandles } from '../utils/replayMarket';

const BYBIT_KLINE = 'https://api.bybit.com/v5/market/kline';
const BINANCE_KLINE = 'https://data-api.binance.vision/api/v3/klines';
const TIMEOUT_MS = 12000;

const BYBIT_CODE = {
  '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1H': '60', '2H': '120', '4H': '240', '1D': 'D', '1W': 'W',
};
const BINANCE_CODE = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1H': '1h', '2H': '2h', '4H': '4h', '1D': '1d', '1W': '1w',
};

/**
 * Length of one request in ms. Windows sit on a fixed grid, so every user who
 * replays the same week asks the Worker for the same window and gets its
 * cached copy. The route picks the finest interval that fits 1000 candles:
 * 990 of the wanted size leaves no room for a finer one. A weekly window is
 * limited by the route's five-year cap.
 */
export function replayWindowMs(source, tf) {
  if (source?.id !== 'worker') return 1000 * TF_MS[tf];
  return tf === '1W' ? 259 * 7 * DAY_MS : 990 * TF_MS[tf];
}

/** code: 'symbol' (not listed there), 'range' (too old), 'busy' (rate limit), 'network' */
export class ReplayDataError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReplayDataError';
    this.code = code;
  }
}

const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

function toCandle(t, o, h, l, c, v) {
  const candle = { t: Number(t), o: num(o), h: num(h), l: num(l), c: num(c) };
  if (!Number.isFinite(candle.t) || candle.o == null || candle.h == null || candle.l == null || candle.c == null) return null;
  const volume = num(v);
  if (volume != null) candle.v = volume;
  return candle;
}

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ReplayDataError('network', 'הבורסה לא ענתה');
  }
  if (res.status === 429 || res.status === 418) throw new ReplayDataError('busy', 'יותר מדי בקשות לבורסה');
  const body = await res.json().catch(() => null);
  return { ok: res.ok, body };
}

async function fromBybit(source, tf, from, to) {
  const { ok, body } = await getJson(
    `${BYBIT_KLINE}?category=${source.category || 'linear'}&symbol=${encodeURIComponent(source.symbol)}`
    + `&interval=${BYBIT_CODE[tf]}&start=${from}&end=${to - 1}&limit=1000`,
  );
  if (!ok || !body) throw new ReplayDataError('network', 'Bybit לא ענתה');
  if (body.retCode === 10006) throw new ReplayDataError('busy', 'יותר מדי בקשות לבורסה');
  if (body.retCode !== 0) throw new ReplayDataError('symbol', 'הנכס לא קיים ב-Bybit');
  // Newest first, every value a string: [start, open, high, low, close, volume, turnover]
  return (body.result?.list || []).map((k) => toCandle(k[0], k[1], k[2], k[3], k[4], k[5])).reverse();
}

async function fromBinance(source, tf, from, to) {
  const { ok, body } = await getJson(
    `${BINANCE_KLINE}?symbol=${encodeURIComponent(source.symbol)}&interval=${BINANCE_CODE[tf]}`
    + `&startTime=${from}&endTime=${to - 1}&limit=1000`,
  );
  if (!ok) {
    if (body?.code === -1121) throw new ReplayDataError('symbol', 'הנכס לא קיים ב-Binance');
    throw new ReplayDataError('network', 'Binance לא ענתה');
  }
  return (Array.isArray(body) ? body : []).map((k) => toCandle(k[0], k[1], k[2], k[3], k[4], k[5]));
}

async function fromWorker(source, tf, from, to, { kind, decimals }) {
  const step = TF_MS[tf];
  let data;
  try {
    // `to` itself is included: a daily candle is stamped a few hours into its day.
    data = await fetchCandles({ symbol: source.symbol, asset: source.asset, from, to });
  } catch (err) {
    if (err?.status === 404) return []; // a window with no trading in it
    if (err?.status === 429) throw new ReplayDataError('busy', 'יותר מדי בקשות. ננסה שוב בעוד רגע');
    if (err?.status === 400) throw new ReplayDataError('range', 'אין נתונים בטווח הזמן הזה לתאריך הזה');
    throw new ReplayDataError('network', 'טעינת המחירים נכשלה');
  }
  const minutes = step / 60000;
  if (data.interval > minutes) throw new ReplayDataError('range', 'אין נתונים בטווח הזמן הזה לתאריך הזה');
  // Yahoo sends floats like 4123.2001953125.
  const round = decimals == null ? (n) => n : (n) => Number(n.toFixed(decimals));
  const candles = (data.candles || []).map((k) => {
    const candle = toCandle(k.t, k.o, k.h, k.l, k.c, k.v);
    return candle && { ...candle, o: round(candle.o), h: round(candle.h), l: round(candle.l), c: round(candle.c) };
  }).filter(Boolean);
  // A window cut short by "now" is small enough for a finer interval. Merge it
  // back into the size that was asked for.
  return data.interval < minutes ? aggregateCandles(candles, tf, kind) : candles;
}

const SOURCES = { bybit: fromBybit, binance: fromBinance, worker: fromWorker };

/** Ascending { t, o, h, l, c, v? } with from ≤ t < to. Throws ReplayDataError. */
export async function fetchReplayCandles({ source, kind, decimals = null, tf, from, to }) {
  const load = SOURCES[source?.id];
  if (!load) throw new ReplayDataError('symbol', 'אין מקור מחירים לנכס הזה');
  const candles = await load(source, tf, from, to, { kind, decimals });
  return candles.filter((c) => c && c.t < to && c.t + TF_MS[tf] > from).sort((a, b) => a.t - b.t);
}
