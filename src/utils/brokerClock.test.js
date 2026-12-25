import { describe, expect, it } from 'vitest';
import {
  brokerClock, brokerOffsetMinutes, isEuDaylightTime, isTimeZone, isUsDaylightTime, wallClockInZone, zoneOffsetSeconds,
} from './brokerClock';

const sec = (iso) => Date.parse(iso) / 1000;
/** A broker writes its wall clock as if it were UTC. */
const wall = (text) => sec(`${text}Z`);

describe('daylight time dates', () => {
  it('follows New York', () => {
    expect(isUsDaylightTime(sec('2026-03-08T06:59:59Z'))).toBe(false);
    expect(isUsDaylightTime(sec('2026-03-08T07:00:00Z'))).toBe(true);
    expect(isUsDaylightTime(sec('2026-11-01T05:59:59Z'))).toBe(true);
    expect(isUsDaylightTime(sec('2026-11-01T06:00:00Z'))).toBe(false);
  });

  it('follows Europe', () => {
    expect(isEuDaylightTime(sec('2026-03-29T00:59:59Z'))).toBe(false);
    expect(isEuDaylightTime(sec('2026-03-29T01:00:00Z'))).toBe(true);
    expect(isEuDaylightTime(sec('2026-10-25T00:59:59Z'))).toBe(true);
    expect(isEuDaylightTime(sec('2026-10-25T01:00:00Z'))).toBe(false);
  });

  it('agrees with the runtime on every day of ten years', () => {
    for (let t = sec('2020-01-01T12:00:00Z'); t < sec('2030-01-01T00:00:00Z'); t += 86400) {
      expect(isUsDaylightTime(t)).toBe(zoneOffsetSeconds('America/New_York', t) === -4 * 3600);
      expect(isEuDaylightTime(t)).toBe(zoneOffsetSeconds('Europe/Berlin', t) === 2 * 3600);
    }
  });
});

describe('broker offset', () => {
  const nowSeconds = sec('2026-12-23T10:00:07Z');

  it('reads the difference between the broker and our own clock', () => {
    expect(brokerOffsetMinutes({ brokerTime: nowSeconds + 2 * 3600 - 4, computerUtc: nowSeconds, nowSeconds })).toBe(120);
    expect(brokerOffsetMinutes({ brokerTime: nowSeconds - 3, computerUtc: 0, nowSeconds })).toBe(0);
    expect(brokerOffsetMinutes({ brokerTime: nowSeconds + 5.5 * 3600, computerUtc: 0, nowSeconds })).toBe(330);
  });

  it('uses the computer clock when the computer is minutes off', () => {
    const wrong = nowSeconds + 8 * 60;
    expect(brokerOffsetMinutes({ brokerTime: wrong + 3 * 3600, computerUtc: wrong, nowSeconds })).toBe(180);
  });

  it('gives nothing for a clock that stopped or is missing', () => {
    expect(brokerOffsetMinutes({ brokerTime: nowSeconds - 30 * 3600, computerUtc: nowSeconds, nowSeconds })).toBeNull();
    expect(brokerOffsetMinutes({ brokerTime: 0, computerUtc: nowSeconds, nowSeconds })).toBeNull();
    expect(brokerOffsetMinutes({ brokerTime: NaN, computerUtc: nowSeconds, nowSeconds })).toBeNull();
  });
});

describe('broker clock', () => {
  const winter = sec('2026-12-23T10:00:00Z');
  const summer = sec('2026-07-01T10:00:00Z');

  it('reads a New York close broker in both halves of the year, whenever the offset was seen', () => {
    for (const clock of [brokerClock(120, winter), brokerClock(180, summer), brokerClock(null, winter)]) {
      expect(clock.zone).toBe('us');
      expect(clock.toUtc(wall('2026-12-22T15:30:00'))).toBe(sec('2026-12-22T13:30:00Z'));
      expect(clock.toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T12:30:00Z'));
      // The two weeks in which only the United States moved its clock.
      expect(clock.toUtc(wall('2026-03-16T15:30:00'))).toBe(sec('2026-03-16T12:30:00Z'));
    }
  });

  it('tells a European clock from an American one in the weeks they differ', () => {
    const march = sec('2026-03-16T10:00:00Z');
    const clock = brokerClock(120, march);
    expect(clock.zone).toBe('eu');
    expect(clock.toUtc(wall('2026-03-16T15:30:00'))).toBe(sec('2026-03-16T13:30:00Z'));
    expect(clock.toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T12:30:00Z'));
  });

  it('reads central European and London clocks', () => {
    const berlin = brokerClock(120, summer);
    expect(berlin.toUtc(wall('2026-12-22T15:30:00'))).toBe(sec('2026-12-22T14:30:00Z'));
    expect(berlin.toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T13:30:00Z'));
    const london = brokerClock(60, summer);
    expect(london.toUtc(wall('2026-12-22T15:30:00'))).toBe(sec('2026-12-22T15:30:00Z'));
    expect(london.toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T14:30:00Z'));
  });

  it('keeps any other offset all year', () => {
    const clock = brokerClock(0, winter);
    expect(clock.zone).toBe('fixed');
    expect(clock.toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T15:30:00Z'));
    expect(brokerClock(180, winter).toUtc(wall('2026-07-22T15:30:00'))).toBe(sec('2026-07-22T12:30:00Z'));
  });

  it('goes there and back', () => {
    for (const [offset, now] of [[120, winter], [180, summer], [120, summer], [60, summer], [0, winter], [420, winter]]) {
      const clock = brokerClock(offset, now);
      for (let t = sec('2026-01-01T00:20:00Z'); t < sec('2027-01-01T00:00:00Z'); t += 7 * 3600) {
        const back = clock.toUtc(clock.fromUtc(t));
        // One hour a year is written twice on the clock that moves back.
        expect(Math.abs(back - t) === 0 || Math.abs(back - t) === 3600).toBe(true);
      }
      expect(clock.fromUtc(now)).toBe(now + offset * 60);
    }
  });
});

describe('named time zones', () => {
  it('turns a wall clock reading into the moment it was in that zone', () => {
    for (const zone of ['Asia/Jerusalem', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata', 'UTC']) {
      for (const moment of ['2026-01-15T09:30:00Z', '2026-07-15T21:10:05Z', '2026-03-27T12:00:00Z']) {
        const utc = sec(moment);
        expect(wallClockInZone(utc + zoneOffsetSeconds(zone, utc), zone)).toBe(utc);
      }
    }
  });

  it('knows a zone name from anything else', () => {
    expect(isTimeZone('Asia/Jerusalem')).toBe(true);
    expect(isTimeZone('Not/AZone')).toBe(false);
    expect(isTimeZone('')).toBe(false);
    expect(isTimeZone(null)).toBe(false);
    expect(isTimeZone('x'.repeat(80))).toBe(false);
  });
});
