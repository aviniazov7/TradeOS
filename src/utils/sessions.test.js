import { describe, expect, it } from 'vitest';
import { getSessionFromDate, sessionAtHour, SESSION_UNKNOWN } from './sessions';

describe('trading sessions', () => {
  it('splits the Israel day at 09:00, 14:00, 18:00 and 23:00', () => {
    const day = Array.from({ length: 24 }, (_, h) => sessionAtHour(h));
    expect(day.slice(0, 9).every((s) => s === 'Asia')).toBe(true);
    expect(day.slice(9, 14).every((s) => s === 'London')).toBe(true);
    expect(day.slice(14, 18).every((s) => s === 'London/NY Overlap')).toBe(true);
    expect(day.slice(18, 23).every((s) => s === 'New York')).toBe(true);
    expect(day[23]).toBe('Asia');
  });

  it('reads the hour on Israel\'s clock, in winter and in summer', () => {
    expect(getSessionFromDate('2026-01-15T07:00:00Z')).toBe('London'); // 09:00
    expect(getSessionFromDate('2026-01-15T06:59:00Z')).toBe('Asia'); // 08:59
    expect(getSessionFromDate('2026-07-15T06:00:00Z')).toBe('London'); // 09:00
    expect(getSessionFromDate('2026-07-15T21:30:00Z')).toBe('Asia'); // 00:30
  });

  it('keeps an overnight trade apart from a trade with no date', () => {
    expect(getSessionFromDate(new Date('2026-01-15T23:00:00Z'), { fallback: SESSION_UNKNOWN })).toBe('Asia');
    expect(getSessionFromDate('not a date', { fallback: SESSION_UNKNOWN })).toBe(SESSION_UNKNOWN);
    expect(getSessionFromDate(null)).toBe('');
  });
});
