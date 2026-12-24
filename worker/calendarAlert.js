// The "high-impact USD event in about an hour" push. Pure (no KV / network) so
// the timing and the wording are unit-tested; index.js decides who gets it.
//
// Event names come from the same Hebrew dictionary the calendar page uses
// (src/utils/econCalendarTerms.js, a dependency-free module), falling back to
// the English title when an event isn't in it.
import { hebrewEventTitle } from '../src/utils/econCalendarTerms.js';

export const CALENDAR_ALERT_TITLE = '📅 אירוע כלכלי בעוד שעה';
const MAX_NAMED = 3; // a push body is read in a glance — cap how many events it spells out

/**
 * The high-impact USD events that start in 55 to 65 minutes, grouped by their
 * exact minute: [{ bucket, date, events }]. Releases at the same time ("FOMC
 * Statement" + "Federal Funds Rate") are one push, and `bucket` marks it as
 * sent, whichever list the event came from.
 */
export function upcomingAlerts(events, now = Date.now()) {
  const slots = new Map();
  for (const event of events) {
    if (event.impact !== 'High' || event.country !== 'USD') continue;
    const at = Date.parse(event.date);
    const minutes = (at - now) / 60000;
    if (!(minutes >= 55 && minutes <= 65)) continue;
    const bucket = Math.floor(at / 60000);
    if (!slots.has(bucket)) slots.set(bucket, { bucket, date: event.date, events: [] });
    slots.get(bucket).events.push(event);
  }
  return [...slots.values()];
}

/** HH:MM in Israel time for an ISO timestamp. */
export function israelTime(dateIso) {
  return new Date(dateIso).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
}

const hebName = (title) => hebrewEventTitle(title) || title;

function detail(e) {
  const parts = [];
  if (e.forecast) parts.push(`תחזית: ${e.forecast}`);
  if (e.previous) parts.push(`קודם: ${e.previous}`);
  return parts.join(' | ');
}

/**
 * Body for one time slot. `events` are the high-impact USD events that start at
 * the same minute (e.g. "FOMC Statement" + "Federal Funds Rate"), which collapse
 * into a single push.
 */
export function calendarAlertBody(events, dateIso) {
  const time = israelTime(dateIso);
  const byTitle = new Map();
  for (const e of events) if (e?.title && !byTitle.has(e.title)) byTitle.set(e.title, e);
  const named = [...byTitle.values()].map((e) => ({ name: hebName(e.title), detail: detail(e) }));

  if (named.length === 1) {
    const [e] = named;
    return `${e.name} (USD) · ${time} שעון ישראל${e.detail ? ` · ${e.detail}` : ''} · צפי לתנודתיות ⚠️`;
  }
  const shown = named.slice(0, MAX_NAMED).map((e) => (e.detail ? `${e.name} (${e.detail})` : e.name));
  const more = named.length > MAX_NAMED ? ` ועוד ${named.length - MAX_NAMED}` : '';
  return `${shown.join(' + ')}${more} (USD) · ${time} שעון ישראל · צפי לתנודתיות ⚠️`;
}
