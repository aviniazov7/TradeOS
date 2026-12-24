// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import WeeklyStrip from './WeeklyStrip';

const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
const trade = (id, day, pnl, more = {}) => ({
  id, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London', strategy: 'Breakout', stopLoss: 90,
  result: pnl > 0 ? 'win' : 'loss', netPnl: pnl, entryDate: il(day), exitDate: il(day, '12:30'), ...more,
});
const clean = (text) => (text || '').replace(/[\u200E\u2066-\u2069]/g, '');

describe('the weekly summary on the home page', () => {
  let root;
  let el;
  const show = async (trades, props = {}) => {
    await act(async () => { root.render(<MemoryRouter><WeeklyStrip trades={trades} {...props} /></MemoryRouter>); });
    return el.querySelector('[data-testid="weekly-strip"]');
  };

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(il('2026-12-23', '10:00'));
    el = document.createElement('div');
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    vi.useRealTimers();
  });

  it('says the money, the dates and the one thing, and opens the page', async () => {
    const strip = await show([trade('a', '2026-12-14', 200), trade('b', '2026-12-15', -60, { mistakes: ['no_plan'] })]);
    expect(clean(strip.textContent)).toBe('הסיכום השבועילשפר: להיכנס רק עם תוכנית+$140.0013/12 עד 19/12');
    expect(strip.getAttribute('href')).toBe('/weekly');
  });

  it('hides the money together with the other amounts of the home page', async () => {
    const strip = await show([trade('a', '2026-12-14', 200)], { hidden: true });
    expect(strip.textContent).toContain('••••');
    expect(strip.textContent).not.toContain('$');
  });

  it('counts the trades when there is nothing to advise yet', async () => {
    expect(clean((await show([trade('a', '2026-12-14', 200)])).textContent)).toContain('נסגרה עסקה אחת');
    expect(clean((await show([trade('a', '2026-12-14', 200), trade('b', '2026-12-15', 5)])).textContent)).toContain('נסגרו 2 עסקאות');
  });

  it('is about the current week from Thursday on', async () => {
    const trades = [trade('a', '2026-12-14', 200), trade('b', '2026-12-21', 35)];
    expect(clean((await show(trades)).textContent)).toContain('+$200.00');
    await act(async () => { root.unmount(); });
    root = createRoot(el);
    vi.setSystemTime(il('2026-12-24', '10:00'));
    expect(clean((await show(trades)).textContent)).toContain('+$35.0020/12 עד 24/12');
  });

  it('keeps the last week on Thursday until a trade closes in the new one', async () => {
    vi.setSystemTime(il('2026-12-24', '10:00'));
    expect(clean((await show([trade('a', '2026-12-14', 200)])).textContent)).toContain('+$200.0013/12 עד 19/12');
  });

  it('is about the current week before Thursday too, when nothing closed in the last one', async () => {
    expect(clean((await show([trade('a', '2026-12-21', 35)])).textContent)).toContain('+$35.0020/12 עד 23/12');
  });

  it('is not there when no trade closed in this week or in the last one', async () => {
    const old = trade('a', '2026-12-12', 200);
    const typo = trade('b', '2027-12-14', 50);
    for (const day of ['2026-12-23', '2026-12-24']) {
      vi.setSystemTime(il(day, '10:00'));
      expect(await show([]), day).toBeNull();
      expect(await show([old, typo]), day).toBeNull();
    }
  });
});
