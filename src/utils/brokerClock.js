// MetaTrader stamps every deal with the broker's wall clock, written as if it
// were UTC. Most brokers run on New York close time: UTC+2, and UTC+3 while
// the United States is on daylight time. This turns such a stamp into a real
// moment, for the trade that closed a second ago and for one from last winter.

const HOUR = 3600;
const DAY = 24 * HOUR;

/** Seconds of 00:00 UTC on a Sunday of the month: the nth, or the last (-1). */
function sunday(year, month, nth) {
  if (nth > 0) {
    const first = Date.UTC(year, month, 1) / 1000;
    const weekday = new Date(first * 1000).getUTCDay();
    return first + (((7 - weekday) % 7) + (nth - 1) * 7) * DAY;
  }
  const last = Date.UTC(year, month + 1, 0) / 1000;
  return last - new Date(last * 1000).getUTCDay() * DAY;
}

/** United States: second Sunday of March to the first Sunday of November, 02:00 in New York. */
export function isUsDaylightTime(utcSeconds) {
  const year = new Date(utcSeconds * 1000).getUTCFullYear();
  return utcSeconds >= sunday(year, 2, 2) + 7 * HOUR && utcSeconds < sunday(year, 10, 1) + 6 * HOUR;
}

/** Europe: last Sunday of March to the last Sunday of October, 01:00 UTC. */
export function isEuDaylightTime(utcSeconds) {
  const year = new Date(utcSeconds * 1000).getUTCFullYear();
  return utcSeconds >= sunday(year, 2, -1) + HOUR && utcSeconds < sunday(year, 9, -1) + HOUR;
}

// No broker's clock is further west than New York's winter time. A larger gap
// is a clock that stopped, such as the last quote before a weekend.
const plausible = (minutes) => minutes >= -5 * 60 && minutes <= 14 * 60;

/**
 * How far the broker's clock is from UTC, in minutes. The broker's time is
 * read next to our own clock first, and next to the computer's UTC clock when
 * the two are not a round number of quarter hours apart (the last quote before
 * a weekend, a computer that is minutes off). Null when neither makes sense.
 */
export function brokerOffsetMinutes({ brokerTime, computerUtc, nowSeconds }) {
  const broker = Number(brokerTime);
  if (!(broker > 0)) return null;
  for (const utc of [nowSeconds, computerUtc]) {
    if (!(Number(utc) > 0)) continue;
    const minutes = (broker - utc) / 60;
    const rounded = Math.round(minutes / 15) * 15;
    if (Math.abs(minutes - rounded) <= 5 && plausible(rounded)) return rounded || 0;
  }
  return null;
}

/**
 * The rule behind an offset seen today.
 *
 * UTC+2 in winter and UTC+3 in summer change with New York at most brokers.
 * The weeks in March and around November when only the US is on daylight time
 * tell a European clock apart. UTC+1 / UTC+2 is a central European clock. Any
 * other offset is taken as fixed. With no offset at all, New York close time
 * is the best guess.
 */
export function brokerClock(offsetMinutes, nowSeconds) {
  const us = isUsDaylightTime(nowSeconds);
  const eu = isEuDaylightTime(nowSeconds);
  let zone = 'fixed';
  let winter = offsetMinutes;
  if (offsetMinutes == null) {
    zone = 'us';
    winter = 120;
  } else if (offsetMinutes === 180 && us) {
    zone = 'us';
    winter = 120;
  } else if (offsetMinutes === 120) {
    zone = us ? 'eu' : 'us';
    winter = us && eu ? 60 : 120;
  } else if (offsetMinutes === 60) {
    zone = 'eu';
    winter = eu ? 0 : 60;
  }
  const daylight = zone === 'us' ? isUsDaylightTime : zone === 'eu' ? isEuDaylightTime : () => false;
  return {
    zone,
    winter,
    /** Broker clock seconds → UTC seconds. */
    toUtc(brokerSeconds) {
      const summer = brokerSeconds - (winter + 60) * 60;
      return daylight(summer) ? summer : brokerSeconds - winter * 60;
    },
    /** UTC seconds → broker clock seconds. */
    fromUtc(utcSeconds) {
      return utcSeconds + (winter + (daylight(utcSeconds) ? 60 : 0)) * 60;
    },
  };
}

// Making a formatter is slow next to using it, and a batch of trades needs the
// same one many times.
const formatters = new Map();
function formatterFor(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  return formatters.get(timeZone);
}

/** Offset of a named time zone at a moment, in seconds east of UTC. */
export function zoneOffsetSeconds(timeZone, utcSeconds) {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcSeconds * 1000));
  const read = (type) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second')) / 1000;
  return wall - utcSeconds;
}

/** A wall clock reading (seconds as if UTC) taken as local time in a zone → UTC seconds. */
export function wallClockInZone(wallSeconds, timeZone) {
  const guess = wallSeconds - zoneOffsetSeconds(timeZone, wallSeconds);
  return wallSeconds - zoneOffsetSeconds(timeZone, guess);
}

/** True when the runtime knows the zone name. */
export function isTimeZone(name) {
  if (typeof name !== 'string' || !name || name.length > 60) return false;
  try {
    return !!formatterFor(name);
  } catch {
    return false;
  }
}
