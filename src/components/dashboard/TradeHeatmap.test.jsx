// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeHeatmap from './TradeHeatmap';

let root;
let el;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

describe('trade heatmap day totals', () => {
  it('sums each day and colors it by sign (synthetic trades)', async () => {
    // Local times: Sunday 2026-03-01 and Monday 2026-03-02.
    const trades = [
      { exitDate: new Date(2026, 2, 1, 10, 0).toISOString(), exitPrice: 1, pnl: 120 },
      { exitDate: new Date(2026, 2, 1, 15, 0).toISOString(), exitPrice: 1, pnl: -20 },
      { exitDate: new Date(2026, 2, 2, 9, 0).toISOString(), exitPrice: 1, netPnl: -55, pnl: 999 },
      { exitDate: null, exitPrice: 1, pnl: 500 },
    ];
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => { root.render(<TradeHeatmap trades={trades} />); });
    const totals = [...el.querySelectorAll('[data-testid="heatmap-day-total"]')];
    expect(totals).toHaveLength(7);
    expect(totals[0].textContent).toBe('+$100');
    expect(totals[0].className).toContain('text-profit');
    // The sign comes first, and in Hebrew text it stays there.
    expect(totals[1].textContent).toBe('-$55');
    expect(totals[1].getAttribute('dir')).toBe('ltr');
    expect(totals[1].className).toContain('text-loss');
    expect(totals[2].textContent).toBe('$0');

    const monday = totals[1].parentElement;
    const nine = monday.children[1].children[9];
    await act(async () => { nine.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(el.textContent).toContain('שני 09:00 · -$55.00');
  });
});
