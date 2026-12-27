import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createMemoryQuotaNamespace } from './aiQuotaActor.js';
import { claimCoupon } from './couponThrottle.js';
import { FREE_LIMITS, PREMIUM_FEATURES } from '../src/utils/constants.js';

// Ways to get more than was paid for. Made-up users and codes, no live service.
const PROJECT = 'tradeos-91a58';
let privateKey;
let publicJwk;
let pem;
let patches;

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
async function tokenFor(uid) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(encode({ alg: 'RS256', kid: 'test-kid' }))}.${b64url(encode({
    sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  }))}`;
  return `${data}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(data)))}`;
}
function envWith(seed, hidden = () => false) {
  const store = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  const kv = {
    get: async (key, type) => { const v = hidden(key) ? null : store.get(key) ?? null; return v && type === 'json' ? JSON.parse(v) : v; },
    // KV can show an old value for a minute: a code that was used still looks unused.
    put: async (key, value) => { if (!key.startsWith('coupon:')) store.set(key, value); },
    delete: async (key) => { store.delete(key); },
    list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix) && !hidden(k)).map((name) => ({ name })), list_complete: true }),
  };
  return {
    ALERTS_KV: kv, AI_QUOTA: createMemoryQuotaNamespace(), CREDS_ENCRYPTION_KEY: b64(new Uint8Array(32)),
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'robot@example.com', private_key: `-----BEGIN PRIVATE KEY-----${pem}-----END PRIVATE KEY-----` }),
  };
}
let ip = 0;
async function post(env, uid, path, body) {
  ip += 1;
  const res = await worker.fetch(new Request(`https://tradeos.test${path}`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: `Bearer ${await tokenFor(uid)}`, 'Content-Type': 'application/json', 'CF-Connecting-IP': `198.51.100.${ip}` },
  }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

describe('Premium is only what was paid for', () => {
  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    privateKey = pair.privateKey;
    pem = b64(await crypto.subtle.exportKey('pkcs8', privateKey));
    publicJwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-kid', alg: 'RS256', use: 'sig' };
  });
  beforeEach(() => {
    patches = [];
    const store = new Map();
    vi.stubGlobal('caches', { default: { match: async (r) => store.get(r.url || r)?.clone(), put: async (r, res) => { store.set(r.url || r, res); }, delete: async () => true } });
    vi.stubGlobal('fetch', vi.fn(async (input, init) => {
      const url = String(input?.url || input);
      if (url.includes('service_accounts/v1/jwk')) return Response.json({ keys: [publicJwk] });
      if (url.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'admin', expires_in: 3600 });
      if (url.includes('/documents/users/')) {
        if (init?.method === 'PATCH') { patches.push(JSON.parse(init.body).fields); return Response.json({}); }
        return Response.json({ fields: {} });
      }
      return new Response('{}', { status: 404 });
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('a coupon gives its days once, also when KV does not show the marker yet', async () => {
    const env = envWith({ 'coupon:SPRING': { days: 30, used: 0, maxUses: null } }, (key) => key.startsWith('coupon-redeemed:'));
    const both = await Promise.all([1, 2].map(() => post(env, 'couponuser0001', '/coupons/redeem', { code: 'SPRING' })));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await post(env, 'couponuser0001', '/coupons/redeem', { code: 'SPRING' })).status).toBe(409);
    expect(patches).toHaveLength(1);
    expect(patches[0].plan).toEqual({ stringValue: 'premium' });
    // Somebody else with the same code gets it.
    expect((await post(env, 'couponuser0002', '/coupons/redeem', { code: 'SPRING' })).status).toBe(200);
  });

  it('a coupon for one user is not given to three who press together', async () => {
    const env = envWith({ 'coupon:ONLYONE': { days: 30, used: 0, maxUses: 1 } }, (key) => key.startsWith('coupon-redeemed:'));
    const all = await Promise.all(['a', 'b', 'c'].map((who) => post(env, `sharedcoupon${who}`, '/coupons/redeem', { code: 'ONLYONE' })));
    expect(all.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(patches).toHaveLength(1);
    expect(all.find(({ status }) => status !== 200).body.error).toMatch(/^[א-ת\s,.]+$/);
  });

  it('gives nothing when the counter is not available', async () => {
    expect(await claimCoupon({ code: 'X', uid: 'u' }, async () => null)).toMatchObject({ ok: false, status: 503 });
    expect(await claimCoupon({ code: 'X', uid: 'u', maxUses: 5, used: 4 }, async () => 1)).toEqual({ ok: true });
  });

  it('the server keeps the free plan at one exchange', async () => {
    const key = { apiKey: 'made-up-key', apiSecret: 'made-up-secret' };
    const seed = (uid, p) => ({ 'pushexch:INDEX': [`pushexch:${uid}:mexc`, 'pushexch:other:bybit'], [`planflag:${uid}`]: { p, exp: null } });
    const connect = (uid, p, exchange) => post(envWith(seed(uid, p)), uid, '/exchange/credentials/store', { exchange, ...key });
    expect(await connect('freeexch0001', 0, 'bybit')).toMatchObject({ status: 403, body: { code: 'free_limit' } });
    // A new key for the one that is connected, a first exchange, and Premium go on to the exchange itself.
    expect((await connect('freeexch0002', 0, 'mexc')).body.code).not.toBe('free_limit');
    expect((await connect('freeexch0003', 1, 'bybit')).body.code).not.toBe('free_limit');
    expect((await post(envWith({ 'pushexch:INDEX': [], 'planflag:freeexch0004': { p: 0, exp: null } }), 'freeexch0004', '/exchange/credentials/store', { exchange: 'bybit', ...key })).body.code).not.toBe('free_limit');
    expect(FREE_LIMITS.exchanges).toBe(1);
  });

  it('the table does not sell what everybody gets', () => {
    const titles = PREMIUM_FEATURES.map(({ title }) => title);
    expect(titles).not.toContain('התראות עסקאות');
    expect(titles).not.toContain('אנליטיקה מתקדמת');
    expect(PREMIUM_FEATURES.every(({ free, premium }) => free !== premium)).toBe(true);
  });
});
