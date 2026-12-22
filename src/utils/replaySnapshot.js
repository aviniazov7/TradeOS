// The candles around a replayed trade, small enough to keep with the trade.
// The free 5m history disappears after 59 days. The saved trade keeps its chart.
//
// Prices are whole ticks, each candle relative to the one before it, in base 36:
// about 10 characters a candle instead of 35.

import { REPLAY_TIMEFRAMES, TF_MS } from './replayMarket';

const VERSION = '1';
const BEFORE = 40;
const MAX_CANDLES = 160;

const enc = (n) => (n === 0 ? '' : n.toString(36));
const dec = (s) => (s === '' ? 0 : parseInt(s, 36));

export function packCandles({ tf, decimals, candles }) {
  if (!candles?.length || !TF_MS[tf]) return null;
  const scale = 10 ** decimals;
  const ticks = (v) => Math.round(v * scale);
  const step = TF_MS[tf];
  let lastT = candles[0].t - step;
  let lastC = ticks(candles[0].o);
  const head = [VERSION, tf, decimals, candles[0].t.toString(36), lastC.toString(36)].join(',');
  const rows = candles.map((k) => {
    const [o, h, l, c] = [ticks(k.o), ticks(k.h), ticks(k.l), ticks(k.c)];
    // Minutes since the last candle beyond the usual step: 0 except over a gap.
    const row = [
      enc(Math.round((k.t - lastT - step) / 60000)), enc(o - lastC), enc(h - Math.max(o, c)), enc(Math.min(o, c) - l), enc(c - o),
    ].join('.');
    lastT = k.t;
    lastC = c;
    return row;
  });
  return `${head};${rows.join(';')}`;
}

/** { tf, decimals, candles } or null when the text is not a saved chart. */
export function unpackCandles(text) {
  if (typeof text !== 'string' || !text.startsWith(`${VERSION},`)) return null;
  const [head, ...rows] = text.split(';');
  const [, tf, decimalsText, firstT, firstO] = head.split(',');
  const step = TF_MS[tf];
  const decimals = Number(decimalsText);
  let t = parseInt(firstT, 36) - step;
  let c = parseInt(firstO, 36);
  if (!step || !Number.isInteger(decimals) || !Number.isFinite(t) || !Number.isFinite(c) || !rows.length) return null;
  const price = (n) => Number((n / 10 ** decimals).toFixed(decimals));
  const candles = [];
  for (const row of rows) {
    const [gap, dO, up, down, body] = row.split('.').map(dec);
    const o = c + dO;
    t += step + gap * 60000;
    c = o + body;
    const candle = { t, o: price(o), h: price(Math.max(o, c) + up), l: price(Math.min(o, c) - down), c: price(c) };
    if (![candle.t, candle.o, candle.h, candle.l, candle.c].every(Number.isFinite)) return null;
    candles.push(candle);
  }
  return { tf, decimals, candles };
}

/**
 * The chart to keep for a trade: 40 candles before the entry and up to the
 * exit, on the timeframe it was taken on, or a higher one for a long trade.
 * @param candlesOf (tf, from) → visible candles
 */
export function tradeChart({ tf, entryAt, exitAt, decimals, candlesOf }) {
  const start = REPLAY_TIMEFRAMES.indexOf(tf);
  for (let i = Math.max(0, start); i < REPLAY_TIMEFRAMES.length; i += 1) {
    const size = REPLAY_TIMEFRAMES[i];
    const step = TF_MS[size];
    if ((exitAt - entryAt) / step > MAX_CANDLES - BEFORE && i < REPLAY_TIMEFRAMES.length - 1) continue;
    // Twice the distance, so a weekend before the entry does not eat the lead-in.
    const all = candlesOf(size, entryAt - 2 * BEFORE * step - 3 * TF_MS['1D']);
    const entryIndex = all.findIndex((c) => c.t + step > entryAt);
    const from = Math.max(0, (entryIndex < 0 ? all.length : entryIndex) - BEFORE);
    return packCandles({ tf: size, decimals, candles: all.slice(from).slice(0, MAX_CANDLES) });
  }
  return null;
}
