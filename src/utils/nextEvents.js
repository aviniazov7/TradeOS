// The releases that can move the market in the next two weeks, for the home
// page. It is loaded on its own: the dates and the Hebrew names of the
// calendar are too heavy for the first page.

import { fetchCalendarWeek, loadCalendarCopy, saveCalendarCopy } from './econCalendarLoad';
import { hebrewEventTitle } from './econCalendarTerms';
import { calendarWeek, officialEvents } from './econCalendarWeek';

const AHEAD_MS = 14 * 24 * 60 * 60 * 1000;

// A few come out in the same minute. This is the one people wait for.
const FIRST = [/federal funds rate/i, /fomc/i, /^non-farm employment/i, /\bcpi\b/i, /\bpce\b/i, /\bgdp\b/i, /\bppi\b/i, /retail sales/i, /^ism/i, /unemployment rate/i];
const place = ({ title }) => { const i = FIRST.findIndex((name) => name.test(title)); return i < 0 ? FIRST.length : i; };

/**
 * What is ahead for the dollar, which moves crypto, gold and the indices too: one row for each moment,
 * { at, title, more, strong }. `more` is how many others come out with it.
 * @param week this week's list from the source, or null. The official dates are used after it, and instead of it.
 */
export function eventsAhead(week, now = Date.now()) {
  const ahead = (events) => events.filter(({ country, impact, date }) => country === 'USD' && impact !== 'Low' && impact !== 'Holiday' && Date.parse(date) > now);
  const listed = ahead(week || []);
  const times = new Set(listed.map(({ date }) => Date.parse(date)));
  // On a Saturday the list can already be next week's: what it has is not counted again.
  const official = ahead(officialEvents(week ? calendarWeek(now).end : now, now + AHEAD_MS)).filter(({ date }) => !times.has(Date.parse(date)));
  const moments = new Map();
  for (const event of [...listed, ...official]) {
    const at = Date.parse(event.date);
    moments.set(at, [...(moments.get(at) || []), event]);
  }
  return [...moments].sort(([a], [b]) => a - b).map(([at, events]) => {
    const strong = events.filter((event) => event.impact === 'High');
    const [first, ...others] = (strong.length ? strong : events).sort((a, b) => place(a) - place(b));
    return { at, title: hebrewEventTitle(first.title) || first.title, more: others.length, strong: strong.length > 0 };
  });
}

/** Gives the list at once, from this device or from the official dates, and again when the source has a newer one. */
export async function loadEventsAhead(workerUrl, onEvents) {
  const saved = loadCalendarCopy();
  onEvents(eventsAhead(saved?.events || null));
  if (saved?.fresh) return;
  const week = await fetchCalendarWeek(`${workerUrl}/calendar`);
  if (!week) return;
  saveCalendarCopy(week);
  onEvents(eventsAhead(week.events));
}
