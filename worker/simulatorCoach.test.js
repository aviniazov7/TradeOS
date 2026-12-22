import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createMemoryQuotaNamespace } from './aiQuotaActor.js';

// The chart simulator's coach: Premium only, one question off the shared daily
// counter, and its own instructions. Through the real handler with a locally
// signed Firebase token.

const PROJECT = 'tradeos-91a58';
let privateKey;
let publicJwk;
let asked; // bodies sent to the model
let modelStatus;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encoded = (value) => b64url(new TextEncoder().encode(JSON.stringify(value)));

async function firebaseToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encoded({ alg: 'RS256', kid: 'test-kid' })}.${encoded({ sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600 })}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(signature)}`;
}

function account(uid, premium) {
  const store = new Map([[`planflag:${uid}`, JSON.stringify({ p: premium ? 1 : 0, exp: null })]]);
  const kv = {
    get: async (key, type) => (store.has(key) ? (type === 'json' ? JSON.parse(store.get(key)) : store.get(key)) : null),
    put: async (key, value) => { store.set(key, value); },
    delete: async (key) => { store.delete(key); },
    list: async () => ({ keys: [] }),
  };
  return { env: { ALERTS_KV: kv, GROQ_API_KEY: 'test-key', AI_QUOTA: createMemoryQuotaNamespace({ kv }) }, used: () => (store.has(`aiq:${uid}`) ? JSON.parse(store.get(`aiq:${uid}`)).u : 0) };
}

async function post(env, uid, stats, { path = '/ai-simulator', ...rest } = {}) {
  return worker.fetch(new Request(`https://tradeos.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://tradeoslive.web.app', ...(uid ? { Authorization: `Bearer ${await firebaseToken(uid)}` } : {}) },
    body: JSON.stringify({ stats, ...rest }),
  }), env);
}

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  privateKey = pair.privateKey;
  publicJwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-kid', alg: 'RS256', use: 'sig' };
});
beforeEach(() => {
  asked = [];
  modelStatus = 200;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url, init) => {
    if (String(url).includes('securetoken@system.gserviceaccount.com')) return Response.json({ keys: [publicJwk] });
    if (String(url).includes('api.groq.com')) {
      asked.push(JSON.parse(init.body));
      return Response.json({ choices: [{ message: { content: '**חוזקות**\n• נבדק' } }] }, { status: modelStatus });
    }
    return new Response('not found', { status: 404 });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const FACTS = { focus: 'setup', asset: 'XAUUSD (gold)', plan: { direction: 'long', stopInAtr: 0.6 } };

describe('POST /ai-simulator', () => {
  it('answers a Premium user from the simulator facts and counts one question', async () => {
    const { env, used } = account('paid', true);
    const res = await post(env, 'paid', FACTS);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, text: '**חוזקות**\n• נבדק' });
    expect(used()).toBe(1);

    const [{ messages: [system, user] }] = asked;
    expect(system.content).toContain('סימולטור');
    expect(system.content).toContain('אסור לנחש באיזו תקופה מדובר');
    expect(system.content).toContain('_truncated');
    expect(user.content).toContain('בדוק את העסקה שלי');
    expect(user.content).toContain('"stopInAtr":0.6');
  });

  it('gives each question its own instructions', async () => {
    const { env } = account('paid', true);
    for (const focus of ['market', 'setup', 'trade', 'run']) await post(env, 'paid', { ...FACTS, focus });
    const texts = asked.map((x) => x.messages[1].content.split('\n')[1]);
    expect(new Set(texts).size).toBe(4);
    expect(texts[3]).toContain('מתחת ל-20 עסקאות');
  });

  it('is closed to a free account before anything is charged or sent', async () => {
    const { env, used } = account('free', false);
    const res = await post(env, 'free', FACTS);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ premiumRequired: true, error: expect.stringContaining('Premium') });
    expect(asked).toHaveLength(0);
    expect(used()).toBe(0);
  });

  it('needs a signed-in user', async () => {
    const res = await post(account('x', true).env, null, FACTS);
    expect(res.status).toBe(401);
    expect(asked).toHaveLength(0);
  });

  it('gives the question back when the model fails', async () => {
    modelStatus = 400;
    const { env, used } = account('paid', true);
    expect((await post(env, 'paid', FACTS)).status).toBe(502);
    expect(asked.length).toBeGreaterThan(0);
    expect(used()).toBe(0);
  });

  it('cannot be reached around the lock through the journal coach', async () => {
    const { env } = account('free', false);
    const res = await post(env, 'free', FACTS, { path: '/ai-coach', mode: 'simulator' });
    expect(res.status).toBe(200);
    expect(asked[0].messages[0].content).not.toContain('שמתאמן בסימולטור');
  });
});
