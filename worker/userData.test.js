import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  USER_SUBCOLLECTIONS, userSingleKvKeys, isLifetimePlan, samePushSubscription,
  buildSettingsMap, settingsAnyOn, sanitizeNotifySettings } from './userData';

const here = dirname(fileURLToPath(import.meta.url));

describe('USER_SUBCOLLECTIONS', () => {
  it('matches the client list in src/services/firestoreService.js exactly', () => {
    const src = readFileSync(resolve(here, '../src/services/firestoreService.js'), 'utf8');
    const m = src.match(/export const USER_SUBCOLLECTIONS = \[([\s\S]*?)\];/);
    expect(m).toBeTruthy();
    const client = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect([...USER_SUBCOLLECTIONS].sort()).toEqual([...client].sort());
  });
  it('includes polymarket collections and not the retired Wyckoff engine', () => {
    expect(USER_SUBCOLLECTIONS).toEqual(expect.arrayContaining(['polymarketWatch', 'polymarketStrategies']));
    for (const retired of ['wyckoffSetups', 'signals', 'watchlist']) {
      expect(USER_SUBCOLLECTIONS).not.toContain(retired);
    }
  });
});

describe('userSingleKvKeys', () => {
  it('covers schedule, plan cache, AI quota and the IBKR token', () => {
    expect(userSingleKvKeys('U1')).toEqual(expect.arrayContaining(['usettings:U1', 'planflag:U1', 'aiq:U1', 'ibkrflex:U1']));
  });
});

describe('isLifetimePlan', () => {
  it('premium with no expiry is lifetime', () => {
    expect(isLifetimePlan('premium', null)).toBe(true);
    expect(isLifetimePlan('premium', '')).toBe(true);
  });
  it('time-limited / free plans are not', () => {
    expect(isLifetimePlan('premium', '2027-01-01T00:00:00Z')).toBe(false);
    expect(isLifetimePlan('free', null)).toBe(false);
    expect(isLifetimePlan(null, null)).toBe(false);
  });
});

describe('samePushSubscription', () => {
  const a = { endpoint: 'https://push/x', expirationTime: null, keys: { p256dh: 'P', auth: 'A' } };
  it('identical subscriptions match (stored JSON round-trip)', () => {
    expect(samePushSubscription(JSON.parse(JSON.stringify(a)), a)).toBe(true);
  });
  it('any changed key / endpoint does not', () => {
    expect(samePushSubscription({ ...a, keys: { p256dh: 'P', auth: 'B' } }, a)).toBe(false);
    expect(samePushSubscription({ ...a, endpoint: 'https://push/y' }, a)).toBe(false);
    expect(samePushSubscription(null, a)).toBe(false);
  });
  it('missing vs null expirationTime is the same', () => {
    const { expirationTime: _e, ...noExp } = a;
    expect(samePushSubscription(noExp, a)).toBe(true);
  });
});

describe('buildSettingsMap', () => {
  const on = { journal: { enabled: true, time: '21:00' }, summary: { enabled: false }, calendar: { enabled: false } };
  const off = { journal: { enabled: false }, summary: { enabled: false }, calendar: { enabled: false } };

  it('reads schedules from list metadata, skipping disabled ones and the legacy blob key', () => {
    const { map, needFetch } = buildSettingsMap([
      { name: 'usettings:ALL', metadata: null },
      { name: 'usettings:U1', metadata: on },
      { name: 'usettings:U2', metadata: off },
    ]);
    expect(map).toEqual({ U1: on });
    expect(needFetch).toEqual([]);
  });
  it('falls back to the legacy blob for keys without metadata, else asks for a fetch', () => {
    const { map, needFetch } = buildSettingsMap(
      [{ name: 'usettings:U3' }, { name: 'usettings:U4' }],
      { U3: on },
    );
    expect(map).toEqual({ U3: on });
    expect(needFetch).toEqual(['U4']);
  });
  it('metadata wins over a stale legacy entry', () => {
    const { map } = buildSettingsMap([{ name: 'usettings:U5', metadata: off }], { U5: on });
    expect(map).toEqual({});
  });
  it('settingsAnyOn', () => {
    expect(settingsAnyOn(on)).toBe(true);
    expect(settingsAnyOn(off)).toBe(false);
    expect(settingsAnyOn(null)).toBe(false);
  });
});

describe('sanitizeNotifySettings', () => {
  it('keeps every toggle the app offers, including the news-impact one', () => {
    const s = sanitizeNotifySettings({
      journal: { enabled: true, time: '20:30' }, summary: { enabled: false, time: '22:00' },
      calendar: { enabled: true }, newsImpact: { enabled: true }, weekly: { enabled: true, day: 6, time: '21:30' },
    }, null, 1000);
    expect(s).toEqual({
      journal: { enabled: true, time: '20:30' }, summary: { enabled: false, time: '22:00' },
      calendar: { enabled: true }, newsImpact: { enabled: true }, weekly: { enabled: true, day: 6, time: '21:30', since: 1000 },
    });
  });

  it('is strict: only literal true enables, bad times fall back', () => {
    const s = sanitizeNotifySettings({ journal: { enabled: 'yes', time: '25:99' }, calendar: { enabled: 1 }, newsImpact: {} });
    expect(s.journal).toEqual({ enabled: false, time: '21:00' });
    expect(s.calendar.enabled).toBe(false);
    expect(s.newsImpact.enabled).toBe(false);
  });

  it('copes with a missing or junk body', () => {
    expect(sanitizeNotifySettings(undefined).calendar.enabled).toBe(false);
    expect(sanitizeNotifySettings(null).summary.time).toBe('22:00');
    expect(sanitizeNotifySettings('x').newsImpact.enabled).toBe(false);
    expect(sanitizeNotifySettings(undefined).weekly).toEqual({ enabled: false, day: 0, time: '08:00' });
  });
});

describe('sanitizeNotifySettings: the weekly summary', () => {
  const saved = { weekly: { enabled: true, day: 4, time: '20:00', since: 500 } };
  const weekly = (body, stored = saved) => sanitizeNotifySettings(body, stored, 9000).weekly;

  it('keeps what is saved when an older page saves without it', () => {
    expect(weekly({ journal: { enabled: true } })).toEqual(saved.weekly);
    expect(weekly({ weekly: null })).toEqual(saved.weekly);
    expect(weekly({ weekly: 'on' })).toEqual(saved.weekly);
  });

  it('remembers when the day and time were chosen, and not every save', () => {
    expect(weekly({ weekly: { enabled: true, day: 4, time: '20:00' } }).since).toBe(500);
    expect(weekly({ weekly: { enabled: true, day: 5, time: '20:00' } }).since).toBe(9000);
    expect(weekly({ weekly: { enabled: true, day: 4, time: '20:30' } }).since).toBe(9000);
    expect(weekly({ weekly: { enabled: false, day: 4, time: '20:00' } })).toEqual({ enabled: false, day: 4, time: '20:00', since: 9000 });
    // The time comes from the server, never from the page.
    expect(weekly({ weekly: { enabled: true, day: 4, time: '20:00', since: 1 } }).since).toBe(500);
  });

  it('is strict about the day and the time', () => {
    for (const day of [7, -1, 1.5, '2', null]) expect(weekly({ weekly: { enabled: true, day, time: '20:00' } }).day, String(day)).toBe(0);
    expect(weekly({ weekly: { enabled: 1, day: 2, time: '8:00' } })).toEqual({ enabled: false, day: 2, time: '08:00', since: 9000 });
  });

  it('fits in the KV metadata with every other section', () => {
    const all = sanitizeNotifySettings({ weekly: { enabled: false, day: 3, time: '08:00' } }, null, Date.UTC(2026, 11, 23));
    expect(new TextEncoder().encode(JSON.stringify(all)).length).toBeLessThan(1024);
  });

  it('is enough to put a user on the cron\'s list', () => {
    expect(settingsAnyOn({ weekly: { enabled: true } })).toBe(true);
    expect(settingsAnyOn({ weekly: { enabled: false } })).toBe(false);
  });
});
