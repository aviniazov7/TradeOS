import { israelClock, shiftDay, weekStartOf, weekdayOf } from './israelClock';

// When the weekly summary is sent, and which week it is about. Pure: the page
// tells the user the next sending, and the cron asks whether one is due.

/** A summary that missed its minute is still sent for this long. */
export const WEEKLY_SEND_MINUTES = 180;

const THURSDAY = 4;

function minutesOf(time) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time ?? ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

const isWeekday = (day) => Number.isInteger(day) && day >= 0 && day <= 6;

/**
 * The week (its Sunday) a summary read on this day is about: from Thursday on
 * the week that is ending, before that the one that has ended.
 */
export function summaryWeekFor(dayKey) {
  const week = weekStartOf(dayKey);
  return weekdayOf(dayKey) >= THURSDAY ? week : shiftDay(week, -7);
}

/** The closest week with a closed trade: before this one, or after it when there is none. */
export function nearestWeek(week, weeks) {
  const before = weeks.filter((w) => w < week);
  return before[before.length - 1] || weeks.find((w) => w > week) || null;
}

/**
 * The week the page opens on: the one a summary is about today, or when
 * nothing closed in it, one that has something to show.
 * @param {string[]} weeks every week with a closed trade, oldest first
 */
export function defaultWeek(today, weeks) {
  const week = summaryWeekFor(today);
  if (weeks.includes(week)) return week;
  const current = weekStartOf(today);
  return weeks.includes(current) ? current : nearestWeek(week, weeks) || week;
}

/**
 * The week the home page has a line about: the one the page opens on, when it
 * is this week or the last one. Null when nothing closed in either.
 * @param {string[]} weeks every week with a closed trade, oldest first
 */
export function recentWeek(today, weeks) {
  const past = weeks.filter((w) => w <= today);
  const week = defaultWeek(today, past);
  return past.includes(week) && week >= shiftDay(weekStartOf(today), -7) ? week : null;
}

/**
 * The planned sending that should go out now, or null. `since` is when this
 * schedule was saved: a time that had already passed by then is not due, so
 * switching the summary on does not send one by surprise.
 */
export function weeklyDue(weekly, now) {
  const planned = minutesOf(weekly?.time);
  if (weekly?.enabled !== true || planned == null || !isWeekday(weekly.day)) return null;
  const clock = israelClock(now);
  let back = (clock.weekday - weekly.day + 7) % 7;
  if (back === 0 && clock.minute < planned) back = 7;
  const minutesAgo = back * 1440 + clock.minute - planned;
  if (minutesAgo >= WEEKLY_SEND_MINUTES) return null;
  if (weekly.since > now - minutesAgo * 60000) return null;
  const day = shiftDay(clock.day, -back);
  return { day, week: summaryWeekFor(day) };
}

/** The next planned sending: its day, and the week it will be about. */
export function nextWeeklySend(weekly, now) {
  const planned = minutesOf(weekly?.time);
  if (planned == null || !isWeekday(weekly?.day)) return null;
  const clock = israelClock(now);
  let ahead = (weekly.day - clock.weekday + 7) % 7;
  if (ahead === 0 && clock.minute >= planned) ahead = 7;
  const day = shiftDay(clock.day, ahead);
  return { day, time: weekly.time, week: summaryWeekFor(day) };
}
