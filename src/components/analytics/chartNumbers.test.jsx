// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DayOfWeekChart from './DayOfWeekChart';
import SessionAnalysisChart from './SessionAnalysisChart';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('recharts', async (load) => ({ ...await load(), ResponsiveContainer: ({ children }) => <div data-testid="chart">{children}</div> }));

let root;
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

describe('the numbers beside a bar chart', () => {
  // In RTL the browser draws them to the left of where they start, over the bars.
  it.each([
    ['by session', SessionAnalysisChart, [{ name: 'London', pnl: 2100, count: 19, winRate: 74 }, { name: 'Asia', pnl: -1050, count: 19, winRate: 21 }]],
    ['by day of the week', DayOfWeekChart, [{ name: 'ב', pnl: 300, count: 4, winRate: 50 }, { name: 'ג', pnl: -120, count: 3, winRate: 33 }]],
  ])('are in a left-to-right box: %s', async (_, Chart, data) => {
    const el = document.createElement('div'); el.dir = 'rtl'; document.body.append(el);
    root = createRoot(el); await act(async () => { root.render(<Chart data={data} />); });
    expect(el.querySelector('[data-testid="chart"]').closest('[dir]').dir).toBe('ltr');
    // The words under it stay right to left.
    expect(el.querySelector('h3').closest('[dir]').dir).toBe('rtl');
  });
});
