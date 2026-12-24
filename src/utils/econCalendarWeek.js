// What the economic calendar may show this week. Shared by the page and the
// Worker, so both turn down an old list and fall back to the same dates.

import official from '../data/econDates.json';

/** This week, from Sunday to Sunday in local time, as { start, end } in ms. */
export function calendarWeek(now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

/**
 * Whether a list from the source is still good. The source has one file a
 * week, so a list with nothing after this Sunday is an old file, no matter
 * when it was downloaded. Sunday itself does not count: the file is cut by New
 * York time, and what China publishes on Sunday morning is still Saturday
 * there. Next week's file, which can be out early, is good.
 */
export function isThisWeek(events, now = Date.now()) {
  if (!Array.isArray(events)) return false;
  const monday = calendarWeek(now).start + 24 * 60 * 60 * 1000;
  return events.some((event) => Date.parse(event?.date) >= monday);
}

/**
 * The big releases between two times, from the official schedules
 * (docs/ECONOMIC_CALENDAR.md). Same shape as the source's list, with no
 * forecast and no previous value.
 */
export function officialEvents(from, to) {
  const events = [];
  for (const { title, country, impact, at } of official.events) {
    for (const date of at) {
      const time = Date.parse(date);
      if (time >= from && time < to) events.push({ title, country, date, impact });
    }
  }
  return events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}
