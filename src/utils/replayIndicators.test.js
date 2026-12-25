import { describe, expect, it } from 'vitest';
import { atr, bollinger, ema, higherEma, macd, rma, rsi, sma, stochastic, vwap } from './replayIndicators';
import { TF_MS } from './replayMarket';

// Wilder's own RSI example, as published in StockCharts' RSI worksheet.
const WILDER = [
  44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.6140, 46.2820,
  46.2820, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439, 46.2122,
];

describe('indicator math', () => {
  it('gives the published RSI values', () => {
    const out = rsi(WILDER, 14);
    expect(out.slice(0, 14)).toEqual(new Array(14).fill(null));
    expect(out[14]).toBeCloseTo(70.53, 1);
    expect(out[15]).toBeCloseTo(66.32, 1);
    expect(out[20]).toBeCloseTo(62.93, 0);
    expect(rsi([1, 2, 3, 4], 2)).toEqual([null, null, 100, 100]);
  });

  it('starts an EMA from the simple average', () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    expect(ema([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
    expect(rma([2, 4, 6, 8], 2)).toEqual([null, 3, 4.5, 6.25]);
    expect(ema([null, 1, 2, 3], 2)).toEqual([null, null, 1.5, 2.5]);
  });

  it('spreads Bollinger bands by the population deviation', () => {
    const [, , last] = bollinger([1, 3, 5], 2, 2);
    expect(last).toEqual({ upper: 6, middle: 4, lower: 2 });
  });

  it('does not double the MACD histogram', () => {
    const out = macd([1, 2, 4, 8, 16, 32], 1, 2, 2);
    const end = out.at(-1);
    expect(end.histogram).toBeCloseTo(end.macd - end.signal);
    expect(out[0]).toEqual({ macd: null, signal: null, histogram: null });
  });

  it('places the close inside the range for the stochastic', () => {
    const k = (h, l, c) => ({ h, l, c });
    const out = stochastic([k(10, 0, 5), k(12, 2, 9), k(11, 4, 12)], 2, 1, 2);
    expect(out[1].k).toBe(75);
    expect(out[2]).toEqual({ k: 100, d: 87.5 });
  });

  it('counts gaps in the true range', () => {
    expect(atr([{ h: 10, l: 8, c: 9 }, { h: 15, l: 14, c: 14 }, { h: 14, l: 13, c: 13 }], 2)).toEqual([null, 4, 2.5]);
  });

  it('restarts VWAP with each day and needs volume', () => {
    const day = Date.parse('2026-11-11T00:00Z');
    const c = (t, p, v) => ({ t, h: p, l: p, c: p, v });
    expect(vwap([c(day, 10, 1), c(day + 1, 20, 3), c(day + TF_MS['1D'], 5, 2)], 'crypto')).toEqual([10, 17.5, 5]);
    expect(vwap([c(day, 10, undefined)], 'crypto')).toEqual([null]);
  });

  it('shows a higher timeframe only after its candle has closed', () => {
    const t = Date.parse('2026-11-11T00:00Z');
    const higher = [10, 20, 30].map((c, i) => ({ t: t + i * TF_MS['4H'], c }));
    const low = Array.from({ length: 5 }, (_, i) => ({ t: t + i * 2 * TF_MS['1H'] }));
    expect(higherEma(low, higher, '4H', 1, 'crypto')).toEqual([null, null, 10, 10, 20]);
  });
});
