// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BacktestAnalytics from '../backtest/BacktestAnalytics';
import BusinessCharts from '../business/BusinessCharts';
import DCAAnalytics from '../dca/DCAAnalytics';
import DayOfWeekChart from './DayOfWeekChart';
import SessionAnalysisChart from './SessionAnalysisChart';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
vi.mock('recharts', async (load) => ({ ...await load(), ResponsiveContainer: ({ children }) => <div data-testid="chart">{children}</div> }));

let root;
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

describe('the numbers beside a bar chart', () => {
  // In RTL the browser draws them on the other side of where they start, over the bars.
  it.each([
    ['by session', SessionAnalysisChart, { data: [{ name: 'London', pnl: 2100, count: 19, winRate: 74 }, { name: 'Asia', pnl: -1050, count: 19, winRate: 21 }] }],
    ['by day of the week', DayOfWeekChart, { data: [{ name: 'ב', pnl: 300, count: 4, winRate: 50 }, { name: 'ג', pnl: -120, count: 3, winRate: 33 }] }],
    ['income and expenses', BusinessCharts, { currency: 'ILS', series: [{ key: 'a', name: 'פרסום', net: -400, magnitude: 400 }, { key: 'b', name: 'מכירות', net: 900, magnitude: 900 }] }],
    ['the monthly plan', DCAAnalytics, { prices: {}, plans: [{ id: 'p', coin: 'BTC', totalInvested: 900, totalCoins: 0.01, entries: [{ id: 'e', date: '2026-11-03T09:00:00.000Z', amount: 900, price: 90000, coins: 0.01 }] }] }],
    ['the backtest', BacktestAnalytics, { backtests: [{ id: 'b1', pair: 'BTCUSDT', direction: 'long', date: '2026-11-03T09:00:00.000Z', rResult: 2, result: 'win' }, { id: 'b2', pair: 'BTCUSDT', direction: 'long', date: '2026-11-04T09:00:00.000Z', rResult: -1, result: 'loss' }] }],
  ])('are in a left-to-right box: %s', async (_, Chart, props) => {
    const el = document.createElement('div'); el.dir = 'rtl'; document.body.append(el);
    root = createRoot(el); await act(async () => { root.render(<Chart {...props} />); });
    const chart = el.querySelector('[data-testid="chart"]');
    expect(chart.closest('[dir]').dir).toBe('ltr');
    // The title over it stays right to left.
    expect(chart.closest('[dir]').parentElement.querySelector('h2, h3').closest('[dir]').dir).toBe('rtl');
  });
});
