// Where the calendar page gets its week, in this order: the copy from the last
// hour in localStorage, the Worker's /calendar, an older copy of this week,
// and the official release dates. A list of another week is never shown.

import { calendarWeek, isThisWeek, officialEvents } from './econCalendarWeek';
import { formatDateTime } from './formatters';

export const CALENDAR_CACHE_TTL_MS = 60 * 60 * 1000;
export const CALENDAR_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const CALENDAR_CACHE_KEY = 'tradeos_econ_calendar_v3';

export const CALENDAR_OFFICIAL_NOTICE = 'היומן המלא שלנו לא זמין כרגע, ולכן כאן רק האירועים הגדולים של השבוע, בלי תחזיות. ביומן של TradingView יש את כל האירועים עם התחזיות.';
export const CALENDAR_FULL_NOTICE = 'זה היומן של TradingView, עם כל האירועים והתחזיות.';
export const CALENDAR_LOAD_ERROR = 'היומן הכלכלי לא זמין כרגע. המקור לא הגיב, ואין עדכון שמור להצגה.';

export function calendarStaleNotice(at) {
  return `המקור לא עונה כרגע. זה העדכון האחרון שיש, מ-${formatDateTime(at)}.`;
}

/**
 * The copy saved on this device as { events, fresh, at }, or null. `ts` is when
 * the Worker was asked, `at` is when the source gave the list.
 */
export function readCalendarCache(raw, now = Date.now()) {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed.ts !== 'number' || !isThisWeek(parsed.data, now)) return null;
    const age = now - parsed.ts;
    if (!Number.isFinite(age) || age < 0 || age > CALENDAR_CACHE_MAX_AGE_MS) return null;
    return { events: parsed.data, fresh: age < CALENDAR_CACHE_TTL_MS, at: parsed.at || parsed.ts };
  } catch {
    return null;
  }
}

export function loadCalendarCopy() {
  try { return readCalendarCache(localStorage.getItem(CALENDAR_CACHE_KEY)); } catch { return null; }
}

export function saveCalendarCopy({ events, at, stale }) {
  try {
    // An old list must not look fresh, or "נסה שוב" would skip the network
    // for an hour.
    localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify({ data: events, at, ts: stale ? at : Date.now() }));
  } catch { /* quota or private mode */ }
}

/** This week from the Worker as { events, at, stale }, or null when it has none. */
export async function fetchCalendarWeek(url, now = Date.now()) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const events = await res.json();
    if (!isThisWeek(events, now)) return null;
    return {
      events,
      at: Date.parse(res.headers.get('X-Calendar-Updated')) || now,
      stale: res.headers.get('X-Calendar-Stale') === '1',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The big releases of this week, for when there is no list at all. */
export function officialWeek(now = Date.now()) {
  const { start, end } = calendarWeek(now);
  return officialEvents(start, end);
}

/**
 * TradingView's own calendar as a plain iframe, the same way the terminal
 * embeds its charts, so no script and no CSP change are needed.
 */
export function tradingViewCalendarUrl({ dark = true } = {}) {
  const config = {
    colorTheme: dark ? 'dark' : 'light',
    isTransparent: false,
    width: '100%',
    height: '100%',
    importanceFilter: '-1,0,1',
    countryFilter: 'us,eu,gb,jp,ca,au,cn,de,fr,it',
  };
  return `https://s.tradingview.com/embed-widget/events/?locale=he_IL#${encodeURIComponent(JSON.stringify(config))}`;
}
