// What the economic calendar may show this week. Shared by the page and the
// Worker, so both turn down an old list and fall back to the same dates.

import official from '../data/econDates.json';

export { calendarWeek, isThisWeek } from './thisWeek.js';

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
