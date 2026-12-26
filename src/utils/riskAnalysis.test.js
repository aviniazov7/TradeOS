import { describe, expect, it } from 'vitest';
import {
  analyzeRisk, backtestRiskRows, journalRiskRows, riskReport, simulateScenarios, SIMULATION_RUNS, SMALL_SAMPLE,
} from './riskAnalysis';
import { calculateMaxStreaks, calculateSharpeRatio, calculateSortinoRatio, signedTradeR } from './calculations';

const day = (n) => new Date(2026, 2, n, 12, 0).toISOString();
const resultOf = (r) => (r > 0 ? 'win' : r < 0 ? 'loss' : 'breakeven');
// One backtest trade a day, in the order of the list.
const backtests = (rs) => rs.map((r, i) => ({ id: `b${i}`, pair: 'EURUSD', rResult: r, result: resultOf(r), date: day(i + 1) }));
const analyze = (rs) => analyzeRisk(backtestRiskRows(backtests(rs)));

const journalTrade = (over) => ({
  status: 'closed', result: 'win', direction: 'long', pair: 'XAUUSD', entryPrice: 100, stopLoss: 90, quantity: 1,
  netPnl: 10, entryDate: day(1), exitDate: day(1), ...over,
});

// A small generator so a random list is the same in every run of the tests.
function numbers(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

describe('max drawdown in R', () => {
  it('measures the deepest fall from the highest point, not from the start', () => {
    // Running total: 2, 5, 4, 2, 3, 9, 8
    expect(analyze([2, 3, -1, -2, 1, 6, -1]).drawdown).toEqual({ r: 3, peak: 5, percent: 60 });
  });

  it('counts a fall that starts with the very first trade, and gives it no percent', () => {
    // There was no profit to fall from, so a percent would be made up.
    expect(analyze([-1, -1, 3]).drawdown).toEqual({ r: 2, peak: 0, percent: null });
  });

  it('reports more than 100% when the fall took all the profit and more', () => {
    const { r, peak, percent } = analyze([2, -1, -1, -1, -1]).drawdown;
    expect([r, peak, percent]).toEqual([4, 2, 200]);
  });

  it('is zero when the total only went up', () => {
    expect(analyze([1, 2, 0, 1]).drawdown).toEqual({ r: 0, peak: 0, percent: 0 });
  });

  it('is not fooled by the drift of decimal sums', () => {
    // 0.3 - 0.1 - 0.2 is 2.7e-17 in floating point, not a peak of its own.
    expect(analyze([-0.1, -0.2, 0.3, -1]).drawdown).toEqual({ r: 1, peak: 0, percent: null });
  });

  it('follows the dates of the trades, not the order of the list', () => {
    const list = backtests([1, -1, -1, 2]);
    const shuffled = [list[3], list[1], list[0], list[2]];
    expect(analyzeRisk(backtestRiskRows(shuffled)).drawdown).toEqual(analyzeRisk(backtestRiskRows(list)).drawdown);
  });
});

describe('Sharpe and Sortino on the R results', () => {
  it('are the ratios the rest of the site uses, on R instead of dollars', () => {
    const rs = [2, -1, 1.5, -1, 0.5, -0.4];
    expect(analyze(rs).sharpe).toBeCloseTo(calculateSharpeRatio(rs), 10);
    expect(analyze(rs).sortino).toBeCloseTo(calculateSortinoRatio(rs), 10);
    // By hand: mean 1, spread 1 on each side.
    expect(analyze([2, 0]).sharpe).toBeCloseTo(1, 10);
    // By hand: mean 0.5, downside sqrt(1 / 2).
    expect(analyze([2, -1]).sortino).toBeCloseTo(0.5 / Math.sqrt(0.5), 10);
  });

  it('have no value when they cannot be computed', () => {
    expect(analyze([1.2]).sharpe).toBeNull();
    expect(analyze([1.2]).sortino).toBeNull();
    // Equal results have no spread. 0.1 ten times is not exactly equal to its own mean.
    expect(analyze(Array(10).fill(0.1)).sharpe).toBeNull();
    expect(analyze([]).sharpe).toBeNull();
  });

  it('call Sortino infinite when nothing lost', () => {
    expect(analyze([1, 2]).sortino).toBe(Infinity);
  });
});

describe('losing streak, worst day and worst trade', () => {
  it('finds the longest losing streak and what it cost', () => {
    expect(analyze([-1, 1, -1, -0.5, -1, 2, -1]).losingStreak).toEqual({ count: 3, r: -2.5 });
  });

  it('uses the same streak rule as the other screens', () => {
    const next = numbers(11);
    for (let round = 0; round < 50; round += 1) {
      const rs = Array.from({ length: 40 }, () => [-1, 1, 0][Math.floor(next() * 3)]);
      const rows = backtestRiskRows(backtests(rs));
      expect(analyzeRisk(rows).losingStreak.count).toBe(calculateMaxStreaks(rows).maxLoss);
    }
  });

  it('adds up a day before calling it the worst', () => {
    const rows = backtestRiskRows([
      { pair: 'A', rResult: -1.5, result: 'loss', date: day(3) },
      { pair: 'B', rResult: -1, result: 'loss', date: day(4) },
      { pair: 'C', rResult: -1, result: 'loss', date: day(4) },
      { pair: 'D', rResult: 0.2, result: 'win', date: day(4) },
    ]);
    const { worstDay, worstTrade } = analyzeRisk(rows);
    expect(worstDay).toEqual({ day: '2026-03-04', r: -1.8, trades: 3 });
    expect(worstTrade).toEqual({ r: -1.5, day: '2026-03-03', pair: 'A' });
  });

  it('has no worst day and no worst trade when nothing lost', () => {
    const { worstDay, worstTrade, losingStreak } = analyze([1, 0, 2]);
    expect([worstDay, worstTrade]).toEqual([null, null]);
    expect(losingStreak).toEqual({ count: 0, r: null });
  });

  it('keeps a day-only date on its own day', () => {
    const rows = backtestRiskRows([{ pair: 'A', rResult: -1, result: 'loss', date: '2026-03-09' }]);
    expect(analyzeRisk(rows).worstDay.day).toBe('2026-03-09');
  });
});

describe('old trades', () => {
  it('leaves out a backtest trade whose R was never filled in, and does not read it as 0', () => {
    // The form saves an empty R as 0 next to a result of win or loss.
    const rows = backtestRiskRows([
      ...backtests([2, -1]),
      { pair: 'A', rResult: 0, result: 'win', date: day(10) },
      { pair: 'B', rResult: 0, result: 'loss', date: day(11) },
      { pair: 'C', result: 'loss', date: day(12) },
      { pair: 'D', rResult: null, result: 'win', date: day(13) },
      { pair: 'E', rResult: 'abc', result: 'win', date: day(14) },
    ]);
    const risk = analyzeRisk(rows);
    expect([risk.trades, risk.sample, risk.excluded]).toEqual([7, 2, 5]);
    // The ratio of +2R and -1R alone. Five zeros would pull it down.
    expect(risk.sharpe).toBeCloseTo(0.5 / 1.5, 10);
  });

  it('keeps a breakeven of 0R and an R that was saved as text', () => {
    const rows = backtestRiskRows([
      { pair: 'A', rResult: 0, result: 'breakeven', date: day(1) },
      { pair: 'B', rResult: '-1.5', result: 'loss', date: day(2) },
    ]);
    expect(rows.map((row) => row.r)).toEqual([0, -1.5]);
  });

  it('still counts a losing trade without an R in the streak, with no cost for the run', () => {
    const rows = backtestRiskRows([
      { pair: 'A', rResult: -1, result: 'loss', date: day(1) },
      { pair: 'B', rResult: 0, result: 'loss', date: day(2) },
      { pair: 'C', rResult: -1, result: 'loss', date: day(3) },
    ]);
    expect(analyzeRisk(rows).losingStreak).toEqual({ count: 3, r: null });
  });

  it('does not put a trade without a date on a made-up day', () => {
    const rows = backtestRiskRows([
      { pair: 'A', rResult: -9, result: 'loss' },
      { pair: 'B', rResult: -9, result: 'loss', date: 'not a date' },
      { pair: 'C', rResult: -1, result: 'loss', date: day(2) },
    ]);
    const risk = analyzeRisk(rows);
    expect(risk.worstDay).toEqual({ day: '2026-03-02', r: -1, trades: 1 });
    expect(risk.worstTrade).toEqual({ r: -9, day: '', pair: 'A' });
  });

  it('reads a journal trade by its stop, and leaves out one that never had a stop', () => {
    const trades = [
      journalTrade({ id: '1', netPnl: 20, exitDate: day(1) }),
      journalTrade({ id: '2', netPnl: -10, result: 'loss', exitDate: day(2) }),
      journalTrade({ id: '3', netPnl: -50, result: 'loss', stopLoss: null, exitDate: day(3) }),
      journalTrade({ id: '4', status: 'open', netPnl: -500, result: 'loss', exitDate: null }),
    ];
    const rows = journalRiskRows(trades);
    expect(rows.map((row) => row.r)).toEqual([2, -1, null]);
    expect(rows[0].r).toBe(signedTradeR(trades[0]));
    expect(rows[1]).toMatchObject({ result: 'loss', day: '2026-03-02', pair: 'XAUUSD' });
  });

  it('does not call a yen trade 0R', () => {
    // Nothing says what a point is worth, so there is no risk in yen to compare with.
    const yen = journalTrade({ pair: 'USDJPY', netPnl: -900, result: 'loss', contract: { currency: 'JPY' } });
    expect(journalRiskRows([yen])[0].r).toBeNull();
    // 0.1 lot, a stop of one yen: the risk is 10,000 yen, and so is the loss.
    const whole = journalTrade({
      pair: 'USDJPY', assetClass: 'futures_cme', entryPrice: 150, stopLoss: 149, originalStopLoss: 149, exitPrice: 149,
      netPnl: -10000, result: 'loss', contract: { symbol: 'USDJPY', pointValue: 100000, contracts: 0.1, currency: 'JPY' },
    });
    expect(journalRiskRows([whole])[0].r).toBeCloseTo(-1, 8);
  });

  it('accepts Firestore dates and an empty list', () => {
    const at = new Date(2026, 2, 5, 9, 30);
    const rows = journalRiskRows([journalTrade({ exitDate: { toDate: () => at } })]);
    expect(rows[0].day).toBe('2026-03-05');
    expect(journalRiskRows(undefined)).toEqual([]);
    expect(backtestRiskRows(undefined)).toEqual([]);
    expect(riskReport([])).toMatchObject({ trades: 0, sample: 0, worstDay: null, simulation: null });
  });

  it('does not change the trades it reads', () => {
    const list = Object.freeze(backtests([1, -1, 2]).map(Object.freeze));
    expect(() => riskReport(backtestRiskRows(list))).not.toThrow();
  });
});

describe('small sample', () => {
  it('is flagged below 20 trades with an R, whatever the number of trades', () => {
    expect(SMALL_SAMPLE).toBe(20);
    expect(analyze(Array(19).fill(1)).smallSample).toBe(true);
    expect(analyze(Array(20).fill(1)).smallSample).toBe(false);
    const manyWithoutR = Array.from({ length: 30 }, (_, i) => ({ pair: 'A', rResult: 0, result: 'win', date: day((i % 28) + 1) }));
    expect(analyzeRisk(backtestRiskRows([...backtests(Array(5).fill(1)), ...manyWithoutR])).smallSample).toBe(true);
  });
});

describe('Monte Carlo', () => {
  const results = (() => {
    const next = numbers(3);
    return Array.from({ length: 60 }, () => (next() < 0.45 ? 1 + 2 * next() : -1));
  })();
  const sum = (list) => list.reduce((s, x) => s + x, 0);

  it('runs 1,000 scenarios and puts every one of them in the chart', () => {
    const sim = simulateScenarios(results);
    expect([sim.runs, SIMULATION_RUNS, sim.trades]).toEqual([1000, 1000, 60]);
    expect(sum(sim.bars.map((b) => b.count))).toBe(1000);
  });

  it('gives the same answer for the same trades', () => {
    expect(simulateScenarios(results)).toEqual(simulateScenarios([...results]));
  });

  it('spreads the final result around the real total, as drawing at random should', () => {
    // Large n and many runs, so the middle is close to the real total and
    // 90% of the scenarios are within 1.645 standard deviations of it.
    const mean = sum(results) / results.length;
    const spread = Math.sqrt(sum(results.map((r) => (r - mean) ** 2)) / results.length) * Math.sqrt(results.length);
    const sim = simulateScenarios(results, { runs: 20000 });
    expect(Math.abs(sim.total.middle - sum(results))).toBeLessThan(spread * 0.05);
    expect(sim.total.high - sim.total.low).toBeGreaterThan(2 * 1.645 * spread * 0.95);
    expect(sim.total.high - sim.total.low).toBeLessThan(2 * 1.645 * spread * 1.05);
  });

  it('does not end at the same total every time, as only reordering would', () => {
    const sim = simulateScenarios(results);
    expect(sim.total.low).toBeLessThan(sum(results));
    expect(sim.total.high).toBeGreaterThan(sum(results));
    expect(sim.bars.length).toBeGreaterThan(5);
  });

  it('agrees with a coin that can be worked out by hand', () => {
    // Two trades of +1 and -1: a scenario ends at +2, 0, 0 or -2.
    const sim = simulateScenarios([1, -1], { runs: 40000 });
    expect(sim.profitPercent).toBeGreaterThan(24);
    expect(sim.profitPercent).toBeLessThan(26);
    // The fall is 0 for (+1, +1), 1 for (+1, -1) and (-1, +1), 2 for (-1, -1).
    expect([sim.drawdown.typical, sim.drawdown.bad]).toEqual([1, 2]);
  });

  it('counts a scenario that ends at exactly 0 as one without a profit, in the number and in the chart', () => {
    const sim = simulateScenarios([1, -1]);
    const green = sum(sim.bars.filter((b) => b.from >= 0).map((b) => b.count));
    expect(green).toBe(sim.profitable);
    expect(sim.profitable).toBeLessThan(400);
  });

  it('keeps profit and loss in separate bars, for any results', () => {
    const next = numbers(5);
    for (let round = 0; round < 40; round += 1) {
      const rs = Array.from({ length: 5 + Math.floor(next() * 80) }, () => Math.round((next() * 4 - 1.6) * 100) / 100);
      const sim = simulateScenarios(rs, { seed: round + 1 });
      const green = sum(sim.bars.filter((b) => b.from >= 0).map((b) => b.count));
      expect(green).toBe(sim.profitable);
      expect(sim.bars.every((b) => b.from >= 0 || b.to <= 0)).toBe(true);
      expect(sum(sim.bars.map((b) => b.count))).toBe(1000);
      expect(sim.bars.length).toBeLessThanOrEqual(26);
    }
  });

  it('gives every bar the same number of possible totals when the results are fixed', () => {
    // -1R or +2R: totals are 3R apart, so a bar of 5R would hold one or two of
    // them and the chart would have teeth.
    const next = numbers(9);
    const rs = Array.from({ length: 50 }, () => (next() < 0.4 ? 2 : -1));
    const { bars } = simulateScenarios(rs);
    const width = bars[0].to - bars[0].from;
    expect(width % 3).toBe(0);
  });

  it('needs two trades', () => {
    expect(simulateScenarios([])).toBeNull();
    expect(simulateScenarios([1])).toBeNull();
    expect(simulateScenarios([1, 1])).toMatchObject({ profitPercent: 100, total: { low: 2, middle: 2, high: 2 } });
  });

  it('uses only the trades that have an R', () => {
    const rows = backtestRiskRows([...backtests([1, 1, 1]), { pair: 'A', rResult: 0, result: 'loss', date: day(9) }]);
    expect(riskReport(rows).simulation).toMatchObject({ trades: 3, profitPercent: 100 });
  });
});
