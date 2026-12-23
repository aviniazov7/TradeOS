import { describe, expect, it } from 'vitest';
import { systemChecks } from './adminUtils';

const HOUR = 60 * 60 * 1000;
const health = (more) => ({ cronLast: Date.now(), pushConfigured: true, aiConfigured: true, ...more });
const calendar = (more) => systemChecks({ health: health(more) }).services.find((s) => s.id === 'calendar');

describe('the economic calendar in the system checks', () => {
  it('is fine while the list is renewed', () => {
    expect(calendar({ calendarAt: Date.now() - 2 * HOUR })).toMatchObject({ status: 'ok', sub: "הרשימה עודכנה לפני 2 שע'" });
  });

  it('warns when the list is over a day old, or when there was none this week', () => {
    expect(calendar({ calendarAt: Date.now() - 25 * HOUR }).status).toBe('warn');
    expect(calendar({ calendarAt: null }).status).toBe('warn');
    expect(systemChecks({ health: health({ calendarAt: null }) }).issues).toContain('היומן הכלכלי לא מתעדכן מהמקור');
  });

  it('has no row with a Worker that does not report it yet', () => {
    expect(calendar({})).toBeUndefined();
  });
});
