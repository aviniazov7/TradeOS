// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import MarketSessionsCard from './MarketSessionsCard';

describe('MarketSessionsCard', () => {
  let el;
  let root;
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => {
    act(() => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });

  const text = (id) => el.querySelector(`[data-testid="${id}"]`)?.textContent;

  function render(date) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(date);
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    act(() => { root.render(<MarketSessionsCard />); });
    const card = (key) => el.querySelector(`[data-session="${key}"]`);
    return { card, active: () => [...el.querySelectorAll('[data-active="true"]')].map((c) => c.dataset.session) };
  }

  it('at 17:25 Israel (Monday) highlights only London and New York, though Frankfurt is open too', () => {
    const view = render(new Date(Date.UTC(2026, 11, 14, 15, 25)));
    expect(view.active().sort()).toEqual(['london', 'newyork']);
    expect(el.querySelector('[data-testid="active-session"]').textContent).toContain('חפיפת לונדון / ניו יורק');
    // Highlighted cards come first.
    const order = [...el.querySelectorAll('[data-session]')].map((c) => c.dataset.session);
    expect(order.slice(0, 2).sort()).toEqual(['london', 'newyork']);
    // Frankfurt is open but plain; Tokyo is closed and still readable (no fade).
    expect(view.card('frankfurt').textContent).toContain('נסגר בעוד');
    expect(view.card('tokyo').textContent).toContain('נפתח בעוד');
    for (const key of ['frankfurt', 'tokyo', 'sydney']) {
      expect(view.card(key).className).not.toContain('opacity-40');
    }
  });

  it('at 03:00 Israel highlights the Asia session', () => {
    const view = render(new Date(Date.UTC(2026, 11, 15, 1, 0)));
    expect(view.active().sort()).toEqual(['sydney', 'tokyo']);
  });

  it('on Saturday highlights nothing, and says when every market opens', () => {
    const view = render(new Date(Date.UTC(2026, 11, 19, 12, 0)));
    expect(view.active()).toEqual([]);
    expect(text('active-session')).toBe('הכול סגור עכשיו');
    expect(text('day-off')).toBe('סופ״ש');
    expect(view.card('london').textContent).toContain('סגור · סופ״ש');
    expect(view.card('london').textContent).toContain('נפתח ביום שני, 10:00');
    expect(text('next-market')).toContain('Sydney');
  });

  it('on Christmas says that everything is closed, and why', () => {
    const view = render(new Date(Date.UTC(2026, 11, 25, 12, 22)));
    expect(view.active()).toEqual([]);
    expect(text('active-session')).toBe('הכול סגור עכשיו');
    expect(text('day-off')).toBe('כריסמס');
    for (const key of ['london', 'frankfurt', 'newyork', 'sydney']) {
      expect(view.card(key).textContent).toContain('סגור · כריסמס');
      expect(view.card(key).textContent).not.toContain('נסגר בעוד');
    }
    expect(view.card('newyork').textContent).toContain('נפתח ביום שני, 15:00');
    // Monday is a holiday in London too.
    expect(view.card('london').textContent).toContain('נפתח ביום שלישי, 10:00');
    expect(text('next-market')).toBe('הבא:🇯🇵Tokyoביום שני, 02:00');
  });

  it('does not count New York before it opens', () => {
    const view = render(new Date(Date.UTC(2026, 11, 14, 12, 22)));
    expect(text('active-session')).toBe('סשן פעיל: לונדון');
    expect(view.active()).toEqual(['london']);
    expect(view.card('newyork').textContent).toContain('נפתח בעוד 38 דק׳');
    expect(view.card('london').textContent).toContain('נסגר בעוד 4:38');
    expect(el.textContent).toContain('יום שני, 14:22');
  });

  it('says when a day is short', () => {
    const view = render(new Date(Date.UTC(2026, 11, 24, 11, 0)));
    expect(view.card('london').textContent).toContain('נסגר בעוד 1:30 · יום קצר');
    expect(view.card('frankfurt').textContent).toContain('סגור · ערב כריסמס');
  });
});
