import { describe, expect, it } from 'vitest';
import dates from '../data/econDates.json';
import news from '../data/econNews.json';
import { CALENDAR_COUNTRIES } from './econCalendarFilters';
import { hebrewEventTitle } from './econCalendarTerms';
import { calendarWeek, isThisWeek, officialEvents } from './econCalendarWeek';

// Wednesday 23/12/2026, local time.
const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const on = (...date) => ({ title: 'CPI', country: 'USD', impact: 'High', date: new Date(...date).toISOString() });

describe('calendarWeek', () => {
  it('runs from Sunday to Sunday, local time', () => {
    expect(calendarWeek(NOW)).toEqual({
      start: new Date(2026, 11, 20).getTime(),
      end: new Date(2026, 11, 27).getTime(),
    });
  });

  it('starts a new week at midnight between Saturday and Sunday', () => {
    expect(calendarWeek(new Date(2026, 11, 26, 23, 59).getTime()).start).toBe(new Date(2026, 11, 20).getTime());
    expect(calendarWeek(new Date(2026, 11, 27, 0, 0).getTime()).start).toBe(new Date(2026, 11, 27).getTime());
  });
});

describe('isThisWeek', () => {
  it('turns down the week in November that the calendar was stuck on', () => {
    const november = [on(2026, 10, 8, 23, 30), on(2026, 10, 12, 15, 30), on(2026, 10, 14, 4, 0)];
    expect(isThisWeek(november, NOW)).toBe(false);
  });

  it('turns down last week, and takes this week also after its last event', () => {
    expect(isThisWeek([on(2026, 11, 14, 15, 30), on(2026, 11, 18, 17, 0)], NOW)).toBe(false);
    const thisWeek = [on(2026, 11, 21, 15, 30), on(2026, 11, 23, 15, 30)];
    expect(isThisWeek(thisWeek, NOW)).toBe(true);
    expect(isThisWeek(thisWeek, new Date(2026, 11, 26, 20, 0).getTime())).toBe(true);
    expect(isThisWeek(thisWeek, new Date(2026, 11, 27, 9, 0).getTime())).toBe(false);
  });

  it('turns down last week when it ends with a release on Sunday morning in China', () => {
    const lastWeek = [on(2026, 11, 18, 17, 0), { ...on(2026, 11, 18), title: 'Manufacturing PMI', date: '2026-12-19T20:30:00-05:00' }];
    expect(isThisWeek(lastWeek, NOW)).toBe(false);
  });

  it('takes next week when its list is out early', () => {
    expect(isThisWeek([on(2026, 11, 28, 15, 30)], new Date(2026, 11, 26, 20, 0).getTime())).toBe(true);
  });

  it('is false for an empty list, a broken date and anything that is not a list', () => {
    for (const bad of [[], [{ title: 'CPI', date: 'soon' }], [null], { error: 'upstream' }, null, undefined]) {
      expect(isThisWeek(bad, NOW)).toBe(false);
    }
  });
});

describe('officialEvents', () => {
  it('lists the big releases between two times, in order, without numbers', () => {
    const events = officialEvents(Date.parse('2026-12-20T00:00Z'), Date.parse('2026-12-27T00:00Z'));
    expect(events.map((e) => [e.date, e.title])).toEqual([
      ['2026-12-23T13:30Z', 'Core PCE Price Index'],
      ['2026-12-23T13:30Z', 'Final GDP'],
      ['2026-12-23T13:30Z', 'Unemployment Claims'],
      ['2026-12-23T13:30Z', 'Durable Goods Orders'],
      ['2026-12-23T15:00Z', 'New Home Sales'],
    ]);
    expect(events[0]).toEqual({ title: 'Core PCE Price Index', country: 'USD', impact: 'High', date: '2026-12-23T13:30Z' });
  });

  it('has the Fed decisions and the jobs reports of 2027 at their New York time', () => {
    const year = officialEvents(Date.parse('2027-01-01T00:00Z'), Date.parse('2028-01-01T00:00Z'));
    const newYork = (title) => year.filter((e) => e.title === title).map((e) => new Date(e.date)
      .toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' }));
    expect(newYork('Federal Funds Rate')).toEqual(Array(7).fill('14:00'));
    expect(newYork('Non-Farm Employment Change')).toEqual(Array(12).fill('08:30'));
    expect(newYork('CPI')).toEqual(Array(12).fill('08:30'));
  });

  const daysOf = (title, timeZone) => dates.events.find((e) => e.title === title).at.filter((d) => d > '2027')
    .map((d) => new Date(d).toLocaleString('sv', { timeZone, dateStyle: 'short', timeStyle: 'short' }));

  it('follows the calendar of 2027 that the Fed changed in November 2026', () => {
    // 26-27/10 is a meeting without a decision, and there is none in December.
    expect(daysOf('Federal Funds Rate', 'America/New_York').slice(-2)).toEqual(['2027-09-15 14:00', '2027-11-17 14:00']);
    expect(daysOf('FOMC Meeting Minutes', 'America/New_York').at(-1)).toBe('2027-12-08 14:00');
  });

  it('has the jobless claims of every week of 2027, on Wednesday when Thursday is a holiday', () => {
    const days = daysOf('Unemployment Claims', 'America/New_York');
    expect(days).toHaveLength(52);
    expect(days.every((d) => d.endsWith('08:30'))).toBe(true);
    expect(days.filter((d) => new Date(d).getDay() !== 4)).toEqual(['2027-11-10 08:30', '2027-11-24 08:30']);
  });

  it('has the eight rate decisions of New Zealand at 14:00 there', () => {
    expect(daysOf('Official Cash Rate', 'Pacific/Auckland')).toEqual(
      ['02-10', '03-17', '05-05', '06-16', '08-04', '09-15', '10-27', '12-08'].map((d) => `2027-${d} 14:00`),
    );
  });

  it('agrees with the dates the simulator has for the same releases', () => {
    const same = { fomc: 'Federal Funds Rate', minutes: 'FOMC Meeting Minutes', claims: 'Unemployment Claims', rbnz: 'Official Cash Rate', nfp: 'Non-Farm Employment Change', cpi: 'CPI' };
    for (const [kind, title] of Object.entries(same)) {
      const at = dates.events.find((e) => e.title === title).at;
      expect(news.events[kind].map(([d]) => d).filter((d) => d > dates.from), title).toEqual(at);
    }
  });

  it('has a Hebrew name, a listed currency and rising dates for every series', () => {
    const codes = CALENDAR_COUNTRIES.map((c) => c.code);
    for (const { title, country, impact, at } of dates.events) {
      expect(hebrewEventTitle(title), title).toBeTruthy();
      expect(codes, title).toContain(country);
      expect(['High', 'Medium'], title).toContain(impact);
      expect(at.length, title).toBeGreaterThan(0);
      for (const date of at) {
        expect(date, title).toMatch(/^20\d\d-\d\d-\d\dT\d\d:\d\dZ$/);
        expect(date.slice(0, 10) >= dates.from && date.slice(0, 10) <= dates.until, `${title} ${date}`).toBe(true);
      }
      expect([...new Set(at)].sort(), title).toEqual(at);
    }
  });
});
