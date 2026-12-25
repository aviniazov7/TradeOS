// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import StockMarketPanel from './StockMarketPanel';

describe('the American market, over the stocks', () => {
  let el;
  let root;
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => {
    act(() => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });

  function render(when, trades = []) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(when));
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    act(() => { root.render(<StockMarketPanel trades={trades} quotes={{}} />); });
    return el.textContent;
  }

  it('is closed on Christmas, and says why', () => {
    expect(render('2026-12-25T15:00Z')).toContain('השוק סגור · כריסמס');
  });

  it('is open on a day like any other', () => {
    expect(render('2026-12-14T15:00Z')).toContain('השוק פתוח');
  });

  it('counts what was bought with a limit order, and not an order that waits', () => {
    const bought = (pair, over) => ({ id: pair, pair, assetClass: 'stocks', status: 'open', direction: 'long', orderType: 'limit', quantity: 10, entryPrice: 50, ...over });
    const text = render('2026-12-14T15:00Z', [bought('AAA'), bought('BBB', { limitTriggered: true }), bought('CCC', { limitTriggered: false })]);
    expect(['AAA', 'BBB', 'CCC'].map((s) => text.includes(s))).toEqual([true, true, false]);
  });
});
