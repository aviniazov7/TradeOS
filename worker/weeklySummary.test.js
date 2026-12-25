import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEEKLY_TRADE_FIELDS, buildWeeklySummary } from '../src/utils/weeklySummary.js';
import { weeklyPushText } from '../src/utils/weeklySummaryText.js';
import { shardOf } from './cronShards.js';
import { encodeFields } from './firestoreValues.js';
import { safeNotificationPath } from './pushNavigate.js';
import {
  TRADES_LIMIT, queueWeeklySummaries, sendQueuedSummaries, weekToSend, weeklyMessage,
} from './weeklySummary.js';

// Made-up trades. Winter clock: Israel is UTC+2. 20/12/2026 is a Sunday.
const WEEK = '2026-12-13';
const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
const NOW = il('2026-12-20', '08:05').getTime();
const plain = (s) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '');

let seq = 0;
function trade(day, pnl, more = {}) {
  seq += 1;
  return {
    id: `t${seq}`, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London', strategy: 'Breakout', stopLoss: 90,
    entryPrice: 100, riskAmount: 100, result: pnl > 0 ? 'win' : 'loss', netPnl: pnl,
    entryDate: il(day), exitDate: il(day, '12:30'), ...more,
  };
}

// Answers a query the way the database would: by the date it asks about,
// inside its bounds, newest first, cut at the limit.
function database(trades) {
  const asked = [];
  const query = async ({ structuredQuery: q }) => {
    asked.push(q);
    const [from, to] = q.where.compositeFilter.filters.map((f) => Date.parse(f.fieldFilter.value.timestampValue));
    const field = q.orderBy[0].field.fieldPath;
    const rows = trades.filter((t) => t[field] && t[field] >= from && t[field] < to)
      .sort((a, b) => b[field] - a[field]).slice(0, q.limit)
      .map(({ id, ...fields }) => ({ document: { name: `projects/p/databases/(default)/documents/users/u/trades/${id}`, fields: encodeFields(fields) } }));
    return rows.length ? rows : [{ readTime: 'now' }];
  };
  return { asked, query };
}

describe('which week is sent', () => {
  it('is the week the user looks at, when it is a real one', () => {
    expect(weekToSend('2026-11-29', NOW)).toBe('2026-11-29');
    expect(weekToSend('2026-12-20', NOW)).toBe('2026-12-20');
  });

  it('is the week a summary is about today for anything else', () => {
    for (const bad of ['2026-12-27', '2026-12-14', 'x', '', null, undefined, 5, {}]) expect(weekToSend(bad, NOW), String(bad)).toBe(WEEK);
  });
});

describe('the message', () => {
  it('is word for word what the site shows for the same trades', async () => {
    const list = [
      trade('2026-12-13', 150), trade('2026-12-14', 260, { strategy: 'Pullback' }),
      trade('2026-12-16', -80, { mistakes: ['fomo_entry'], pair: 'SOLUSDT' }), trade('2026-12-17', -100, { pair: 'SOLUSDT', session: 'Asia' }),
    ];
    const { query } = database(list);
    const { push } = await weeklyMessage({ week: WEEK, now: NOW, query });
    expect(push).toEqual({
      ...weeklyPushText(buildWeeklySummary(list, { week: WEEK, today: '2026-12-20' })),
      url: '/weekly?w=2026-12-13',
      tag: 'weekly-2026-12-13',
    });
    expect(plain(push.body).split('\n')[0]).toBe('נטו +$230.00 ב-4 עסקאות, 50% הצלחה');
    // The link survives the check every push goes through.
    expect(safeNotificationPath(push.url)).toBe(push.url);
  });

  it('counts an old trade in yen in dollars, like the site', async () => {
    const yen = trade('2026-12-15', 20000, {
      pair: 'USDJPY', assetClass: 'futures_cme', entryPrice: 150, exitPrice: 152, stopLoss: 149, pnl: 20000,
      contract: { symbol: 'USDJPY', pointValue: 100000, contracts: 0.1, tickSize: 0.001, currency: 'JPY' },
    });
    const { query } = database([trade('2026-12-13', 50), yen]);
    const { push } = await weeklyMessage({ week: WEEK, now: NOW, query });
    expect(plain(push.body).split('\n')[0]).toBe('נטו +$181.58 ב-2 עסקאות, 100% הצלחה');
  });

  it('counts a trade once, and one with no closing date by its entry day', async () => {
    const { query } = database([
      trade('2026-12-14', 10), trade('2026-12-15', 20, { exitDate: null }),
      // Opened long before the window, closed inside the week.
      trade('2026-08-01', 40, { exitDate: il('2026-12-16') }),
      trade('2026-12-14', 500, { status: 'open', exitDate: null }),
    ]);
    const { push } = await weeklyMessage({ week: WEEK, now: NOW, query });
    expect(plain(push.body)).toMatch(/^נטו \+\$70\.00 ב-3 עסקאות/);
  });

  it('asks for eight weeks, the edges of Israel\'s days included, and only the fields it reads', async () => {
    const edge = [
      trade('2026-10-25', 1, { entryDate: il('2026-10-25', '00:30'), exitDate: il('2026-10-25', '00:30') }),
      trade('2026-12-19', 2, { entryDate: il('2026-12-19', '23:50'), exitDate: il('2026-12-19', '23:59') }),
      trade('2026-12-20', 4),
    ];
    const { asked, query } = database(edge);
    const { push } = await weeklyMessage({ week: WEEK, now: NOW, query });
    expect(plain(push.body)).toContain('+$2.00 בעסקה אחת');
    expect(asked).toHaveLength(2);
    expect(asked.map((q) => q.orderBy[0])).toEqual([
      { field: { fieldPath: 'exitDate' }, direction: 'DESCENDING' }, { field: { fieldPath: 'entryDate' }, direction: 'DESCENDING' },
    ]);
    for (const q of asked) {
      expect(q.limit).toBe(TRADES_LIMIT);
      expect(q.select.fields.map((f) => f.fieldPath)).toEqual(WEEKLY_TRADE_FIELDS);
      const [from, to] = q.where.compositeFilter.filters.map((f) => Date.parse(f.fieldFilter.value.timestampValue));
      expect(from).toBeLessThanOrEqual(il('2026-10-25', '00:00').getTime());
      expect(to).toBeGreaterThanOrEqual(il('2026-12-20', '00:00').getTime());
    }
  });

  it('is nothing for someone with no trades, and null when a read failed', async () => {
    expect(await weeklyMessage({ week: WEEK, now: NOW, query: database([]).query })).toEqual({ push: null });
    const ok = database([trade('2026-12-14', 10)]).query;
    let calls = 0;
    const half = async (body) => { calls += 1; return calls === 2 ? null : ok(body); };
    expect(await weeklyMessage({ week: WEEK, now: NOW, query: half })).toBeNull();
  });

  it('looks back over whole weeks only when there are too many trades to read', async () => {
    // 60 trades a day. The last 400 reach back to the 13th, in the middle of the day.
    const many = (from, days, perDay) => Array.from({ length: days * perDay }, (_, i) => {
      const at = new Date(il(from, '08:00').getTime() + Math.floor(i / perDay) * 86400000 + (i % perDay) * 60000);
      return trade('2026-12-14', 1, { entryDate: at, exitDate: at });
    });
    const week = await weeklyMessage({ week: WEEK, now: NOW, query: database(many('2026-12-06', 14, 30)).query });
    // 210 trades this week and 190 of the week before, which is cut and not used.
    expect(plain(week.push.body)).toMatch(/^נטו \+\$210\.00 ב-210 עסקאות/);
    const tooMany = await weeklyMessage({ week: WEEK, now: NOW, query: database(many('2026-12-13', 7, 60)).query });
    expect(tooMany.push).toMatchObject({ title: '📊 סיכום שבועי: 13/12 עד 19/12', body: 'נסגרו מאות עסקאות בשבוע הזה. הסיכום המלא מחכה באתר.', url: '/weekly?w=2026-12-13' });
  });
});

function fakeKv(entries = {}) {
  const store = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    get: async (key, type) => (store.has(key) ? (type === 'json' ? JSON.parse(store.get(key)) : store.get(key)) : null),
    delete: async (key) => { store.delete(key); },
  };
}
const putInto = (kv) => vi.fn(async (key, value) => { kv.store.set(key, value); return true; });
const sunday = { weekly: { enabled: true, day: 0, time: '08:00' } };

describe('the main tick', () => {
  const queue = async (settingsMap, entries) => {
    const kv = fakeKv(entries);
    const put = putInto(kv);
    await queueWeeklySummaries({ kv, put, settingsMap, now: NOW });
    return { put, waiting: await kv.get('weekly:due', 'json') };
  };

  it('puts in the queue whoever is due and has not been told', async () => {
    const { put, waiting } = await queue({
      due: sunday, told: sunday, later: { weekly: { enabled: true, day: 0, time: '20:00' } }, off: { weekly: { enabled: false, day: 0, time: '08:00' } }, old: { journal: { enabled: true } },
    }, { 'sent:weekly:told:2026-12-20': '1' });
    expect(waiting).toEqual(['due']);
    expect(put).toHaveBeenCalledWith('weekly:due', '["due"]', { expirationTtl: 900 });
  });

  it('writes nothing when nobody is waiting', async () => {
    expect((await queue({ told: sunday }, { 'sent:weekly:told:2026-12-20': '1' })).put).not.toHaveBeenCalled();
    expect((await queue({})).put).not.toHaveBeenCalled();
  });
});

describe('the minutes in between', () => {
  const MINUTE = 3;
  const mine = Array.from({ length: 200 }, (_, i) => `user${i}`).filter((uid) => shardOf(uid) === MINUTE - 1).slice(0, 5);
  let error;
  beforeEach(() => { error = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { error.mockRestore(); });

  async function tick({ users = mine.slice(0, 1), minute = MINUTE, round = 0, settings = sunday, entries = {}, push, query, put } = {}) {
    const kv = fakeKv({ 'weekly:due': users, ...Object.fromEntries(users.map((u) => [`usettings:${u}`, settings])), ...entries });
    const save = put || putInto(kv);
    const send = vi.fn(push || (async () => ({ sent: 1, total: 1, results: [{ status: 201 }] })));
    const read = query || database([trade('2026-12-14', 10)]).query;
    await sendQueuedSummaries({
      kv, put: save, minute, round, now: NOW, queryFor: (uid) => (body) => read(body, uid), push: send, wait: async () => {},
    });
    return { kv, put: save, sent: send.mock.calls.map(([uid]) => uid), send, marked: [...kv.store.keys()].filter((k) => k.startsWith('sent:')) };
  }

  it('sends to its own share of the users, two at a time, and marks them', async () => {
    const others = ['userA', 'userB', 'userC'].filter((uid) => shardOf(uid) !== MINUTE - 1);
    const { sent, marked, send } = await tick({ users: [...others, ...mine] });
    expect(sent).toEqual(mine.slice(0, 2));
    expect(marked).toEqual(mine.slice(0, 2).map((uid) => `sent:weekly:${uid}:2026-12-20`));
    expect(send.mock.calls[0][1]).toMatchObject({ url: '/weekly?w=2026-12-13' });
  });

  it('starts from someone else in the next round, so nobody is stuck behind a failure', async () => {
    const seen = new Set();
    for (let round = 0; round < 5; round += 1) for (const uid of (await tick({ users: mine, round })).sent) seen.add(uid);
    expect([...seen].sort()).toEqual([...mine].sort());
  });

  it('every user belongs to exactly one of the nine minutes', async () => {
    const users = Array.from({ length: 12 }, (_, i) => `person${i}`);
    const got = [];
    for (let minute = 1; minute <= 9; minute += 1) for (let round = 0; round < 6; round += 1) got.push(...(await tick({ users, minute, round })).sent);
    expect([...new Set(got)].sort()).toEqual([...users].sort());
  });

  it('marks before it sends, and does not send when the mark cannot be saved', async () => {
    const order = [];
    await tick({ put: async (key) => { order.push(key); return true; }, push: async () => { order.push('push'); return { sent: 1, results: [] }; } });
    expect(order).toEqual([`sent:weekly:${mine[0]}:2026-12-20`, 'push']);
    expect((await tick({ put: async () => false })).sent).toEqual([]);
  });

  it('tries again later when the push service was down, and not when the device is gone', async () => {
    for (const status of [0, 429, 500, 503]) {
      expect((await tick({ push: async () => ({ sent: 0, results: [{ status }] }) })).marked, String(status)).toEqual([]);
    }
    expect((await tick({ push: async () => ({ sent: 0, results: [{ status: 410 }] }) })).marked).toHaveLength(1);
    expect((await tick({ push: async () => ({ sent: 0, results: [] }) })).marked).toHaveLength(1);
    // One device got it. Sending again would show it there twice.
    expect((await tick({ push: async () => ({ sent: 1, results: [{ status: 201 }, { status: 500 }] }) })).marked).toHaveLength(1);
  });

  it('does not mark someone whose trades could not be read', async () => {
    const { sent, marked } = await tick({ query: async () => null });
    expect(sent).toEqual([]);
    expect(marked).toEqual([]);
  });

  it('marks someone with nothing to tell, without sending', async () => {
    const { sent, marked } = await tick({ query: database([]).query });
    expect(sent).toEqual([]);
    expect(marked).toHaveLength(1);
  });

  it('checks again that it is wanted and has not gone out', async () => {
    expect((await tick({ settings: { weekly: { enabled: false, day: 0, time: '08:00' } } })).sent).toEqual([]);
    expect((await tick({ entries: { [`sent:weekly:${mine[0]}:2026-12-20`]: '1' } })).sent).toEqual([]);
    expect((await tick({ users: [], entries: { 'weekly:due': null } })).sent).toEqual([]);
  });

  it('goes on to the next user when one of them fails', async () => {
    const [bad, good] = mine;
    const { sent } = await tick({ users: [bad, good], query: async (body, uid) => { if (uid === bad) throw new Error('boom'); return database([trade('2026-12-14', 10)]).query(body); } });
    expect(sent).toEqual([good]);
    expect(error).toHaveBeenCalledWith('weekly summary', 'boom');
  });
});
