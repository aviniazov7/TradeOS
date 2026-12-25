// Indicator math for the replay chart, written to give the same numbers
// TradingView shows: RSI and ATR with Wilder's smoothing, a MACD histogram
// that is not doubled, a 14/1/3 stochastic. The chart library's own versions
// use other conventions.
//
// Every function takes an array of numbers or candles ({ t, o, h, l, c, v })
// and returns one value per input, null until there is enough history.

import { bucketEnd, bucketStart, dayStart } from './replayMarket';

const nulls = (n) => new Array(n).fill(null);

export function sma(values, length) {
  const out = nulls(values.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] == null) { sum = 0; count = 0; continue; }
    sum += values[i];
    count += 1;
    if (count > length) { sum -= values[i - length]; count = length; }
    if (count === length) out[i] = sum / length;
  }
  return out;
}

// Starts from the simple average of the first `length` values.
function smoothed(values, length, alpha) {
  const out = nulls(values.length);
  let sum = 0;
  let count = 0;
  let last = null;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v == null) continue;
    if (last == null) {
      sum += v;
      count += 1;
      if (count === length) last = sum / length;
    } else {
      last += alpha * (v - last);
    }
    out[i] = last;
  }
  return out;
}

export const ema = (values, length) => smoothed(values, length, 2 / (length + 1));
/** Wilder's moving average, used by RSI and ATR. */
export const rma = (values, length) => smoothed(values, length, 1 / length);

export function bollinger(values, length, width) {
  const middle = sma(values, length);
  return values.map((_, i) => {
    if (middle[i] == null) return { upper: null, middle: null, lower: null };
    let sum = 0;
    for (let j = i - length + 1; j <= i; j += 1) sum += (values[j] - middle[i]) ** 2;
    const spread = width * Math.sqrt(sum / length);
    return { upper: middle[i] + spread, middle: middle[i], lower: middle[i] - spread };
  });
}

export function rsi(values, length) {
  const change = values.map((v, i) => (i ? v - values[i - 1] : null));
  const up = rma(change.map((d) => (d == null ? null : Math.max(d, 0))), length);
  const down = rma(change.map((d) => (d == null ? null : Math.max(-d, 0))), length);
  return values.map((_, i) => {
    if (up[i] == null) return null;
    if (down[i] === 0) return 100;
    return up[i] === 0 ? 0 : 100 - 100 / (1 + up[i] / down[i]);
  });
}

export function macd(values, fast, slow, signal) {
  const a = ema(values, fast);
  const b = ema(values, slow);
  const line = values.map((_, i) => (a[i] == null || b[i] == null ? null : a[i] - b[i]));
  const average = ema(line, signal);
  return line.map((v, i) => ({ macd: v, signal: average[i], histogram: v == null || average[i] == null ? null : v - average[i] }));
}

export function stochastic(candles, length, smoothK, smoothD) {
  const raw = candles.map((c, i) => {
    if (i < length - 1) return null;
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - length + 1; j <= i; j += 1) {
      if (candles[j].h > high) high = candles[j].h;
      if (candles[j].l < low) low = candles[j].l;
    }
    return high === low ? 50 : ((c.c - low) / (high - low)) * 100;
  });
  const k = sma(raw, smoothK);
  const d = sma(k, smoothD);
  return candles.map((_, i) => ({ k: k[i], d: d[i] }));
}

export function atr(candles, length) {
  const range = candles.map((c, i) => {
    if (!i) return c.h - c.l;
    const before = candles[i - 1].c;
    return Math.max(c.h - c.l, Math.abs(c.h - before), Math.abs(c.l - before));
  });
  return rma(range, length);
}

/** Volume-weighted average price from the open of each trading day. Null without volume. */
export function vwap(candles, kind) {
  let day = null;
  let paid = 0;
  let volume = 0;
  return candles.map((c) => {
    const start = dayStart(c.t, kind);
    if (start !== day) { day = start; paid = 0; volume = 0; }
    if (!(c.v > 0)) return volume > 0 ? paid / volume : null;
    paid += ((c.h + c.l + c.c) / 3) * c.v;
    volume += c.v;
    return paid / volume;
  });
}

/**
 * The EMA of a higher timeframe, drawn on a lower one: the last value that had
 * closed when each candle opened. The candle still forming up there is left
 * out, so the line never moves after the fact.
 * @param higher closed and forming candles of the higher timeframe
 */
export function higherEma(candles, higher, higherTf, length, kind) {
  const values = ema(higher.map((c) => c.c), length);
  const known = higher.map((c, i) => ({ from: bucketEnd(bucketStart(c.t, higherTf, kind), higherTf, kind), value: values[i] }));
  let i = -1;
  return candles.map((c) => {
    while (i + 1 < known.length && known[i + 1].from <= c.t) i += 1;
    return i < 0 ? null : known[i].value;
  });
}
