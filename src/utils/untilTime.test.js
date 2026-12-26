import { describe, expect, it } from 'vitest';
import { until, whenIs } from './untilTime';

const at = (iso) => Date.parse(iso);
// Saturday 26/12/2026, 22:40 in Israel.
const NOW = at('2026-12-26T20:40:00Z');

describe('when something is', () => {
  it('counts down to it, and names the day when it is more than a day away', () => {
    expect(until(NOW + 25 * 60_000, NOW)).toBe('בעוד 25 דק׳');
    expect(until(NOW + 125 * 60_000, NOW)).toBe('בעוד 2:05');
    expect(until(at('2026-12-28T00:00:00Z'), NOW)).toBe('ביום שני, 02:00');
  });

  it('is short: today, tomorrow, a day of the week, or a date', () => {
    expect(whenIs(NOW + 38 * 60_000, NOW)).toBe('בעוד 38 דק׳');
    expect(whenIs(at('2026-12-26T13:30:00Z'), at('2026-12-26T06:00:00Z'))).toBe('היום, 15:30');
    // Less than a day away, and tomorrow all the same.
    expect(whenIs(at('2026-12-27T13:30:00Z'), NOW)).toBe('מחר, 15:30');
    expect(whenIs(at('2026-12-30T19:00:00Z'), NOW)).toBe('יום רביעי, 21:00');
    // A week from now is not called by the name of today.
    expect(whenIs(at('2027-01-02T13:30:00Z'), NOW)).toBe('02/01, 15:30');
  });
});
