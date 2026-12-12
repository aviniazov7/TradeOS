// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useBacktestStats } from './useBacktestStats';

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

async function statsFor(backtests) {
  let out;
  function Probe({ onStats }) {
    const stats = useBacktestStats(backtests);
    useEffect(() => { onStats(stats); }, [onStats, stats]);
    return null;
  }
  const el = document.createElement('div');
  const root = createRoot(el);
  await act(async () => { root.render(<Probe onStats={(stats) => { out = stats; }} />); });
  await act(async () => { root.unmount(); });
  return out;
}

describe('backtest monthly performance', () => {
  it('keeps the month key and a running R total, oldest month first (synthetic)', async () => {
    const stats = await statsFor([
      { date: new Date(2026, 1, 10).toISOString(), result: 'win', rResult: 2 },
      { date: new Date(2026, 0, 5).toISOString(), result: 'loss', rResult: -1 },
      { date: new Date(2026, 1, 20).toISOString(), result: 'loss', rResult: -1 },
    ]);
    expect(stats.monthlyPerformance.map((m) => [m.month, m.count, m.totalR, m.cumulativeR])).toEqual([
      ['2026-01', 1, -1, -1],
      ['2026-02', 2, 1, 0],
    ]);
  });
});
