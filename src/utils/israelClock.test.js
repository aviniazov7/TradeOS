import { describe, expect, it } from 'vitest';
import {
  isDayKey, israelClock, shiftDay, weekStartOf, weekdayOf, weeksBetween,
} from './israelClock';

const at = (iso) => israelClock(Date.parse(iso));

describe('israelClock', () => {
  it('reads the day, the weekday and the minute in winter and in summer', () => {
    expect(at('2026-12-13T21:59:00Z')).toEqual({ day: '2026-12-13', weekday: 0, minute: 1439, midnight: false });
    expect(at('2026-12-13T22:00:00Z')).toEqual({ day: '2026-12-14', weekday: 1, minute: 0, midnight: true });
    expect(at('2026-07-04T20:59:00Z')).toEqual({ day: '2026-07-04', weekday: 6, minute: 1439, midnight: false });
    expect(at('2026-07-04T21:00:00Z')).toEqual({ day: '2026-07-05', weekday: 0, minute: 0, midnight: true });
  });

  it('is right on the two days a year the clock moves', () => {
    // 27/03/2026, 02:00 becomes 03:00. 25/10/2026, 02:00 becomes 01:00.
    expect(at('2026-03-26T23:59:00Z').minute).toBe(119);
    expect(at('2026-03-27T00:00:00Z').minute).toBe(180);
    expect(at('2026-10-24T22:59:00Z').minute).toBe(119);
    expect(at('2026-10-24T23:00:00Z').minute).toBe(60);
    expect(at('2026-10-25T22:30:00Z')).toMatchObject({ day: '2026-10-26', minute: 30 });
  });

  it('agrees with the formatter at every hour of a year', () => {
    const format = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const wrong = [];
    for (let ms = Date.UTC(2026, 0, 1, 0, 17); ms < Date.UTC(2027, 0, 1); ms += 3600000) {
      const p = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, value]));
      const clock = israelClock(ms);
      if (clock.day !== `${p.year}-${p.month}-${p.day}` || clock.minute !== Number(p.hour) * 60 + Number(p.minute)) wrong.push(new Date(ms).toISOString());
    }
    expect(wrong).toEqual([]);
  });
});

describe('day keys', () => {
  it('move by whole days over a month, a year and a clock change', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
    expect(shiftDay('2026-03-26', 2)).toBe('2026-03-28');
    expect(shiftDay('2026-10-24', 2)).toBe('2026-10-26');
  });

  it('know their weekday and their Sunday', () => {
    expect(weekdayOf('2026-12-13')).toBe(0);
    expect(weekdayOf('2026-12-19')).toBe(6);
    expect(weekStartOf('2026-12-13')).toBe('2026-12-13');
    expect(weekStartOf('2026-12-19')).toBe('2026-12-13');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-27');
    expect(weeksBetween('2026-10-25', '2026-12-13')).toBe(7);
    expect(weeksBetween('2026-12-13', '2026-12-13')).toBe(0);
  });

  it('are only real days in this one shape', () => {
    expect(isDayKey('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-29', '2026-13-01', '2026-1-1', '13/12/2026', '2026-12-13T00:00', '', null, undefined, 20261213, {}]) {
      expect(isDayKey(bad), String(bad)).toBe(false);
    }
  });
});
