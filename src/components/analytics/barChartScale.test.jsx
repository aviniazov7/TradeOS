// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import DayOfWeekChart from './DayOfWeekChart';
import SessionAnalysisChart from './SessionAnalysisChart';
import BusinessCharts from '../business/BusinessCharts';

const originalRect = Element.prototype.getBoundingClientRect;
const OriginalObserver = globalThis.ResizeObserver;
const rect = (width, height) => ({ width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) });
const box = rect(600, 220);

let view;
/** The numbers on the money scale, top to bottom, as they are written. */
async function scale(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(node); });
  view = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
  return [...el.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value')].map((tick) => tick.textContent);
}
const row = (name, pnl) => ({ name, pnl, count: 3, winRate: 50 });

describe('the scale of the bar charts', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    // The charts measure their labels in a span of their own.
    Element.prototype.getBoundingClientRect = function size() { return this.tagName === 'SPAN' ? rect(30, 12) : box; };
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; }
      observe(target) { this.cb([{ target, contentRect: box }]); }
      unobserve() {}
      disconnect() {}
    };
  });
  afterAll(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    globalThis.ResizeObserver = OriginalObserver;
  });
  afterEach(async () => { await view?.(); view = null; });

  // Without the mark in front, Hebrew text draws "-200" as "200-".
  it('keeps the minus in front of the number', async () => {
    const days = await scale(<DayOfWeekChart data={[row('ראשון', 160), row('שני', -380)]} />);
    expect(days).toContain('\u200e-200');
    await view();
    const sessions = await scale(<SessionAnalysisChart data={[row('London', -300), row('New York', 90)]} />);
    expect(sessions).toContain('\u200e-300');
    await view();
    const business = await scale(<BusinessCharts currency="ILS" series={[
      { key: 'a', name: 'פרסום', net: -400, magnitude: 400 }, { key: 'b', name: 'מכירות', net: 900, magnitude: 900 },
    ]} />);
    expect(business.some((text) => /^\u200e-\d/.test(text))).toBe(true);
  });

  it('starts one losing bar from zero, and not from a number near it', async () => {
    const ticks = await scale(<SessionAnalysisChart data={[row('London', -580)]} />);
    expect(ticks).toContain('\u200e0');
    expect(ticks).toContain('\u200e-600');
  });
});
