import { describe, expect, it } from 'vitest';
import { packCandles } from './replaySnapshot';
import { tradeChartLayout } from './tradeChartLayout';

const FIVE = 5 * 60000;
const START = Date.parse('2026-11-11T12:00:00Z');
// Forty candles that climb 2 each, from 100.
const candles = Array.from({ length: 40 }, (_, i) => ({ t: START + i * FIVE, o: 100 + i * 2, h: 103 + i * 2, l: 99 + i * 2, c: 102 + i * 2 }));
const iso = (i) => new Date(START + i * FIVE).toISOString();
const trade = (patch) => ({
  direction: 'long', entryPrice: 120, stopLoss: 110, takeProfit: 150, exitPrice: 150, date: iso(10), exitDate: iso(24),
  exits: [{ price: 140, date: iso(19) }, { price: 150, date: iso(24) }],
  chart: packCandles({ tf: '5m', decimals: 1, candles }), ...patch,
});
const size = { width: 800, height: 400 };

describe('the picture of a saved trade', () => {
  it('puts the entry, the exits and the lines on its own candles', () => {
    const chart = tradeChartLayout(trade(), size);
    expect(chart.candles).toHaveLength(40);
    expect(chart).toMatchObject({ tf: '5m', decimals: 1 });
    expect(chart.entry.x).toBeCloseTo(chart.candles[10].x);
    expect(chart.exits.map((e) => e.x)).toEqual([chart.candles[19].x, chart.candles[24].x]);
    const at = Object.fromEntries(chart.lines.map((l) => [l.id, l.y]));
    expect(at.target).toBeLessThan(at.entry); // higher price, higher on the screen
    expect(at.entry).toBeLessThan(at.stop);
    expect(chart.risk.height).toBeCloseTo(at.stop - at.entry);
    expect(chart.reward.height).toBeCloseTo(at.entry - at.target);
    for (const c of chart.candles) {
      expect(c.high).toBeGreaterThanOrEqual(0);
      expect(c.low).toBeLessThanOrEqual(chart.plot.height);
    }
  });

  it('keeps a target that is far away out of the scale', () => {
    const chart = tradeChartLayout(trade({ takeProfit: 900 }), size);
    expect(chart.lines.map((l) => l.id)).toEqual(['entry', 'stop']);
    expect(chart.reward.y).toBeCloseTo(0);
  });

  it('shows a trade with no target and one exit', () => {
    const chart = tradeChartLayout(trade({ takeProfit: null, exits: undefined, exitPrice: 110 }), size);
    expect(chart.reward).toBeNull();
    expect(chart.exits).toHaveLength(1);
  });

  describe('with economic news', () => {
    const news = (...items) => items.map(([kind, i]) => ({ kind, at: iso(i), values: [], previous: [] }));
    const layout = (list, patch) => tradeChartLayout(trade({ pair: 'XAUUSD', news: list, ...patch }), size);

    it('marks each under the candle it came in, below all the candles', () => {
      const chart = layout(news(['cpi', 18], ['claims', 18], ['homes', 30.4]));
      expect(chart.news.map((n) => [n.text, n.high, n.x])).toEqual([['CPI +1', true, chart.candles[18].x], ['Homes', false, chart.candles[30].x]]);
      for (const n of chart.news) {
        expect(n.top + n.height).toBeLessThanOrEqual(chart.plot.height);
        for (const c of chart.candles) expect(c.low).toBeLessThan(n.top);
      }
    });

    it('keeps the names inside the chart', () => {
      const chart = layout(news(['cpi', 0], ['fomc', 39]));
      expect(chart.news).toHaveLength(2);
      for (const n of chart.news) {
        expect(n.left).toBeGreaterThanOrEqual(0);
        expect(n.left + n.width).toBeLessThanOrEqual(chart.plot.width);
      }
    });

    it('is the same picture as before when none of them is in it', () => {
      const plain = tradeChartLayout(trade({ pair: 'XAUUSD' }), size);
      expect(plain.news).toEqual([]);
      expect(layout(news(['cpi', -20], ['claims', 90]))).toEqual(plain);
    });
  });

  it('is empty when no chart was saved', () => {
    expect(tradeChartLayout(trade({ chart: null }), size)).toBeNull();
    expect(tradeChartLayout(trade({ entryPrice: undefined }), size)).toBeNull();
    expect(tradeChartLayout(trade({ chart: 'broken' }), size)).toBeNull();
  });
});
