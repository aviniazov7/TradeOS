// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickNext } from '../hooks/useNextEvent';
import { eventsAhead, loadEventsAhead } from './nextEvents';

const row = (title, date, impact = 'High', country = 'USD') => ({ title, country, date, impact, forecast: '', previous: '' });
const hebrew = /[א-ת]/;
// Monday 04/01/2027, 10:00 in Israel. The jobs report is on Friday.
const NOW = Date.parse('2027-01-04T08:00:00Z');
const JOBS = '2027-01-08T13:30:00Z';
const WEEK = [
  row('ISM Manufacturing PMI', '2027-01-04T15:00:00Z', 'Medium'), row('Average Hourly Earnings m/m', JOBS), row('Non-Farm Employment Change', JOBS), row('Unemployment Rate', JOBS),
  row('Official Bank Rate', '2027-01-05T12:00:00Z', 'High', 'GBP'), row('Bank Holiday', '2027-01-06T12:00:00Z', 'Holiday'), row('Crude Oil Inventories', '2027-01-06T15:30:00Z', 'Low'),
];

describe('the economic releases that are ahead', () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('are the ones of the dollar, with the one people wait for in the front', () => {
    const [first, jobs] = eventsAhead(WEEK, NOW);
    expect(first).toMatchObject({ at: Date.parse('2027-01-04T15:00:00Z'), more: 0, strong: false });
    expect(jobs).toMatchObject({ at: Date.parse(JOBS), title: 'השינוי במספר המועסקים במגזר הלא-חקלאי', more: 2, strong: true });
  });

  it('go on after this week by the official dates, and are only those without a list', () => {
    const after = Date.parse('2027-01-09T22:00:00Z');
    expect(eventsAhead(WEEK, NOW).filter(({ at }) => at > after).length).toBeGreaterThan(0);
    const official = eventsAhead(null, NOW);
    expect(official.some(({ at, title }) => at === Date.parse(JOBS) && hebrew.test(title))).toBe(true);
    // One row for each moment, also where both lists have it.
    for (const list of [official, eventsAhead(WEEK, NOW)]) expect(new Set(list.map(({ at }) => at)).size).toBe(list.length);
  });

  it('are not counted twice on a Saturday, when the list of next week is already out', () => {
    const saturday = Date.parse('2027-01-02T10:00:00Z');
    expect(eventsAhead(WEEK, saturday).find(({ at }) => at === Date.parse(JOBS))).toMatchObject({ title: 'השינוי במספר המועסקים במגזר הלא-חקלאי', more: 2 });
  });

  it('show the next strong one, and in a quiet week the next of any size', () => {
    expect(pickNext(eventsAhead(WEEK, NOW), NOW).at).toBe(Date.parse(JOBS));
    // The minute it is out, the next one.
    expect(pickNext(eventsAhead(WEEK, NOW), Date.parse(JOBS)).at).toBeGreaterThan(Date.parse(JOBS));
    const quiet = Date.parse('2026-12-26T20:40:00Z');
    expect(pickNext(eventsAhead(null, quiet), quiet)).toMatchObject({ title: 'פרוטוקול ישיבת ה-FOMC', at: Date.parse('2026-12-30T19:00:00Z'), strong: false });
    expect(pickNext([], NOW)).toBeNull();
  });

  it('are here at once, and again with the list of the source, which is kept on the device', async () => {
    const lists = [];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(WEEK))));
    await loadEventsAhead('https://worker.test', (list) => lists.push(list));
    expect(fetch.mock.calls[0][0]).toBe('https://worker.test/calendar');
    expect(lists).toHaveLength(2);
    expect(lists[0].find(({ at }) => at === Date.parse(JOBS)).more).toBe(0);
    expect(lists[1].find(({ at }) => at === Date.parse(JOBS)).more).toBe(2);
    // The next visit in the hour does not ask again.
    await loadEventsAhead('https://worker.test', (list) => lists.push(list));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(lists[2]).toEqual(lists[1]);
  });

  it('stay when the source does not answer', async () => {
    const lists = [];
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"upstream","status":429}', { status: 502 })));
    await loadEventsAhead('https://worker.test', (list) => lists.push(list));
    expect(lists).toHaveLength(1);
    expect(lists[0].length).toBeGreaterThan(0);
  });
});
