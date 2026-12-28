// @vitest-environment happy-dom
import { act, createElement, useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import {
  DIMENSIONS, MIN_SAMPLE, backtestBreakdown, breakdownBy, dimensionsOf, firstDimension, journalBreakdown,
} from './performanceBreakdown';
import { computeDashboardStats } from './dashboardStats';
import { useBacktestStats } from '../hooks/useBacktestStats';

const day = (n, hour = 9) => new Date(Date.UTC(2026, 0, 1 + n, hour)).toISOString();
const resultOf = (value) => (value > 0 ? 'win' : value < 0 ? 'loss' : 'breakeven');

// Backtest trades, one a day, from a list of R results.
const backtest = (rs, fields = {}, from = 0) => rs.map((r, i) => ({
  id: `b${from + i}`, date: day(from + i), rResult: r, result: resultOf(r), pair: 'EURUSD', direction: 'long', timeframe: '15m', ...fields,
}));
// Closed journal trades with $100 at risk, so $150 is 1.5R.
const journal = (dollars, fields = {}, from = 0) => dollars.map((netPnl, i) => ({
  id: `t${from + i}`, status: 'closed', entryDate: day(from + i), exitDate: day(from + i, 11), netPnl, result: resultOf(netPnl),
  pair: 'BTCUSDT', direction: 'long', entryPrice: 100, stopLoss: 90, quantity: 10, riskAmount: 100, session: 'London', ...fields,
}));
const times = (n, value) => Array.from({ length: n }, () => value);
const split = (data, dimension) => Object.fromEntries(breakdownBy(data, dimension).groups.map((g) => [g.key, g]));

// 12 results: 6 wins of 8.5R together, 5 losses of 4.5R together, one breakeven.
const TWELVE = [1, -1, 2, -1, -1, 0, 1.5, -1, 1, 1, -0.5, 2];

describe('the eight numbers of a group', () => {
  it('in R, for a backtest', () => {
    const { Range } = split(backtestBreakdown(backtest(TWELVE, { marketRegime: 'Range' })), 'marketRegime');
    expect(Range).toMatchObject({ count: 12, wins: 6, losses: 5, maxLossStreak: 2, verdict: 'positive' });
    expect(Range.winRate).toBeCloseTo(600 / 11, 10);
    expect(Range.profitFactor).toBeCloseTo(8.5 / 4.5, 10);
    expect(Range.expectancy).toBeCloseTo(4 / 11, 10);
    expect(Range.totalR).toBeCloseTo(4, 10);
    expect(Range.avgR).toBeCloseTo(4 / 12, 10);
    // The curve runs 1, 0, 2, 1, 0, 0, 1.5 and on. The deepest fall is from 2 to 0.
    expect(Range.maxDrawdown).toBeCloseTo(2, 10);
  });

  it('in dollars, with the R beside them, for the journal', () => {
    const { Range } = split(journalBreakdown(journal(TWELVE.map((r) => r * 100), { marketRegime: 'Range' })), 'marketRegime');
    expect(Range).toMatchObject({ count: 12, wins: 6, losses: 5, maxLossStreak: 2, verdict: 'positive' });
    expect(Range.profitFactor).toBeCloseTo(8.5 / 4.5, 10);
    expect(Range.expectancy).toBeCloseTo(400 / 12, 10);
    expect(Range.totalR).toBeCloseTo(4, 10);
    expect(Range.avgR).toBeCloseTo(4 / 12, 10);
    expect(Range.maxDrawdown).toBeCloseTo(200, 10);
  });

  it('agrees with the headline numbers of the statistics page', () => {
    const trades = journal([120, -80, 0, 45, -100, -30, 260, -100, 75, 10, -55, 90, -20], { strategy: 'Pullback' });
    const [group] = breakdownBy(journalBreakdown(trades), 'strategy').groups;
    const stats = computeDashboardStats(trades, 10000, 'all');
    expect(group.count).toBe(stats.totalTrades);
    expect(group.winRate).toBeCloseTo(stats.winRate, 10);
    expect(group.profitFactor).toBeCloseTo(stats.profitFactor, 10);
    expect(group.expectancy).toBeCloseTo(stats.expectancy, 10);
    expect(group.maxDrawdown).toBeCloseTo(stats.maxDrawdownAbsolute, 10);
  });

  it('agrees with the headline numbers of the backtest dashboard', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const trades = backtest(TWELVE, { strategy: 'Pullback' });
    let stats;
    const Probe = ({ onStats }) => {
      const value = useBacktestStats(trades, 'all');
      useEffect(() => { onStats(value); }, [onStats, value]);
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() => { root.render(createElement(Probe, { onStats: (value) => { stats = value; } })); });
    act(() => { root.unmount(); });
    const [group] = breakdownBy(backtestBreakdown(trades), 'strategy').groups;
    expect(group.count).toBe(stats.total);
    expect(group.winRate).toBeCloseTo(stats.winRate, 10);
    expect(group.profitFactor).toBeCloseTo(stats.profitFactorR, 10);
    expect(group.totalR).toBeCloseTo(stats.totalR, 10);
    expect(group.avgR).toBeCloseTo(stats.avgR, 10);
    expect(group.maxLossStreak).toBe(stats.maxLossStreak);
  });
});

describe('the splits', () => {
  const ids = (data) => dimensionsOf(data).map((d) => d.id);

  it('are what the form of the trade asks for', () => {
    expect(ids(journalBreakdown(journal([1])))).toEqual(['session', 'pair', 'strategy', 'direction', 'timeframe']);
    expect(ids(backtestBreakdown(backtest([1])))).toEqual(['session', 'pair', 'strategy', 'trigger', 'direction', 'timeframe']);
    expect(DIMENSIONS.filter((d) => d.context).map((d) => d.id)).toEqual(['marketRegime', 'session', 'setupType', 'directionBias']);
  });

  it('of a backtest keep a context field of trades that have one from before', () => {
    const data = backtestBreakdown([...backtest([1]), ...backtest([1], { setupType: 'Breakout' }, 1)]);
    expect(ids(data).slice(0, 2)).toEqual(['session', 'setupType']);
  });

  it('of a journal keep each context field of trades that have it from before', () => {
    const withField = (field) => ids(journalBreakdown([...journal([1]), ...journal([1], field, 1)]));
    expect(withField({ setupType: 'Breakout' }).slice(0, 3)).toEqual(['session', 'setupType', 'pair']);
    expect(withField({ marketRegime: 'Range', directionBias: 'Bullish' }).slice(0, 4)).toEqual(['marketRegime', 'session', 'directionBias', 'pair']);
  });

  it('put every trade in one group of every split', () => {
    const a = { trigger: 'Sweep', marketRegime: 'Trending', session: 'London', setupType: 'Breakout', directionBias: 'Bullish', pair: 'NAS100', strategy: 'A', direction: 'long', timeframe: '5m' };
    const b = { trigger: 'LPSY', marketRegime: 'Range', session: 'Asia', setupType: 'פריצה עם נפח', directionBias: 'Bearish', pair: 'XAUUSD', strategy: 'B', direction: 'short', timeframe: '4H' };
    const both = (make) => [...make([1, -1], a), ...make([2], b, 2)];
    for (const data of [backtestBreakdown(both(backtest)), journalBreakdown(both(journal))]) {
      for (const { id } of DIMENSIONS) {
        const shown = (trade) => (id === 'direction' ? { long: 'Long', short: 'Short' }[trade.direction] : trade[id]);
        const groups = split(data, id);
        expect(Object.keys(groups).sort()).toEqual([shown(a), shown(b)].sort());
        expect([groups[shown(a)].count, groups[shown(b)].count]).toEqual([2, 1]);
      }
    }
  });

  it('take the streak and the drawdown in the order the trades happened', () => {
    const trades = backtest([1, -1, -1, -1, 1], { marketRegime: 'Range' });
    const shuffled = [trades[3], trades[0], trades[4], trades[2], trades[1]];
    const before = shuffled.map((t) => t.id);
    const { Range } = split(backtestBreakdown(shuffled), 'marketRegime');
    expect(Range).toMatchObject({ maxLossStreak: 3, maxDrawdown: 3 });
    expect(shuffled.map((t) => t.id)).toEqual(before);
  });
});

describe('old trades', () => {
  it('stay without a context: one unnamed group, last, with no conclusion', () => {
    const data = backtestBreakdown([...backtest(times(30, 1)), ...backtest(times(2, -1), { marketRegime: 'Range' }, 30)]);
    for (const { id } of DIMENSIONS.filter((d) => d.context && d.id !== 'marketRegime')) {
      expect(breakdownBy(data, id).groups.map((g) => [g.key, g.count, g.verdict])).toEqual([['', 32, null]]);
    }
    const { groups, rated, insight } = breakdownBy(data, 'marketRegime');
    expect(groups.map((g) => [g.key, g.count, g.verdict])).toEqual([['Range', 2, 'small'], ['', 30, null]]);
    expect({ rated, insight }).toEqual({ rated: 0, insight: null });
  });

  it('an unnamed group is never the best or the worst', () => {
    const data = backtestBreakdown([
      ...backtest(times(20, 5)), ...backtest(times(10, 1), { marketRegime: 'Trending' }, 20), ...backtest(times(10, -1), { marketRegime: 'Range' }, 30),
    ]);
    const { insight } = breakdownBy(data, 'marketRegime');
    expect([insight.best.key, insight.worst.key]).toEqual(['Trending', 'Range']);
  });
});

describe('the ten-trade rule', () => {
  const verdict = (n, r) => split(backtestBreakdown(backtest(times(n, r), { marketRegime: 'Range' })), 'marketRegime').Range.verdict;

  it('concludes nothing from nine trades, whatever they show', () => {
    expect(MIN_SAMPLE).toBe(10);
    expect([verdict(9, 3), verdict(9, -3)]).toEqual(['small', 'small']);
    expect([verdict(10, 3), verdict(10, -3), verdict(10, 0)]).toEqual(['positive', 'negative', 'even']);
  });

  it('counts only trades whose result in R is known', () => {
    // The form stores an R that was left empty as 0, beside a win or a loss.
    const known = backtest(times(9, 2), { marketRegime: 'Range' });
    const unknown = backtest(times(4, 0), { marketRegime: 'Range' }, 9).map((t) => ({ ...t, result: 'loss' }));
    const { Range } = split(backtestBreakdown([...known, ...unknown]), 'marketRegime');
    expect(Range).toMatchObject({ count: 13, wins: 9, losses: 4, totalR: 18, avgR: 2, verdict: 'small' });
  });

  it('gives an insight only when two groups have enough trades', () => {
    const with10 = backtest(times(10, 1), { marketRegime: 'Trending' });
    const with9 = backtest(times(9, -1), { marketRegime: 'Range' }, 10);
    expect(breakdownBy(backtestBreakdown([...with10, ...with9]), 'marketRegime').insight).toBeNull();
    const one = backtest([-1], { marketRegime: 'Range' }, 19);
    const { insight, rated } = breakdownBy(backtestBreakdown([...with10, ...with9, ...one]), 'marketRegime');
    expect(rated).toBe(2);
    expect([insight.best.key, insight.worst.key]).toEqual(['Trending', 'Range']);
  });

  it('gives no insight between groups that did the same', () => {
    const data = backtestBreakdown([...backtest(times(10, 1), { marketRegime: 'Trending' }), ...backtest(times(12, 1), { marketRegime: 'Range' }, 10)]);
    expect(breakdownBy(data, 'marketRegime')).toMatchObject({ rated: 2, insight: null });
  });

  it('lists the groups that can be judged first, from best to worst', () => {
    const data = backtestBreakdown([
      ...backtest(times(3, 9), { setupType: 'News' }),
      ...backtest(times(10, -1), { setupType: 'Reversal' }, 3),
      ...backtest(times(11, 0.5), { setupType: 'Pullback' }, 13),
      ...backtest(times(5, 9), { setupType: 'Breakout' }, 24),
      ...backtest(times(6, 9), {}, 29),
    ]);
    expect(breakdownBy(data, 'setupType').groups.map((g) => g.key)).toEqual(['Pullback', 'Reversal', 'Breakout', 'News', '']);
  });
});

describe('what is not known stays unknown', () => {
  it('a group without any R has no numbers in R', () => {
    const trades = backtest(times(12, 0), { marketRegime: 'Range' }).map((t, i) => ({ ...t, result: i % 2 ? 'win' : 'loss' }));
    const { Range } = split(backtestBreakdown(trades), 'marketRegime');
    expect(Range).toMatchObject({ count: 12, winRate: 50, profitFactor: null, expectancy: null, totalR: null, avgR: null, maxDrawdown: null, verdict: 'small' });
  });

  it('a journal trade without a stop has money and no R', () => {
    const trades = journal(times(10, 50), { marketRegime: 'Range', stopLoss: 0, riskAmount: 0 });
    const { Range } = split(journalBreakdown(trades), 'marketRegime');
    expect(Range).toMatchObject({ count: 10, expectancy: 50, totalR: null, avgR: null, verdict: 'positive' });
  });

  it('a trade in another currency is counted, and is not a zero in dollars', () => {
    const yen = journal(times(5, 90000), { marketRegime: 'Range', contract: { currency: 'JPY' } });
    const dollars = journal(times(10, -10), { marketRegime: 'Range', contract: { currency: 'USD' } }, 5);
    const { Range } = split(journalBreakdown([...yen, ...dollars]), 'marketRegime');
    expect(Range).toMatchObject({ count: 15, wins: 5, losses: 10, expectancy: -10, verdict: 'negative' });
    expect(Range.totalR).toBeCloseTo(-1, 10);
    expect(Range.avgR).toBeCloseTo(-0.1, 10);
  });

  it('open trades are left out', () => {
    const trades = [...journal([100]), { ...journal([50], {}, 1)[0], status: 'open' }, { ...journal([50], {}, 2)[0], status: 'partial' }];
    expect(journalBreakdown(trades).rows).toHaveLength(1);
    expect(journalBreakdown(null).rows).toEqual([]);
    expect(backtestBreakdown(undefined).rows).toEqual([]);
  });
});

describe('session', () => {
  it('follows the entry hour when none was saved, as the session chart does, and says so', () => {
    const [saved] = journal([10], { session: 'Asia' });
    const [byHour] = journal([10], { session: '' }, 1);
    const [noDate] = journal([10], { session: '', entryDate: null }, 2);
    const { rows } = journalBreakdown([saved, byHour, noDate]);
    expect(rows.map((r) => [r.groups.session, r.sessionByHour])).toEqual([['Asia', false], ['London', true], ['', false]]);
    const chart = computeDashboardStats([saved, byHour], 1000, 'all').sessionPerformance;
    expect(chart.map((s) => s.name).sort()).toEqual(['Asia', 'London']);
  });

  it('is not worked out for a backtest', () => {
    const { rows } = backtestBreakdown(backtest([1]));
    expect(rows[0].groups.session).toBe('');
  });
});

describe('period of the backtest dashboard', () => {
  it('leaves out trades from before it', () => {
    const now = new Date('2026-02-10T12:00:00Z');
    const trades = [...backtest([1, 1], { marketRegime: 'Range' }), ...backtest([-1], { marketRegime: 'Range' }, 38)];
    expect(backtestBreakdown(trades, 'all', now).rows).toHaveLength(3);
    expect(split(backtestBreakdown(trades, 'week', now), 'marketRegime').Range).toMatchObject({ count: 1, losses: 1 });
  });
});

describe('the split to open with', () => {
  it('is the first one that says something', () => {
    const named = backtestBreakdown([...backtest(times(10, 1), { setupType: 'Pullback' }), ...backtest(times(10, -1), { setupType: 'News' }, 10)]);
    expect(firstDimension(named)).toBe('setupType');
    const small = backtestBreakdown([...backtest([1]), ...backtest([1], { pair: 'XAUUSD' }, 1)]);
    expect(firstDimension(small)).toBe('pair');
    expect(firstDimension(backtestBreakdown(backtest([1])))).toBe('pair');
    expect(firstDimension(backtestBreakdown([]))).toBe('pair');
  });
});
