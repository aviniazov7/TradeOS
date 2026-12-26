// Downloads this week's economic calendar and puts it where the Workers read
// it from: KV, under calendar:week, as { at, events }.
//
//   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node scripts/save-calendar.mjs <kv namespace id>…
//
// The source refuses most requests of Workers, because they share their
// addresses (docs/ECONOMIC_CALENDAR.md). A GitHub machine has one of its own.
// A run that gets no list changes nothing, and says so with a warning: the
// list that is saved stays, and the next run is three hours away.

import { pathToFileURL } from 'node:url';
import { CALENDAR_KV_KEY, CALENDAR_KV_TTL_SECONDS, calendarFetchInit, readCalendarUpstream } from '../worker/calendarFeed.js';
import { isThisWeek } from '../src/utils/thisWeek.js';

/** Returns { saved, count } or { saved: false, reason }. A failure to save is thrown: it needs a fix. */
export async function saveCalendar({ namespaces, account, token, now = Date.now(), fetchImpl = fetch }) {
  if (!namespaces.length || !account || !token) throw new Error('a KV namespace, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed');
  let events;
  try {
    events = await readCalendarUpstream(fetchImpl, calendarFetchInit(20_000));
  } catch (err) {
    return { saved: false, reason: [err.miss?.error || 'unavailable', err.miss?.status].filter(Boolean).join(' ') };
  }
  // On Sunday the source can still have the week that ended.
  if (!isThisWeek(events, now)) return { saved: false, reason: 'old-week' };
  const body = JSON.stringify({ at: now, events });
  for (const id of namespaces) {
    const res = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${id}/values/${encodeURIComponent(CALENDAR_KV_KEY)}?expiration_ttl=${CALENDAR_KV_TTL_SECONDS}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' }, body,
    });
    if (!res.ok) throw new Error(`KV ${id} answered ${res.status}`);
  }
  return { saved: true, count: events.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { saved, count, reason } = await saveCalendar({
    namespaces: process.argv.slice(2), account: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN,
  });
  console.log(saved ? `Saved ${count} events.` : `::warning::The calendar source gave no list (${reason}). The saved one stays.`);
}
