import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';

// A made-up user and wallet. No live Firestore, KV or source.
const PROJECT = 'tradeos-91a58';
const ADDRESS = `0x${'a'.repeat(40)}`;
let privateKey;
let publicJwk;
let source;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (value) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
async function tokenFor(uid) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(encode({ alg: 'RS256', kid: 'test-kid' }))}.${b64url(encode({
    sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  }))}`;
  return `${data}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encode(data)))}`;
}

async function ask(address, { uid = 'walletuser0001', auth = true, key = 'test-key' } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: 'https://tradeoslive.web.app' };
  if (auth) headers.Authorization = `Bearer ${await tokenFor(uid)}`;
  const kv = { get: async () => null, put: async () => {}, delete: async () => {}, list: async () => ({ keys: [] }) };
  const res = await worker.fetch(new Request('https://tradeos.test/wallet', { method: 'POST', headers, body: JSON.stringify({ address }) }), { ALERTS_KV: kv, ALCHEMY_API_KEY: key }, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

describe('POST /wallet', () => {
  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    privateKey = pair.privateKey;
    publicJwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-kid', alg: 'RS256', use: 'sig' };
  });
  beforeEach(() => {
    const store = new Map();
    vi.stubGlobal('caches', { default: { match: async (req) => store.get(req.url || req)?.clone(), put: async (req, res) => { store.set(req.url || req, res); }, delete: async () => true } });
    source = vi.fn(async (url, { body }) => new Response(JSON.stringify({ data: { tokens: !body.includes('eth-mainnet') ? [] : [{ network: 'eth-mainnet', tokenAddress: null, tokenBalance: '0xde0b6b3a7640000', tokenMetadata: {}, tokenPrices: [{ currency: 'usd', value: '1500' }] }] } })));
    vi.stubGlobal('fetch', vi.fn(async (input, init) => {
      const url = String(input?.url || input);
      if (url.includes('service_accounts/v1/jwk')) return new Response(JSON.stringify({ keys: [publicJwk] }));
      if (url.startsWith('https://api.g.alchemy.com/')) return source(url, init);
      return new Response('{}', { status: 404 });
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('answers a signed-in user with what the wallet holds', async () => {
    const { status, body } = await ask(ADDRESS);
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, tokens: [{ symbol: 'ETH', amount: 1, chain: 'eth' }] });
  });

  it('does not ask the source without a sign-in or for something that is not an address', async () => {
    expect((await ask(ADDRESS, { auth: false })).status).toBe(401);
    expect(await ask('hello')).toMatchObject({ status: 400, body: { ok: false } });
    expect((await ask(undefined)).status).toBe(400);
    expect(source).not.toHaveBeenCalled();
  });

  it('answers in Hebrew when the source refuses, or when the key is missing', async () => {
    source.mockImplementation(async () => new Response('{"message":"Your free usage is paused. Upgrade"}', { status: 403 }));
    for (const options of [{}, { key: '' }]) {
      const { status, body } = await ask(ADDRESS, options);
      expect(status).toBe(502);
      expect(body.error).toMatch(/^[א-ת\s.]+$/);
    }
  });
});
