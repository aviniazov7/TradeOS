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

  function render(when) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(when));
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    act(() => { root.render(<StockMarketPanel trades={[]} quotes={{}} />); });
    return el.textContent;
  }

  it('is closed on Christmas, and says why', () => {
    expect(render('2026-12-25T15:00Z')).toContain('השוק סגור · כריסמס');
  });

  it('is open on a day like any other', () => {
    expect(render('2026-12-14T15:00Z')).toContain('השוק פתוח');
  });
});
