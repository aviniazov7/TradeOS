import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import {
  CALENDAR_KV_KEY,
  CALENDAR_REFRESH_MS,
  CALENDAR_STALE_MS,
  CALENDAR_UPSTREAM,
  calendarFetchInit,
  calendarHttpResponse,
  loadCalendarWeek,
  parseCalendarEvents,
  readSavedCalendar,
} from './calendarFeed';

// Tuesday 10/11/2026.
const NOW = Date.parse('2026-11-10T12:00:00Z');
const HOUR = 60 * 60 * 1000;
const NEXT_WEEK = NOW + 7 * 24 * HOUR;

const EVENTS = [
  { title: 'Core CPI m/m', country: 'USD', date: '2026-11-09T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' },
  { title: 'GDP q/q', country: 'GBP', date: '2026-11-12T02:00:00-05:00', impact: 'Low', forecast: '0.1%', previous: '0.0%' },
];

const answers = (body, status = 200) => vi.fn(async () => new Response(
  typeof body === 'string' ? body : JSON.stringify(body),
  { status, headers: { 'Content-Type': 'application/json' } },
));

function fakeKv(entries = {}) {
  const store = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    saved: () => JSON.parse(store.get(CALENDAR_KV_KEY) || 'null'),
    get: vi.fn(async (key, type) => {
      const v = store.get(key) ?? null;
      return type === 'json' && v != null ? JSON.parse(v) : v;
    }),
    put: vi.fn(async (key, value) => { store.set(key, value); }),
    delete: vi.fn(async (key) => { store.delete(key); }),
    list: vi.fn(async () => ({ keys: [], list_complete: true })),
  };
}

function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (request) => store.get(request.url)?.clone(),
    put: async (request, response) => { store.set(request.url, response); },
  };
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the source', () => {
  it('parses a week array and rejects HTML, objects, and empty lists', () => {
    expect(parseCalendarEvents(JSON.stringify(EVENTS))).toHaveLength(2);
    expect(parseCalendarEvents('<html>blocked</html>')).toBeNull();
    expect(parseCalendarEvents(JSON.stringify({ error: 'upstream' }))).toBeNull();
    expect(parseCalendarEvents('[]')).toBeNull();
    expect(parseCalendarEvents(JSON.stringify([{ title: '', date: '2026-11-09' }]))).toBeNull();
  });

  it('caches only successful statuses and does not keep a cacheTtl that stores errors', () => {
    const init = calendarFetchInit(50);
    expect(init.headers.Accept).toContain('application/json');
    expect(init.headers['User-Agent']).toContain('Mozilla');
    expect(init.headers.Referer).toContain('forexfactory.com');
    expect(init.cf.cacheTtl).toBeUndefined();
    expect(init.cf.cacheEverything).toBeUndefined();
    expect(init.cf.cacheKey).toBeUndefined();
    expect(init.cf.cacheTtlByStatus).toEqual({ '200-299': 300 });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('loadCalendarWeek', () => {
  it('downloads the week once and keeps it in KV for everyone', async () => {
    const kv = fakeKv();
    const fetchImpl = answers(EVENTS);
    expect(await loadCalendarWeek({ kv, now: NOW, fetchImpl, init: {} })).toEqual({ events: EVENTS, at: NOW });
    expect(fetchImpl).toHaveBeenCalledWith(CALENDAR_UPSTREAM, {});
    expect(kv.saved()).toEqual({ events: EVENTS, at: NOW });

    // Another location, a minute later: no download and no write.
    expect((await loadCalendarWeek({ kv, now: NOW + 60_000, fetchImpl, init: {} })).events).toEqual(EVENTS);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(kv.put).toHaveBeenCalledTimes(1);
  });

  it('asks again when the saved list is old, and keeps the saved week when the source refuses', async () => {
    const kv = fakeKv({ [CALENDAR_KV_KEY]: { events: EVENTS, at: NOW } });
    const later = NOW + CALENDAR_REFRESH_MS;
    const refused = await loadCalendarWeek({ kv, now: later, fetchImpl: answers('<html>Request Denied</html>', 429), init: {} });
    expect(refused).toEqual({ events: EVENTS, at: NOW, error: 'upstream', status: 429 });
    expect(kv.saved().at).toBe(NOW);

    const updated = [{ ...EVENTS[0], forecast: '0.4%' }];
    const answered = await loadCalendarWeek({ kv, now: later, fetchImpl: answers(updated), init: {} });
    expect(answered).toEqual({ events: updated, at: later });
    expect(kv.saved()).toEqual({ events: updated, at: later });
  });

  it('never serves the list of another week, from KV or from the source', async () => {
    const kv = fakeKv({ [CALENDAR_KV_KEY]: { events: EVENTS, at: NOW } });
    expect(await readSavedCalendar(kv, NOW)).toEqual({ events: EVENTS, at: NOW });
    expect(await readSavedCalendar(kv, NEXT_WEEK)).toBeNull();
    expect(await loadCalendarWeek({ kv, now: NEXT_WEEK, fetchImpl: answers('no', 403), init: {} }))
      .toEqual({ events: null, at: 0, error: 'upstream', status: 403 });
    // The source still has the week that ended.
    expect(await loadCalendarWeek({ kv, now: NEXT_WEEK, fetchImpl: answers(EVENTS), init: {} }))
      .toEqual({ events: null, at: 0, error: 'old-week' });
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('says what went wrong with a short code, never with the source\'s page', async () => {
    const load = (fetchImpl) => loadCalendarWeek({ kv: fakeKv(), now: NOW, fetchImpl, init: {} });
    const html = await load(answers('<!DOCTYPE html>secret-upstream-body'));
    expect(html).toEqual({ events: null, at: 0, error: 'shape', status: 200 });
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect((await load(vi.fn(async () => { throw abort; }))).error).toBe('timeout');
    expect((await load(vi.fn(async () => { throw new TypeError('secret-host'); }))).error).toBe('unavailable');
    expect(JSON.stringify(console.warn.mock.calls)).not.toContain('secret');
  });

  it('lets a location that was refused wait before it asks again', async () => {
    const kv = fakeKv();
    const cache = fakeCache();
    const fetchImpl = answers('no', 429);
    const first = await loadCalendarWeek({ kv, cache, now: NOW, fetchImpl, init: {} });
    const second = await loadCalendarWeek({ kv, cache, now: NOW, fetchImpl, init: {} });
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect([...cache.store.values()][0].headers.get('Cache-Control')).toContain('max-age=300');
  });

  it('still answers when KV cannot be read or written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const kv = { get: async () => { throw new Error('down'); }, put: async () => { throw new Error('daily limit'); } };
    expect((await loadCalendarWeek({ kv, now: NOW, fetchImpl: answers(EVENTS), init: {} })).events).toEqual(EVENTS);
  });
});

describe('calendarHttpResponse', () => {
  const cors = { 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' };

  it('says when the list is from, and marks one that is over a day old', async () => {
    const fresh = calendarHttpResponse({ events: EVENTS, at: NOW }, cors, NOW + HOUR);
    expect(fresh.status).toBe(200);
    expect(fresh.headers.get('X-Calendar-Updated')).toBe('2026-11-10T12:00:00.000Z');
    expect(fresh.headers.get('X-Calendar-Stale')).toBeNull();
    expect(fresh.headers.get('Access-Control-Expose-Headers')).toContain('X-Calendar-Updated');
    expect(await fresh.json()).toEqual(EVENTS);

    const old = calendarHttpResponse({ events: EVENTS, at: NOW }, cors, NOW + CALENDAR_STALE_MS + 1);
    expect(old.status).toBe(200);
    expect(old.headers.get('X-Calendar-Stale')).toBe('1');
    expect(old.headers.get('Cache-Control')).toContain('max-age=60');
  });

  it('is a 502 that must not be cached when there is no list', async () => {
    const res = calendarHttpResponse({ events: null, at: 0, error: 'upstream', status: 429 }, cors, NOW);
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(cors['Access-Control-Allow-Origin']);
    expect(await res.json()).toEqual({ error: 'upstream', status: 429 });
  });
});

describe('in the Worker', () => {
  const calendarOnly = (respond) => vi.fn(async (url) => (
    String(url) === CALENDAR_UPSTREAM ? respond() : new Response('{}', { status: 503 })
  ));
  const get = (kv) => worker.fetch(new Request('https://trade-os.tradeos.workers.dev/calendar'), { ALERTS_KV: kv });

  it('GET /calendar gives this week, and later the same week from KV', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.stubGlobal('fetch', calendarOnly(() => new Response(JSON.stringify(EVENTS))));
    const kv = fakeKv();
    const ok = await get(kv);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual(EVENTS);

    vi.stubGlobal('fetch', calendarOnly(() => new Response('nope', { status: 503 })));
    vi.setSystemTime(NOW + 26 * HOUR);
    const later = await get(kv);
    expect(later.status).toBe(200);
    expect(later.headers.get('X-Calendar-Stale')).toBe('1');
    expect(await later.json()).toEqual(EVENTS);
  });

  it('GET /calendar has no November week to show in December', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z'), toFake: ['Date'] });
    vi.stubGlobal('fetch', calendarOnly(() => new Response('nope', { status: 429 })));
    const res = await get(fakeKv());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream', status: 429 });
  });

  it('the cron keeps the week in KV also when nobody asked for the push', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = calendarOnly(() => new Response(JSON.stringify(EVENTS)));
    vi.stubGlobal('fetch', fetchMock);
    const kv = fakeKv();
    await worker.scheduled({ scheduledTime: NOW }, { ALERTS_KV: kv, VAPID_JWK: 'x' });
    expect(kv.saved()).toEqual({ events: EVENTS, at: NOW });
    expect(fetchMock.mock.calls.filter(([url]) => url === CALENDAR_UPSTREAM)).toHaveLength(1);
  });

  it('the push an hour before CPI goes out also when the source is down', async () => {
    // CPI is at 13:30 UTC on 13/01/2027, from the official dates.
    const at = Date.parse('2027-01-13T12:30:00Z');
    vi.useFakeTimers({ now: at, toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', calendarOnly(() => new Response('no', { status: 429 })));
    const kv = fakeKv();
    const schedule = { calendar: { enabled: true } };
    kv.list.mockImplementation(async ({ prefix } = {}) => ({
      keys: prefix === 'usettings:' ? [{ name: 'usettings:user-a', metadata: schedule }] : [],
      list_complete: true,
    }));
    await worker.scheduled({ scheduledTime: at }, { ALERTS_KV: kv, VAPID_JWK: 'x' });
    expect(kv.list).toHaveBeenCalledWith({ prefix: 'push:user-a:' });
    expect(kv.store.get(`sent:cal:user-a:${Date.parse('2027-01-13T13:30:00Z') / 60000}`)).toBe('1');
  });
});
