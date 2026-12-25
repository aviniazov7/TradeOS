import { describe, expect, it } from 'vitest';
import { packCandles, tradeChart, unpackCandles } from './replaySnapshot';
import { TF_MS } from './replayMarket';

const T = Date.parse('2026-11-13T20:00Z');
const FIVE = TF_MS['5m'];
const series = (n, start = T, step = FIVE) => Array.from({ length: n }, (_, i) => {
  const o = 4100 + Math.round(Math.sin(i / 5) * 800) / 100;
  const c = Number((o + ((i * 7) % 11) / 10 - 0.5).toFixed(2));
  return { t: start + i * step, o, h: Number((Math.max(o, c) + 0.37).toFixed(2)), l: Number((Math.min(o, c) - 0.05).toFixed(2)), c };
});

describe('the chart kept with a trade', () => {
  it('comes back exactly, with gaps, and stays small', () => {
    const candles = [...series(100), ...series(60, T + 3 * TF_MS['1D'])];
    const text = packCandles({ tf: '5m', decimals: 2, candles });
    expect(unpackCandles(text)).toEqual({ tf: '5m', decimals: 2, candles });
    expect(text.length).toBeLessThan(160 * 16);
  });

  it('keeps the tiny prices of small coins', () => {
    const candles = [{ t: T, o: 0.00001234, h: 0.00001301, l: 0.00001199, c: 0.0000122 }];
    expect(unpackCandles(packCandles({ tf: '1H', decimals: 8, candles })).candles).toEqual(candles);
  });

  it('answers null to anything that is not a saved chart', () => {
    for (const bad of [null, undefined, '', 'hello', '1,5m,2,x', '1,9m,2,a,b;.', '1,5m,2,mi8,zz;a.b', 42, '2,5m,2,mi8,zz;....']) expect(unpackCandles(bad)).toBeNull();
    expect(packCandles({ tf: '5m', decimals: 2, candles: [] })).toBeNull();
  });

  it('starts 40 candles before the entry', () => {
    const all = series(300);
    const chart = unpackCandles(tradeChart({
      tf: '5m', decimals: 2, entryAt: all[200].t, exitAt: all[250].t, candlesOf: (_tf, from) => all.filter((c) => c.t >= from && c.t <= all[250].t),
    }));
    expect(chart.tf).toBe('5m');
    expect(chart.candles[0].t).toBe(all[160].t);
    expect(chart.candles.at(-1).t).toBe(all[250].t);
  });

  it('moves to a higher timeframe for a long trade', () => {
    const chart = unpackCandles(tradeChart({
      tf: '5m', decimals: 2, entryAt: T, exitAt: T + 3 * TF_MS['1D'], candlesOf: (tf, from) => series(400, Math.ceil(from / TF_MS[tf]) * TF_MS[tf], TF_MS[tf]),
    }));
    expect(chart.tf).toBe('1H');
    expect(chart.candles.length).toBeLessThanOrEqual(160);
  });
});
