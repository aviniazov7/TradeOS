// This week's list for the economic calendar, from Forex Factory's public
// weekly export.
//
// The export allows an address two downloads in five minutes. Workers share
// their outgoing addresses, so other people's Workers use that up and most of
// our requests are refused. A GitHub Action downloads the list from an address
// of its own every three hours and puts it in KV (scripts/save-calendar.mjs).
// Every location, the page and the push alert read that copy, and the Worker
// asks the source itself only when it gets old. A list of another week is never served: with none for this
// week /calendar answers 502, and the page and the alert use the official
// release dates instead (src/utils/econCalendarWeek.js).

import { isThisWeek } from '../src/utils/thisWeek.js';

export const CALENDAR_UPSTREAM = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
export const CALENDAR_TIMEOUT_MS = 8000;
export const CALENDAR_KV_KEY = 'calendar:week';
// Longer than the time between two runs of the Action, which can start late.
export const CALENDAR_REFRESH_MS = 5 * 60 * 60 * 1000;
// Older than this, the page says when the list is from.
export const CALENDAR_STALE_MS = 24 * 60 * 60 * 1000;
export const CALENDAR_MISS_CACHE = 'https://cache.tradeos/calendar-miss';
const MISS_SECONDS = 5 * 60;
export const CALENDAR_KV_TTL_SECONDS = 8 * 24 * 60 * 60;

// A normal browser profile. The previous TradeOS user-agent was refused by
// the source when the request came from a Worker.
export const CALENDAR_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://www.forexfactory.com/',
};

export function calendarTimeoutSignal(ms = CALENDAR_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  if (typeof timer?.unref === 'function') timer.unref();
  return controller.signal;
}

export function calendarFetchInit(timeoutMs = CALENDAR_TIMEOUT_MS) {
  return {
    headers: CALENDAR_HEADERS,
    // No cacheKey: caching under a different host failed the Worker fetch.
    // 2xx only, so a 403/502 cannot stick for the TTL.
    cf: {
      cacheTtlByStatus: { '200-299': 300 },
    },
    signal: calendarTimeoutSignal(timeoutMs),
  };
}

export function parseCalendarEvents(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(data) || data.length === 0) return null;
  const events = data.filter((row) => row
    && typeof row === 'object'
    && typeof row.title === 'string'
    && row.title.trim()
    && typeof row.date === 'string'
    && row.date);
  return events.length ? events : null;
}

// What went wrong, as a short code and the source's status. Never its body.
function missed(error, status) {
  return Object.assign(new Error(error), { miss: status ? { error, status } : { error } });
}

export async function readCalendarUpstream(fetchImpl = fetch, init = calendarFetchInit()) {
  let res;
  let text;
  try {
    res = await fetchImpl(CALENDAR_UPSTREAM, init);
    if (res.ok) text = await res.text();
  } catch (err) {
    throw missed(err?.name === 'AbortError' || err?.name === 'TimeoutError' ? 'timeout' : 'unavailable');
  }
  if (!res.ok) throw missed('upstream', res.status);
  const events = parseCalendarEvents(text);
  // The "too many requests" page can come as a 200 with HTML.
  if (!events) throw missed('shape', res.status);
  return events;
}

/** The list saved in KV as { events, at }, or null when it is not this week's. */
export async function readSavedCalendar(kv, now = Date.now()) {
  let saved = null;
  try { saved = await kv?.get(CALENDAR_KV_KEY, 'json'); } catch { /* same as no copy */ }
  if (!isThisWeek(saved?.events, now)) return null;
  return { events: saved.events, at: Number(saved.at) || 0 };
}

async function saveCalendar(kv, events, at) {
  try {
    await kv?.put(CALENDAR_KV_KEY, JSON.stringify({ at, events }), { expirationTtl: CALENDAR_KV_TTL_SECONDS });
  } catch (err) {
    console.error('calendar save', err?.message || err);
  }
}

async function readMiss(cache) {
  try {
    const hit = await cache?.match(new Request(CALENDAR_MISS_CACHE));
    return hit ? await hit.json() : null;
  } catch {
    return null;
  }
}

async function saveMiss(cache, miss) {
  try {
    await cache?.put(new Request(CALENDAR_MISS_CACHE), new Response(JSON.stringify(miss), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${MISS_SECONDS}` },
    }));
  } catch { /* the next request asks the source again */ }
}

/**
 * This week's list: { events, at, error?, status? }. `events` is null when
 * there is none, `at` is when it was downloaded, and `error` with `status`
 * say why the source did not answer.
 *
 * The source is asked only when the saved list is missing or five hours old.
 * `cache` makes a location that was refused wait five minutes. The cron passes
 * none and tries on each of its ticks, ten minutes apart.
 */
export async function loadCalendarWeek({ kv, cache = null, now = Date.now(), fetchImpl = fetch, init } = {}) {
  const saved = await readSavedCalendar(kv, now);
  if (saved && now - saved.at < CALENDAR_REFRESH_MS) return saved;
  const fallback = saved || { events: null, at: 0 };

  const recent = await readMiss(cache);
  if (recent) return { ...fallback, ...recent };

  try {
    const events = await readCalendarUpstream(fetchImpl, init || calendarFetchInit());
    // On Sunday the export can still be the week that ended.
    if (!isThisWeek(events, now)) throw missed('old-week');
    await saveCalendar(kv, events, now);
    return { events, at: now };
  } catch (err) {
    const miss = err.miss || { error: 'unavailable' };
    console.warn('calendar source', miss.error, miss.status || '');
    await saveMiss(cache, miss);
    return { ...fallback, ...miss };
  }
}

export function calendarHttpResponse({ events, at, error, status }, cors, now = Date.now()) {
  if (!events) {
    return new Response(JSON.stringify({ error: error || 'unavailable', status }), {
      status: 502,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const stale = now - at > CALENDAR_STALE_MS;
  return new Response(JSON.stringify(events), {
    status: 200,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${stale ? 60 : 300}`,
      'Access-Control-Expose-Headers': 'X-Calendar-Stale, X-Calendar-Updated',
      'X-Calendar-Updated': new Date(at).toISOString(),
      ...(stale ? { 'X-Calendar-Stale': '1' } : {}),
    },
  });
}
