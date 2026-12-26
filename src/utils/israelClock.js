// Israel's clock for many dates at once, and day keys ('YYYY-MM-DD') that move
// by whole days. Pure: the site and the Worker both use it.

const HOUR_MS = 3600000;
export const DAY_MS = 24 * HOUR_MS;

const israelFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jerusalem',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
});
const offsets = new Map();

// How far Israel's clock is ahead of UTC at a whole hour. Asking the formatter
// is the slow part of this file, so every answer is kept.
function offsetAtHour(hour) {
  let offset = offsets.get(hour);
  if (offset === undefined) {
    const part = {};
    for (const { type, value } of israelFormat.formatToParts(hour)) part[type] = Number(value);
    offset = Date.UTC(part.year, part.month - 1, part.day, part.hour % 24) - hour;
    offsets.set(hour, offset);
  }
  return offset;
}

// Two questions cover a whole day, except on the two days a year the clock moves.
function israelOffset(ms) {
  const day = Math.floor(ms / DAY_MS) * DAY_MS;
  const morning = offsetAtHour(day);
  return morning === offsetAtHour(day + 23 * HOUR_MS) ? morning : offsetAtHour(Math.floor(ms / HOUR_MS) * HOUR_MS);
}

/** What the clock on the wall in Israel shows: the day, the weekday (0 is Sunday) and the minute of the day. */
export function israelClock(ms) {
  const local = ms + israelOffset(ms);
  const date = new Date(local);
  return {
    day: date.toISOString().slice(0, 10),
    weekday: date.getUTCDay(),
    minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    midnight: local % DAY_MS === 0,
  };
}

const dayMs = (dayKey) => Date.parse(`${dayKey}T00:00:00Z`);

/** True for a real calendar day written as 'YYYY-MM-DD'. */
export function isDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = dayMs(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function shiftDay(dayKey, days) {
  return new Date(dayMs(dayKey) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0 is Sunday. */
export function weekdayOf(dayKey) {
  return new Date(dayMs(dayKey)).getUTCDay();
}

/** The Sunday that opens the week of this day. */
export function weekStartOf(dayKey) {
  return shiftDay(dayKey, -weekdayOf(dayKey));
}

/** Whole weeks from one Sunday to another. */
export function weeksBetween(from, to) {
  return Math.round((dayMs(to) - dayMs(from)) / (7 * DAY_MS));
}
