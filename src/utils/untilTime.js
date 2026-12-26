// How long until something, and when it is, in the words of the site.

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

const israel = (options) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', ...options });
export const WEEKDAY = israel({ weekday: 'long' });
export const TIME = israel({ hour: '2-digit', minute: '2-digit' });
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit' });

/** "25 דק׳", or "2:05" from an hour up. */
function duration(ms) {
  const minutes = Math.ceil(ms / MIN_MS);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}:${String(minutes % 60).padStart(2, '0')}` : `${minutes} דק׳`;
}

/** How long until a moment, or its day and hour in Israel when it is more than a day away. */
export const until = (at, now) => (at - now < DAY_MS ? `בעוד ${duration(at - now)}` : `ב${WEEKDAY.format(at)}, ${TIME.format(at)}`);

/** When something is, in Israel: "בעוד 25 דק׳", "היום, 15:30", "מחר, 15:30", "יום רביעי, 21:00", "05/01, 17:00". */
export function whenIs(at, now) {
  if (at - now < HOUR_MS) return until(at, now);
  const date = DATE.format(at);
  const day = [['היום', now], ['מחר', now + DAY_MS]].find(([, ms]) => DATE.format(ms) === date)?.[0]
    || (at - now < 6 * DAY_MS ? WEEKDAY.format(at) : date);
  return `${day}, ${TIME.format(at)}`;
}
