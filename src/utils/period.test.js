import { describe, expect, it } from 'vitest';
import { backtestsInPeriod } from './period';

const now = new Date(2026, 11, 24, 15);

describe('backtestsInPeriod', () => {
  const list = [
    { id: 'today', date: new Date(2026, 11, 24, 9).toISOString() },
    { id: 'first moment of the week', date: new Date(2026, 11, 17).toISOString() },
    { id: 'a moment before it', date: new Date(2026, 11, 16, 23, 59, 59).toISOString() },
    { id: 'no date, saved yesterday', createdAt: { toDate: () => new Date(2026, 11, 23) } },
    { id: 'no date at all' },
  ];
  const ids = (period) => backtestsInPeriod(list, period, now).map((b) => b.id);

  it('keeps the trades from the start of the first day', () => {
    expect(ids('week')).toEqual(['today', 'first moment of the week', 'no date, saved yesterday']);
    expect(ids('month')).toEqual(['today', 'first moment of the week', 'a moment before it', 'no date, saved yesterday']);
  });

  it('keeps every trade when no period is chosen', () => {
    expect(backtestsInPeriod(list, 'all', now)).toBe(list);
  });
});
