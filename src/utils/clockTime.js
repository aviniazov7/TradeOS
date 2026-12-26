// An hour of the day as minutes after midnight.

const two = (n) => String(n).padStart(2, '0');

/** 900 → '15:00' */
export const clockText = (minutes) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;

/** '15', '930', '15:00' → minutes after midnight, or null. */
export function readClock(text) {
  const m = String(text).trim().match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) return null;
  const [hours, minutes] = [Number(m[1]), Number(m[2] || 0)];
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}
