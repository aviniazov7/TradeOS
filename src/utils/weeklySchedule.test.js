import { describe, expect, it } from 'vitest';
import {
  WEEKLY_SEND_MINUTES, defaultWeek, nearestWeek, nextWeeklySend, recentWeek, summaryWeekFor, weeklyDue,
} from './weeklySchedule';

// Winter clock: Israel is UTC+2. 13/12/2026 is a Sunday.
const il = (day, time) => Date.parse(`${day}T${time}:00+02:00`);
const sunday = { enabled: true, day: 0, time: '08:00' };

describe('which week a summary is about', () => {
  it('is the ended week from Sunday to Wednesday, and the ending one from Thursday', () => {
    for (const day of ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']) expect(summaryWeekFor(day), day).toBe('2026-12-13');
    for (const day of ['2026-12-17', '2026-12-18', '2026-12-19']) expect(summaryWeekFor(day), day).toBe('2026-12-13');
    expect(summaryWeekFor('2026-12-16')).toBe('2026-12-06');
  });
});

describe('the week the page opens on', () => {
  const wednesday = '2026-12-23';

  it('is the one a summary is about today', () => {
    expect(defaultWeek(wednesday, ['2026-12-06', '2026-12-13', '2026-12-20'])).toBe('2026-12-13');
    expect(defaultWeek('2026-12-24', ['2026-12-06', '2026-12-13', '2026-12-20'])).toBe('2026-12-20');
  });

  it('is another one when nothing closed in that week: this week, or the last one with a trade', () => {
    expect(defaultWeek(wednesday, ['2026-12-06', '2026-12-20'])).toBe('2026-12-20');
    expect(defaultWeek(wednesday, ['2026-10-04', '2026-11-01'])).toBe('2026-11-01');
    expect(defaultWeek(wednesday, [])).toBe('2026-12-13');
  });

  it('finds the closest week before, and after only when there is none before', () => {
    const weeks = ['2026-11-01', '2026-11-29', '2026-12-20'];
    expect(nearestWeek('2026-12-13', weeks)).toBe('2026-11-29');
    expect(nearestWeek('2026-10-04', weeks)).toBe('2026-11-01');
    expect(nearestWeek('2026-12-13', [])).toBeNull();
  });
});

describe('the week the home page has a line about', () => {
  // 20/12 to 26/12, a day at a time.
  const days = Array.from({ length: 7 }, (_, i) => `2026-12-${20 + i}`);

  it('is the week the page opens on, on every day of the week', () => {
    for (const weeks of [['2026-12-13', '2026-12-20'], ['2026-12-13'], ['2026-12-20'], ['2026-11-01', '2026-12-13']]) {
      for (const day of days) expect(recentWeek(day, weeks), `${day} ${weeks}`).toBe(defaultWeek(day, weeks));
    }
  });

  it('is this week or the last one, and none when nothing closed in either', () => {
    for (const day of days) {
      expect(recentWeek(day, ['2026-12-13']), day).toBe('2026-12-13');
      expect(recentWeek(day, ['2026-12-06']), day).toBeNull();
      expect(recentWeek(day, []), day).toBeNull();
    }
  });

  it('does not count a week that is still ahead', () => {
    expect(recentWeek('2026-12-23', ['2026-12-27'])).toBeNull();
    expect(recentWeek('2026-12-23', ['2026-12-13', '2026-12-27'])).toBe('2026-12-13');
  });
});

describe('when a summary is due', () => {
  it('is due from its minute, for three hours', () => {
    expect(weeklyDue(sunday, il('2026-12-20', '07:59'))).toBeNull();
    expect(weeklyDue(sunday, il('2026-12-20', '08:00'))).toEqual({ day: '2026-12-20', week: '2026-12-13' });
    expect(weeklyDue(sunday, il('2026-12-20', '10:59'))).toEqual({ day: '2026-12-20', week: '2026-12-13' });
    expect(weeklyDue(sunday, il('2026-12-20', '11:00'))).toBeNull();
    expect(weeklyDue(sunday, il('2026-12-21', '08:00'))).toBeNull();
    expect(WEEKLY_SEND_MINUTES).toBe(180);
  });

  it('keeps the day it was planned for when the three hours cross midnight', () => {
    const late = { enabled: true, day: 6, time: '23:00' };
    expect(weeklyDue(late, il('2026-12-20', '01:30'))).toEqual({ day: '2026-12-19', week: '2026-12-13' });
    expect(weeklyDue(late, il('2026-12-20', '02:00'))).toBeNull();
  });

  it('goes by Israel\'s clock in summer too', () => {
    const summer = (time) => Date.parse(`2026-07-05T${time}:00+03:00`);
    expect(weeklyDue(sunday, summer('07:59'))).toBeNull();
    expect(weeklyDue(sunday, summer('08:00'))).toEqual({ day: '2026-07-05', week: '2026-06-28' });
  });

  it('does not send for a time that had already passed when it was switched on', () => {
    const since = il('2026-12-20', '08:20');
    expect(weeklyDue({ ...sunday, since }, il('2026-12-20', '08:30'))).toBeNull();
    expect(weeklyDue({ ...sunday, since }, il('2026-12-27', '08:00'))).toEqual({ day: '2026-12-27', week: '2026-12-20' });
    expect(weeklyDue({ ...sunday, since: il('2026-12-20', '07:50') }, il('2026-12-20', '08:00'))).not.toBeNull();
  });

  it('is never due when it is off, or the settings are not usable', () => {
    const now = il('2026-12-20', '08:00');
    for (const bad of [null, undefined, {}, { ...sunday, enabled: false }, { ...sunday, enabled: 'true' }, { ...sunday, day: 7 },
      { ...sunday, day: '0' }, { ...sunday, day: undefined }, { ...sunday, time: '8:00' }, { ...sunday, time: '24:00' }, { ...sunday, time: null }]) {
      expect(weeklyDue(bad, now), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('the next sending', () => {
  it('is today before the minute, and next week after it', () => {
    expect(nextWeeklySend(sunday, il('2026-12-20', '07:59'))).toEqual({ day: '2026-12-20', time: '08:00', week: '2026-12-13' });
    expect(nextWeeklySend(sunday, il('2026-12-20', '08:00'))).toEqual({ day: '2026-12-27', time: '08:00', week: '2026-12-20' });
    expect(nextWeeklySend({ day: 4, time: '20:30' }, il('2026-12-20', '12:00'))).toEqual({ day: '2026-12-24', time: '20:30', week: '2026-12-20' });
    expect(nextWeeklySend({ day: 2, time: '20:30' }, il('2026-12-20', '12:00'))).toEqual({ day: '2026-12-22', time: '20:30', week: '2026-12-13' });
    expect(nextWeeklySend({ day: 9, time: '20:30' }, il('2026-12-20', '12:00'))).toBeNull();
    expect(nextWeeklySend(null, il('2026-12-20', '12:00'))).toBeNull();
  });

  it('is the one that comes due, for every day and time of a month', () => {
    const wrong = [];
    for (let day = 0; day < 7; day += 1) {
      for (const time of ['00:00', '08:00', '23:30']) {
        const weekly = { enabled: true, day, time };
        for (let now = il('2026-12-01', '00:10'); now < il('2026-12-29', '00:00'); now += 11 * 3600000) {
          const next = nextWeeklySend(weekly, now);
          const due = weeklyDue(weekly, il(next.day, time));
          if (due?.day !== next.day || due?.week !== next.week || il(next.day, time) <= now) wrong.push([day, time, new Date(now).toISOString()]);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
