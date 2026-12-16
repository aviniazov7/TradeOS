import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createMemoryQuotaNamespace } from './aiQuotaActor.js';
import {
  COUPON_LIMIT_ERROR,
  COUPON_LOOKUPS_PER_IP,
  COUPON_REDEEMS_PER_USER,
} from './couponThrottle.js';

// The real routes, with a locally signed Firebase token. Synthetic data only.
// The edge counter lives for the whole module, so each test uses its own IP.

const PROJECT = 'tradeos-91a58';
const ORIGIN = 'https://tradeoslive.web.app';
let privateKey;
let publicJwk;
let restoreFetch = () => {};

function b64url(bytes) {
  let bin = '';
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function firebaseToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'coupon-kid' })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({
    sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  })));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(sig)}`;
}

function countingKv() {
  const reads = [];
  return {
    reads,
    async get(key) { reads.push(key); return null; },
    async put() {},
    async delete() {},
    async list() { return { keys: [] }; },
  };
}

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  publicJwk.kid = 'coupon-kid';
  publicJwk.alg = 'RS256';
});

afterEach(() => {
  restoreFetch();
  restoreFetch = () => {};
});

function installGoogleKeys() {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes('securetoken@system.gserviceaccount.com')
    ? Response.json({ keys: [publicJwk] })
    : new Response('not found', { status: 404 }));
  restoreFetch = () => { globalThis.fetch = real; };
}

const info = (env, ip, code = 'GUESS1') => worker.fetch(new Request(`https://x/coupons/info/${code}`, {
  headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip },
}), env);

describe('GET /coupons/info rate limit', () => {
  it('answers lookups up to the limit, then 429 without reading KV', async () => {
    const kv = countingKv();
    const env = { ALERTS_KV: kv };
    for (let i = 0; i < COUPON_LOOKUPS_PER_IP; i++) {
      expect((await info(env, '192.0.2.10', `GUESS${i}`)).status).toBe(404);
    }
    const readsBefore = kv.reads.length;
    const blocked = await info(env, '192.0.2.10', 'GUESSX');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(await blocked.json()).toEqual({ ok: false, error: COUPON_LIMIT_ERROR });
    expect(kv.reads.length).toBe(readsBefore);

    expect((await info(env, '192.0.2.11')).status).toBe(404);
  });
});

describe('per-IP window across Worker instances', () => {
  it('keeps counting on a fresh instance through the shared Durable Object', async () => {
    // Each module load has its own in-memory edge counter, like a new isolate.
    const quota = createMemoryQuotaNamespace();
    const kv = countingKv();
    const env = { ALERTS_KV: kv, AI_QUOTA: quota };
    vi.resetModules();
    const first = (await import('./index.js')).default;
    for (let i = 0; i < COUPON_LOOKUPS_PER_IP; i++) {
      const res = await first.fetch(new Request(`https://x/coupons/info/SPREAD${i}`, { headers: { 'CF-Connecting-IP': '192.0.2.40' } }), env);
      expect(res.status).toBe(404);
    }
    vi.resetModules();
    const second = (await import('./index.js')).default;
    expect(second).not.toBe(first);
    const res = await second.fetch(new Request('https://x/coupons/info/SPREADX', { headers: { 'CF-Connecting-IP': '192.0.2.40' } }), env);
    expect(res.status).toBe(429);
  });
});

describe('GET /r/:code crawler preview', () => {
  it('shares the lookup window and stops reading KV once it is spent', async () => {
    const kv = countingKv();
    const env = { ALERTS_KV: kv };
    for (let i = 0; i < COUPON_LOOKUPS_PER_IP; i++) await info(env, '192.0.2.20', `GUESS${i}`);
    const readsBefore = kv.reads.length;
    const res = await worker.fetch(new Request('https://x/r/GUESSY', {
      headers: { 'User-Agent': 'WhatsApp/2.23', 'CF-Connecting-IP': '192.0.2.20' },
    }), env);
    expect(res.status).toBe(200);
    expect(kv.reads.length).toBe(readsBefore);
  });
});

describe('POST /coupons/redeem rate limit', () => {
  it('blocks a signed-in user after the per-user limit, before any KV read', async () => {
    installGoogleKeys();
    const kv = countingKv();
    const env = { ALERTS_KV: kv, FIREBASE_SERVICE_ACCOUNT: 'synthetic', AI_QUOTA: createMemoryQuotaNamespace() };
    const token = await firebaseToken('couponUserAAAAAAAAAAAAAA');
    const redeem = (code) => worker.fetch(new Request('https://x/coupons/redeem', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '198.51.100.30' },
      body: JSON.stringify({ code }),
    }), env);

    for (let i = 0; i < COUPON_REDEEMS_PER_USER; i++) {
      expect((await redeem(`TRY${i}`)).status).toBe(404);
    }
    const readsBefore = kv.reads.length;
    const blocked = await redeem('TRYX');
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ ok: false, error: COUPON_LIMIT_ERROR });
    expect(kv.reads.length).toBe(readsBefore);
  });
});
