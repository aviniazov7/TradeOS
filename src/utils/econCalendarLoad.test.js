import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALENDAR_CACHE_TTL_MS,
  calendarStaleNotice,
  fetchCalendarWeek,
  officialWeek,
  readCalendarCache,
  tradingViewCalendarUrl,
} from './econCalendarLoad';

const NOW = new Date('2026-11-09T12:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const EVENTS = [{ title: 'Core CPI m/m', country: 'USD', date: '2026-11-09T08:30:00-05:00', impact: 'High' }];

describe('stored economic calendar', () => {
  it('treats a copy from the last hour as fresh', () => {
    const stored = readCalendarCache({ data: EVENTS, ts: NOW - 5 * 60 * 1000 }, NOW);
    expect(stored.fresh).toBe(true);
    expect(stored.events).toEqual(EVENTS);
  });

  it('keeps a copy older than the hour as a fallback, and drops one older than a week', () => {
    const stale = readCalendarCache({ data: EVENTS, ts: NOW - CALENDAR_CACHE_TTL_MS - 1000 }, NOW);
    expect(stale.fresh).toBe(false);
    expect(stale.events).toHaveLength(1);
    expect(readCalendarCache({ data: EVENTS, ts: NOW - 8 * DAY }, NOW)).toBeNull();
  });

  it('drops a copy of another week, even when it was saved a minute ago', () => {
    expect(readCalendarCache({ data: EVENTS, ts: NOW + 7 * DAY - 60_000 }, NOW + 7 * DAY)).toBeNull();
  });

  it('tells when the source gave the list, or when it was saved by an older version', () => {
    expect(readCalendarCache({ data: EVENTS, ts: NOW, at: NOW - 3 * DAY / 24 }, NOW).at).toBe(NOW - 3 * DAY / 24);
    expect(readCalendarCache({ data: EVENTS, ts: NOW - 1000 }, NOW).at).toBe(NOW - 1000);
  });

  it('ignores corrupt, empty, and future-dated cache', () => {
    expect(readCalendarCache('{', NOW)).toBeNull();
    expect(readCalendarCache({ data: [], ts: NOW }, NOW)).toBeNull();
    expect(readCalendarCache({ data: EVENTS, ts: NOW + 60_000 }, NOW)).toBeNull();
    expect(readCalendarCache(null, NOW)).toBeNull();
  });
});

describe('fetchCalendarWeek', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const answer = (body, init) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), init)));

  it('returns the list with its age', async () => {
    answer(EVENTS, { headers: { 'X-Calendar-Updated': '2026-11-08T06:00:00.000Z', 'X-Calendar-Stale': '1' } });
    expect(await fetchCalendarWeek('https://x/calendar', NOW)).toEqual({
      events: EVENTS, at: Date.parse('2026-11-08T06:00:00Z'), stale: true,
    });
  });

  it('takes now for a list that does not say when it was made', async () => {
    answer(EVENTS);
    expect(await fetchCalendarWeek('https://x/calendar', NOW)).toEqual({ events: EVENTS, at: NOW, stale: false });
  });

  it('returns null for another week, for a 502 and for a dead network', async () => {
    answer(EVENTS);
    expect(await fetchCalendarWeek('https://x/calendar', NOW + 7 * DAY)).toBeNull();
    answer({ error: 'upstream' }, { status: 502 });
    expect(await fetchCalendarWeek('https://x/calendar', NOW)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Load failed'); }));
    expect(await fetchCalendarWeek('https://x/calendar', NOW)).toBeNull();
  });
});

it('officialWeek is this week only', () => {
  const now = new Date(2027, 0, 13, 12, 0, 0).getTime();
  expect(officialWeek(now).map((e) => e.title)).toEqual(['CPI', 'PPI', 'Unemployment Claims', 'Retail Sales']);
});

it('the notice of an old list says when it is from, as dd/mm/yyyy', () => {
  expect(calendarStaleNotice(new Date(2026, 11, 22, 9, 5).getTime())).toContain('22/12/2026 09:05');
});

it('the TradingView calendar is in Hebrew, on the host the CSP already allows', () => {
  const url = new URL(tradingViewCalendarUrl({ dark: false }));
  expect(url.origin + url.pathname).toBe('https://s.tradingview.com/embed-widget/events/');
  expect(url.searchParams.get('locale')).toBe('he_IL');
  expect(JSON.parse(decodeURIComponent(url.hash.slice(1)))).toMatchObject({ colorTheme: 'light', importanceFilter: '-1,0,1' });
  expect(JSON.parse(decodeURIComponent(tradingViewCalendarUrl().split('#')[1])).colorTheme).toBe('dark');
});
