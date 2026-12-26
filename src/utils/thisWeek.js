// Which week a list of the economic calendar belongs to. On its own, with no
// data next to it, so plain Node can run it too (scripts/save-calendar.mjs).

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
