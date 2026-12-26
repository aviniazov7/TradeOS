import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { bindPendingOncePerDay } from './journalShare.js';

// KV has 1,000 lists a day for the whole account. Made-up users, no live KV.
const PROJECT = 'tradeos-91a58';
let privateKey;
let publicJwk;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
async function tokenFor(uid, email) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(encode({ alg: 'RS256', kid: 'test-kid' }))}.${b64url(encode({
    sub: uid, email, email_verified: true, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  }))}`;
  return `${data}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(data)))}`;
}
const memoryCache = () => {
  const store = new Map();
  return { store, match: async (req) => store.get(req.url)?.clone(), put: async (req, res) => { store.set(req.url, res); }, delete: async (req) => store.delete(req.url) };
};
const memoryKv = (seed = {}) => {
  const store = new Map(Object.entries(seed));
  return {
    store,
    get: vi.fn(async (key, type) => { const v = store.get(key) ?? null; return v && type === 'json' ? JSON.parse(v) : v; }),
    put: vi.fn(async (key, value) => { store.set(key, value); }),
    delete: vi.fn(async (key) => { store.delete(key); }),
    list: vi.fn(async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true })),
  };
};
const sharesLookedUp = (kv) => kv.list.mock.calls.filter(([{ prefix }]) => prefix.startsWith('jshare-mail:')).length;

describe('lists of KV', () => {
  let cache;
  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    privateKey = pair.privateKey;
    publicJwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-kid', alg: 'RS256', use: 'sig' };
  });
  beforeEach(() => {
    cache = memoryCache();
    vi.stubGlobal('caches', { default: cache });
    vi.stubGlobal('fetch', vi.fn(async (input) => (String(input?.url || input).includes('service_accounts/v1/jwk')
      ? new Response(JSON.stringify({ keys: [publicJwk] }))
      : new Response('{}', { status: 404 }))));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('are not spent on every request of a page that stays open', async () => {
    const kv = memoryKv();
    const ask = async (uid, email) => worker.fetch(new Request('https://tradeos.test/health', { headers: { Authorization: `Bearer ${await tokenFor(uid, email)}` } }), { ALERTS_KV: kv }, { waitUntil() {} });
    for (let i = 0; i < 5; i += 1) expect((await ask('listuser0001', 'one@example.test')).status).toBe(200);
    expect(sharesLookedUp(kv)).toBe(1);
    // Somebody else, and the same user with another address, are looked up too.
    await ask('listuser0002', 'two@example.test');
    await ask('listuser0001', 'new@example.test');
    expect(sharesLookedUp(kv)).toBe(3);
  });

  it('keep the lookup of shares for a day, without the address in the key', async () => {
    const kv = memoryKv();
    await bindPendingOncePerDay(kv, cache, { uid: 'u1', email: 'one@example.test', emailVerified: true, nowMs: Date.now() });
    const [[key, saved]] = [...cache.store];
    expect(key).not.toContain('example');
    expect(saved.headers.get('Cache-Control')).toBe('max-age=86400');
  });

  it('look again when KV failed, and work without the cache', async () => {
    const who = { uid: 'u1', email: 'one@example.test', emailVerified: true, nowMs: Date.now() };
    const kv = memoryKv();
    kv.list.mockRejectedValueOnce(new Error('KV list() limit exceeded for the day.'));
    await expect(bindPendingOncePerDay(kv, cache, who)).rejects.toThrow('limit');
    await bindPendingOncePerDay(kv, cache, who);
    expect(kv.list).toHaveBeenCalledTimes(2);
    const broken = { match: async () => { throw new Error('no cache'); }, put: async () => { throw new Error('no cache'); } };
    await bindPendingOncePerDay(kv, broken, who);
    expect(kv.list).toHaveBeenCalledTimes(3);
  });

  it('do not stop the other background jobs when the day has none left', async () => {
    const kv = memoryKv();
    kv.list.mockRejectedValue(new Error('KV list() limit exceeded for the day.'));
    const scheduledTime = Date.parse('2026-12-27T10:20:00Z');
    await expect(worker.scheduled({ scheduledTime }, { ALERTS_KV: kv, GROQ_API_KEY: 'test-key' })).resolves.toBeUndefined();
    const read = kv.get.mock.calls.map(([key]) => key);
    expect(read).toContain('news:digest:all:ts');
    expect(read.some((key) => key.startsWith('calendar') || key.startsWith('econ'))).toBe(true);
  });
});
