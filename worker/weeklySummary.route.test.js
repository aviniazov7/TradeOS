import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi,
} from 'vitest';
import worker from './index.js';
import { createMemoryQuotaNamespace } from './aiQuotaActor.js';
import { shardOf } from './cronShards.js';
import { encodeFields } from './firestoreValues.js';

// The real routes and the real cron, with keys made here and made-up trades.
// The "phone" at the end opens the message the way a browser does.

const PROJECT = 'tradeos-91a58';
const UID = 'WeeklyUser1234567890abcd';
const ORIGIN = 'https://tradeoslive.web.app';
const DEVICE = 'https://web.push.apple.com/device-1';
// Sunday 20/12/2026, 08:00 in Israel.
const SUNDAY = Date.UTC(2026, 11, 20, 6, 0, 0);
const plain = (s) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '');

const utf8 = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let signing;
let publicJwk;
let phone;
let env;
let kv;
let quota;
let outside;

beforeAll(async () => {
  signing = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'],
  );
  publicJwk = { ...await crypto.subtle.exportKey('jwk', signing.publicKey), kid: 'weekly-kid', alg: 'RS256' };
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  phone = { keys, auth, point, subscription: { endpoint: DEVICE, keys: { p256dh: b64url(point), auth: b64url(auth) } } };
  const vapid = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pem = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', signing.privateKey))));
  env = {
    VAPID_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', vapid.privateKey)),
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'robot@example.com', private_key: `-----BEGIN PRIVATE KEY-----${pem}-----END PRIVATE KEY-----` }),
  };
});

async function userToken(uid = UID) {
  const now = Math.floor(Date.now() / 1000);
  const part = (o) => b64url(utf8.encode(JSON.stringify(o)));
  const head = `${part({ alg: 'RS256', kid: 'weekly-kid' })}.${part({ sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600 })}`;
  return `${head}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signing.privateKey, utf8.encode(head)))}`;
}

// What the phone does with the encrypted body (RFC 8291).
async function openMessage(body) {
  const derive = async (salt, ikm, info, length) => crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), length * 8,
  );
  const [salt, server, sealed] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)];
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', server, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, phone.keys.privateKey, 256,
  );
  const ikm = await derive(phone.auth, shared, new Uint8Array([...utf8.encode('WebPush: info\0'), ...phone.point, ...server]), 32);
  const key = await crypto.subtle.importKey('raw', await derive(salt, ikm, utf8.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const iv = await derive(salt, ikm, utf8.encode('Content-Encoding: nonce\0'), 12);
  const text = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed));
  return JSON.parse(new TextDecoder().decode(text.slice(0, -1)));
}

const at = (day, time) => new Date(`${day}T${time}:00+02:00`);
const trade = (id, day, pnl, more = {}) => ({
  document: {
    name: `projects/${PROJECT}/databases/(default)/documents/users/${UID}/trades/${id}`,
    fields: encodeFields({
      status: 'closed', pair: 'XAUUSD', direction: 'long', strategy: 'Breakout', session: 'London', stopLoss: 1, entryPrice: 2, riskAmount: 100,
      result: pnl > 0 ? 'win' : 'loss', netPnl: pnl, entryDate: at(day, '12:00'), exitDate: at(day, '12:40'), ...more,
    }),
  },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: SUNDAY });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  quota = createMemoryQuotaNamespace();
  const store = new Map([[`push:${UID}:1`, { value: JSON.stringify(phone.subscription) }]]);
  kv = {
    store,
    reads: [],
    get: async (key, type) => {
      kv.reads.push(key);
      const value = store.get(key)?.value ?? null;
      return type === 'json' && value != null ? JSON.parse(value) : value;
    },
    put: async (key, value, options) => { store.set(key, { value, metadata: options?.metadata }); },
    delete: async (key) => { store.delete(key); },
    list: async ({ prefix }) => ({
      keys: [...store].filter(([name]) => name.startsWith(prefix)).map(([name, { metadata }]) => ({ name, metadata })), list_complete: true,
    }),
  };
  outside = {
    trades: [trade('a', '2026-12-14', 120), trade('b', '2026-12-15', -40, { mistakes: ['moved_sl'] })], tradesStatus: 200, pushStatus: 201, queries: [], messages: [], asked: [],
  };
  vi.stubGlobal('fetch', async (url, init) => {
    const to = String(url);
    if (to.includes('securetoken@system.gserviceaccount.com')) return Response.json({ keys: [publicJwk] });
    if (to.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'admin', expires_in: 3600 });
    if (to.endsWith(`/documents/users/${UID}:runQuery`)) {
      outside.queries.push(JSON.parse(init.body));
      return Response.json(outside.trades, { status: outside.tradesStatus });
    }
    if (init?.headers?.['Content-Encoding'] === 'aes128gcm') outside.asked.push(to);
    if (to === DEVICE) {
      outside.messages.push(await openMessage(init.body));
      return new Response(null, { status: outside.pushStatus });
    }
    return new Response('not found', { status: 404 });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const call = async (path, { method = 'POST', body, token } = {}) => {
  const res = await worker.fetch(new Request(`https://x${path}`, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token || await userToken()}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), { ...env, ALERTS_KV: kv, AI_QUOTA: quota });
  return { status: res.status, cors: res.headers.get('Access-Control-Allow-Origin'), json: await res.json() };
};

// The daily summary goes out from the same cron, at the hour the user picked.
describe('the daily summary', () => {
  // 06:00 in Israel. The Worker remembers the settings for a minute, and the weekly tests below start at 08:00.
  const tick = async () => {
    vi.setSystemTime(SUNDAY - 2 * 3600000);
    const settings = { summary: { enabled: true, time: '06:00' } };
    kv.store.set(`usettings:${UID}`, { value: JSON.stringify(settings), metadata: settings });
    await worker.scheduled({ scheduledTime: Date.now() }, { ...env, ALERTS_KV: kv });
    return outside.messages.find((m) => m.title.startsWith('📊 סיכום יומי'));
  };

  it('counts the trades that closed today, and a yen trade in dollars', async () => {
    outside.trades = [
      trade('a', '2026-12-20', 100),
      trade('b', '2026-12-20', -30, { pnl: -28, netPnl: '-30', status: undefined, exitPrice: 1 }),
      trade('c', '2026-12-20', 20000, {
        pair: 'USDJPY', assetClass: 'futures_cme', entryPrice: 150, exitPrice: 152, stopLoss: 149, pnl: 20000,
        contract: { symbol: 'USDJPY', pointValue: 100000, contracts: 0.1, tickSize: 0.001, currency: 'JPY' },
      }),
      trade('d', '2026-12-20', 500, { status: 'open' }),
      { readTime: 'now' },
    ];
    const message = await tick();
    expect(plain(message.body)).toBe('3 עסקאות · P&L: +$201.58 · אחוז הצלחה: 67% · 🏆 USDJPY +$131.58');
  });

  it('says one trade in words', async () => {
    outside.trades = [trade('a', '2026-12-20', 100), { readTime: 'now' }];
    expect(plain((await tick()).body)).toBe('עסקה אחת · P&L: +$100.00 · אחוז הצלחה: 100% · 🏆 XAUUSD +$100.00');
  });

  it('says that nothing closed', async () => {
    outside.trades = [{ readTime: 'now' }];
    expect((await tick()).body).toContain('לא נסגרו עסקאות היום');
  });
});

// Each connected exchange has a summary of its own at 22:00, on the minute of its shard.
describe('the daily summary of an exchange', () => {
  const summaryOf = async (count) => {
    const name = `pushexch:${UID}:bybit`;
    vi.setSystemTime(Date.UTC(2026, 11, 20, 20, shardOf(name) + 1));
    kv.store.set(name, { value: JSON.stringify({ apiKey: 'made-up', apiSecret: 'made-up' }) });
    const firestore = fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      if (!String(url).startsWith('https://api.bybit.com/')) return firestore(url, init);
      const list = String(url).includes('/closed-pnl') ? Array.from({ length: count }, (_, i) => ({
        orderId: `o${i}`, symbol: 'BTCUSDT', side: 'Sell', qty: '0.1', avgEntryPrice: '60000', avgExitPrice: '61000', closedPnl: '100', leverage: '5', updatedTime: String(Date.now() - (i + 1) * 60000),
      })) : [];
      return Response.json({ retCode: 0, result: { list } });
    });
    await worker.scheduled({ scheduledTime: Date.now() }, { ...env, ALERTS_KV: kv });
    return outside.messages.find((m) => m.title.includes('סיכום יומי'));
  };

  it.each([[1, 'עסקה אחת'], [3, '3 עסקאות']])('counts %i as "%s"', async (count, words) => {
    const message = await summaryOf(count);
    expect(message.title).toBe(`📊 סיכום יומי Bybit: ${words}`);
    expect(plain(message.body)).toContain('אחוז הצלחה 100%');
  });
});

// The exchange announces a trade itself, at once. The site says nothing about it.
describe('a trade on a connected exchange', () => {
  const NAME = `pushexch:${UID}:bybit`;
  // 15:00 in Israel, and the minute of this exchange's shard.
  const AFTERNOON = Date.UTC(2026, 11, 20, 13, shardOf(NAME) + 1);

  it('sends nothing when it opens or closes', async () => {
    kv.store.set(NAME, { value: JSON.stringify({ apiKey: 'made-up', apiSecret: 'made-up' }) });
    const asked = [];
    const account = { open: [], closed: [] };
    const others = fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      if (!String(url).startsWith('https://api.bybit.com/')) return others(url, init);
      asked.push(String(url));
      return Response.json({ retCode: 0, result: { list: String(url).includes('/closed-pnl') ? account.closed : account.open } });
    });
    const tick = async (minutes) => {
      vi.setSystemTime(AFTERNOON + minutes * 60000);
      await worker.scheduled({ scheduledTime: Date.now() }, { ...env, ALERTS_KV: kv });
    };
    const closed = (id, pnl, minutes) => ({
      orderId: id, symbol: 'BTCUSDT', side: 'Sell', qty: '0.1', avgEntryPrice: '60000', closedPnl: pnl, leverage: '5', updatedTime: String(AFTERNOON + minutes * 60000),
    });
    account.closed = [closed('before', '10', -60)];
    await tick(0);
    account.open = [{ symbol: 'ETHUSDT', side: 'Buy', size: '1', avgPrice: '3000', leverage: '5' }];
    account.closed = [closed('win', '100', 5), closed('loss', '-40', 6), ...account.closed];
    await tick(10);
    expect(outside.messages).toEqual([]);
    // The exchange is asked once a day, for the summary.
    expect(asked).toEqual([]);
  });

  it('has no route that announces it', async () => {
    const res = await worker.fetch(new Request('https://x/notify', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: `Bearer ${await userToken()}` },
      body: JSON.stringify({ type: 'entry', pair: 'BTCUSDT', direction: 'long', entryPrice: 60000 }),
    }), { ...env, ALERTS_KV: kv, AI_QUOTA: quota });
    expect(await res.text()).toBe('TradeOS Worker');
    expect(outside.messages).toEqual([]);
  });

  it('is not promised by the test notification', async () => {
    await call('/push/test', { body: {} });
    expect(outside.messages).toHaveLength(1);
    expect(outside.messages[0].body).toBe('ההתראות עובדות! בפרופיל בוחרים מה לקבל.');
  });
});

describe('POST /push/weekly', () => {
  it('sends the asked week to the phone, ready to read', async () => {
    const { status, cors, json } = await call('/push/weekly', { body: { week: '2026-12-13' } });
    expect(status).toBe(200);
    expect(cors).toBe(ORIGIN);
    expect(json).toMatchObject({ ok: true, sent: 1, total: 1, hasVapid: true });
    const [message] = outside.messages;
    expect(message).toMatchObject({ title: '📊 סיכום שבועי: 13/12 עד 19/12', url: '/weekly?w=2026-12-13', tag: 'weekly-2026-12-13' });
    expect(plain(message.body).split('\n')).toEqual([
      'נטו +$80.00 ב-2 עסקאות, 50% הצלחה',
      'עבד: עסקה אחת ב-XAUUSD, +$120.00',
      'עלה כסף: הטעות "הזזת סטופ לוס", -$40.00 בעסקה אחת',
      'לשפר: לא להזיז את הסטופ',
    ]);
  });

  // KV can take a minute to list a device that was registered a moment ago.
  it('reaches the browser that asked when the list of devices does not have it yet, and only once', async () => {
    const { subscription } = phone;
    kv.store.delete(`push:${UID}:1`);
    expect((await call('/push/weekly', { body: { week: '2026-12-13' } })).json).toMatchObject({ sent: 0, total: 0 });
    expect(outside.messages).toEqual([]);
    expect((await call('/push/weekly', { body: { week: '2026-12-13', subscription } })).json).toMatchObject({ sent: 1, total: 1 });
    expect(outside.messages).toHaveLength(1);
    // Now it is listed, under the name its registration gave it.
    await call('/push/subscribe', { body: { subscription } });
    expect((await call('/push/weekly', { body: { week: '2026-12-13', subscription } })).json).toMatchObject({ sent: 1, total: 1 });
    expect(outside.messages).toHaveLength(2);
  });

  it('does the same for the test message of the profile', async () => {
    const { subscription } = phone;
    kv.store.delete(`push:${UID}:1`);
    expect((await call('/push/test', {})).json).toMatchObject({ sent: 0, total: 0 });
    expect((await call('/push/test', { body: { subscription } })).json).toMatchObject({ sent: 1, total: 1 });
    expect(outside.messages.map((m) => m.tag)).toEqual(['test']);
  });

  it('takes nothing but a subscription for a device', async () => {
    for (const subscription of ['x', 7, [], {}, { endpoint: 5 }, null]) {
      expect((await call('/push/test', { body: { subscription } })).json, JSON.stringify(subscription)).toMatchObject({ sent: 1, total: 1 });
    }
  });

  it('sends only to the push services of browsers', async () => {
    const other = { ...phone.subscription, endpoint: 'https://example.com/device-1' };
    expect((await call('/push/subscribe', { body: { subscription: other } })).status).toBe(400);
    expect([...kv.store.keys()]).toEqual([`push:${UID}:1`]);
    // Asked for by the browser, or kept from before.
    for (const path of ['/push/test', '/push/weekly']) {
      expect((await call(path, { body: { subscription: other } })).json).toMatchObject({ sent: 1, total: 1 });
    }
    kv.store.set(`push:${UID}:2`, { value: JSON.stringify(other) });
    expect((await call('/push/test')).json).toMatchObject({ sent: 1, total: 2 });
    expect(outside.asked).toEqual(Array(3).fill(DEVICE));
  });

  // KV takes one write a second to a key, and has limits for a day. Past them it throws.
  it('answers the browser that asked also when the storage refuses', async () => {
    const { subscription } = phone;
    const refuse = async () => { throw new Error('KV DELETE failed: 429 Too Many Requests'); };
    kv.store.clear();
    await call('/push/subscribe', { body: { subscription } });
    outside.pushStatus = 410;
    kv.delete = refuse;
    expect(await call('/push/test', { body: { subscription } })).toMatchObject({ status: 200, json: { sent: 0, total: 1, results: [{ status: 410, own: true }] } });

    outside.pushStatus = 201;
    for (const part of ['list', 'get']) {
      const works = kv[part];
      if (part === 'get') kv.store.set(`push:${UID}:2`, { value: '{}' });
      kv[part] = (key, type) => (part === 'list' || String(key).startsWith('push:') ? refuse() : works(key, type));
      expect(await call('/push/test', { body: { subscription } }), part).toMatchObject({ status: 200, json: { sent: 1, results: [{ status: 201, own: true }] } });
      // With no browser to answer, the error is not hidden.
      expect((await call('/push/test')).status, part).toBe(500);
      kv[part] = works;
    }
  });

  it('keeps of a subscription only what it needs for sending', async () => {
    const { subscription } = phone;
    expect((await call('/push/subscribe', { body: { subscription: { ...subscription, more: 'x'.repeat(5000) } } })).status).toBe(200);
    const kept = [...kv.store].filter(([name]) => name !== `push:${UID}:1`).map(([, { value }]) => JSON.parse(value));
    expect(kept).toEqual([{ ...subscription, expirationTime: null }]);
    expect((await call('/push/subscribe', { body: { subscription } })).json).toEqual({ ok: true, unchanged: true });
  });

  it('sends the week a summary is about today when none was asked, or the body is junk', async () => {
    for (const body of [undefined, {}, null, { week: '2099-01-04' }]) await call('/push/weekly', { body });
    expect(outside.messages.map((m) => m.url)).toEqual(Array(4).fill('/weekly?w=2026-12-13'));
  });

  it('is for the signed-in user only', async () => {
    expect(await call('/push/weekly', { token: null })).toMatchObject({ status: 401, json: { error: 'unauthorized' } });
    expect(await call('/push/weekly', { token: 'a.b.c' })).toMatchObject({ status: 401 });
    expect(outside.queries).toEqual([]);
  });

  it('says so when the trades could not be read, and sends nothing', async () => {
    outside.tradesStatus = 500;
    const { status, json } = await call('/push/weekly');
    expect(status).toBe(502);
    expect(json.error).toMatch(/לא הצלחנו לקרוא/);
    expect(outside.messages).toEqual([]);
  });

  it('has nothing to send when no trade closed in eight weeks', async () => {
    outside.trades = [{ readTime: 'now' }];
    expect((await call('/push/weekly')).json).toEqual({ ok: true, sent: 0, total: 0, results: [], empty: true, hasVapid: true });
    expect(outside.messages).toEqual([]);
  });

  it('the test message stops after ten in an hour', async () => {
    for (let i = 0; i < 10; i += 1) expect((await call('/push/test')).status).toBe(200);
    expect(await call('/push/test')).toMatchObject({ status: 429, json: { error: expect.stringContaining('נסה שוב מאוחר יותר') } });
    expect(outside.messages).toHaveLength(10);
  });

  it('stops after six in an hour', async () => {
    for (let i = 0; i < 6; i += 1) expect((await call('/push/weekly')).status).toBe(200);
    expect(await call('/push/weekly')).toMatchObject({ status: 429, json: { error: expect.stringContaining('נסה שוב מאוחר יותר') } });
    expect(outside.messages).toHaveLength(6);
  });
});

describe('/notify-settings and the weekly summary', () => {
  const saved = () => JSON.parse(kv.store.get(`usettings:${UID}`).value);

  it('is off, Sunday at 08:00, for whoever never chose', async () => {
    expect((await call('/notify-settings', { method: 'GET' })).json.settings.weekly).toEqual({ enabled: false, day: 0, time: '08:00' });
    kv.store.set(`usettings:${UID}`, { value: JSON.stringify({ journal: { enabled: true, time: '19:00' } }) });
    expect((await call('/notify-settings', { method: 'GET' })).json.settings).toMatchObject({
      journal: { enabled: true, time: '19:00' }, summary: { enabled: false }, weekly: { enabled: false, day: 0, time: '08:00' },
    });
  });

  it('is saved, and stays when an older page saves the rest', async () => {
    const { json } = await call('/notify-settings', { body: { weekly: { enabled: true, day: 6, time: '21:00' } } });
    expect(json.settings.weekly).toEqual({ enabled: true, day: 6, time: '21:00', since: SUNDAY });
    await call('/notify-settings', { body: { journal: { enabled: true, time: '20:00' } } });
    expect(saved()).toMatchObject({ journal: { enabled: true, time: '20:00' }, weekly: { enabled: true, day: 6, time: '21:00', since: SUNDAY } });
    // The cron reads the copy in the metadata.
    expect(kv.store.get(`usettings:${UID}`).metadata).toEqual(saved());
  });
});

describe('the cron', () => {
  const run = async (minutesLater) => {
    vi.setSystemTime(SUNDAY + minutesLater * 60000);
    await worker.scheduled({ scheduledTime: Date.now() }, { ...env, ALERTS_KV: kv });
  };
  const myMinute = shardOf(UID) + 1;
  const weekly = { enabled: true, day: 0, time: '08:00' };
  const settle = (settings) => kv.store.set(`usettings:${UID}`, { value: JSON.stringify(settings), metadata: settings });

  it('sends once, on the user\'s own minute after the time they chose', async () => {
    settle({ weekly });
    await run(0);
    expect(JSON.parse(kv.store.get('weekly:due').value)).toEqual([UID]);
    expect(outside.messages).toEqual([]);
    for (let minute = 1; minute <= 9; minute += 1) {
      await run(minute);
      expect(outside.messages, `minute ${minute}`).toHaveLength(minute < myMinute ? 0 : 1);
    }
    expect(outside.messages[0].url).toBe('/weekly?w=2026-12-13');
    // The next round finds the mark, and the queue is not written again.
    kv.store.delete('weekly:due');
    await run(60);
    expect(kv.store.has('weekly:due')).toBe(false);
    await run(60 + myMinute);
    expect(outside.messages).toHaveLength(1);
  });

  it('does nothing for a user who did not ask, and reads no trades', async () => {
    settle({ weekly: { ...weekly, enabled: false }, journal: { enabled: true, time: '23:50' } });
    await run(180);
    await run(180 + myMinute);
    expect(kv.store.has('weekly:due')).toBe(false);
    expect(outside.queries).toEqual([]);
  });
});
