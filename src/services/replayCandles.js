// Price history for a backtest replay, one window at a time.
//
//   bybit    public v5 kline, straight from the browser (CORS-enabled, serves
//            Israeli ISPs; see bybitDirect.js). No load on the Worker.
//   binance  public data mirror, straight from the browser. Spot prices.
//   worker   the /candles route: Yahoo for gold, forex, indices and stocks.
//            Signed-in only, rate-limited per user and edge-cached.

import { fetchCandles } from './exchangeService';
import { TF_MS, historyStart, tradingWeekday } from '../utils/replayMarket';

const BYBIT_KLINE = 'https://api.bybit.com/v5/market/kline';
const BINANCE_KLINE = 'https://data-api.binance.vision/api/v3/klines';
const TIMEOUT_MS = 12000;

// What Bybit says inside an answer that is fine for HTTP. Only the codes that
// name the symbol mean it is not listed: the rest are troubles of a moment.
const BYBIT_BUSY = [10006, 10018, 10429];
const isUnknownSymbol = ({ retCode, retMsg }) => retCode === 10029 || (retCode === 10001 && /symbol/i.test(retMsg));

export const BYBIT_CODE = {
  '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1H': '60', '2H': '120', '4H': '240', '1D': 'D', '1W': 'W',
};
const BINANCE_CODE = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1H': '1h', '2H': '2h', '4H': '4h', '1D': '1d', '1W': '1w',
};

/**
 * Length of one request in ms. Windows sit on a fixed grid, so every user who
 * replays the same week asks the Worker for the same window and gets its
 * cached copy. The route picks the finest interval that fits 1000 candles:
 * 990 of the wanted size leaves no room for a finer one.
 */
export const replayWindowMs = (source, tf) => (source?.id === 'worker' ? 990 : 1000) * TF_MS[tf];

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
  if (BYBIT_BUSY.includes(body.retCode)) throw new ReplayDataError('busy', 'יותר מדי בקשות לבורסה');
  if (isUnknownSymbol(body)) throw new ReplayDataError('symbol', 'הנכס לא קיים ב-Bybit');
  if (body.retCode !== 0) throw new ReplayDataError('network', 'Bybit לא ענתה');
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

/**
 * Yahoo's forex candles, put right. It sends a quote or two after the week has
 * closed. It closes a day at the price it opened, and that open can be outside
 * the day's own range. The next day opens about where the day really closed.
 */
function fixForex(candles, tf) {
  const open = candles.filter((c) => tradingWeekday(c.t, 'forex') % 6);
  if (tf !== '1D') return open;
  return open.map((c, i) => {
    const inside = (price) => Math.min(c.h, Math.max(c.l, price));
    return { ...c, o: inside(c.o), c: inside(open[i + 1]?.o ?? c.o) };
  });
}

async function fromWorker(source, tf, from, to, { kind, decimals }) {
  // A window cut short by "now", or by the start of the history, would come
  // back in finer candles than asked for. So a full one is asked for. Days
  // reach over the next weekend: a Friday is closed by Monday's open.
  const size = replayWindowMs(source, tf);
  const first = Math.max(Math.min(from, to - size), historyStart(source, tf));
  const last = Math.max(to, first + size) + (tf === '1D' ? 3 * TF_MS['1D'] : 0);
  let data;
  try {
    data = await fetchCandles({ symbol: source.symbol, asset: source.asset, from: first, to: last });
  } catch (err) {
    if (err?.status === 404) return []; // a window with no trading in it
    if (err?.status === 429) throw new ReplayDataError('busy', 'יותר מדי בקשות. ננסה שוב בעוד רגע');
    if (err?.status === 400) throw new ReplayDataError('range', 'אין נתונים בטווח הזמן הזה לתאריך הזה');
    throw new ReplayDataError('network', 'טעינת המחירים נכשלה');
  }
  if (data.interval * 60000 !== TF_MS[tf]) throw new ReplayDataError('range', 'אין נתונים בטווח הזמן הזה לתאריך הזה');
  // Yahoo sends floats like 4123.2001953125.
  const round = decimals == null ? (n) => n : (n) => Number(n.toFixed(decimals));
  const candles = (data.candles || []).map((k) => {
    const candle = toCandle(k.t, k.o, k.h, k.l, k.c, k.v);
    return candle && { ...candle, o: round(candle.o), h: round(candle.h), l: round(candle.l), c: round(candle.c) };
  }).filter(Boolean);
  return kind === 'forex' ? fixForex(candles, tf) : candles;
}

const SOURCES = { bybit: fromBybit, binance: fromBinance, worker: fromWorker };

/** Ascending { t, o, h, l, c, v? }, every candle that touches [from, to). Throws ReplayDataError. */
export async function fetchReplayCandles({ source, kind, decimals = null, tf, from, to }) {
  const load = SOURCES[source?.id];
  if (!load) throw new ReplayDataError('symbol', 'אין מקור מחירים לנכס הזה');
  const candles = await load(source, tf, from, to, { kind, decimals });
  return candles.filter((c) => c && c.t < to && c.t + TF_MS[tf] > from).sort((a, b) => a.t - b.t);
}
