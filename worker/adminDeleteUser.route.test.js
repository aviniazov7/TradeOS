import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { USER_SUBCOLLECTIONS } from './userData.js';

// POST /admin/delete-user says "deleted" only when Firestore confirmed it. The
// real handler runs here, with a locally signed Firebase token and service
// account, against a small stand-in for Firestore and Identity Toolkit.

const PROJECT = 'tradeos-91a58';
const ADMIN = 'adminUid0001';
const USER = 'plainUser0001';
const DOCS = '/documents/';
let pair;
let publicJwk;
let serviceAccount;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));

async function firebaseToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64url(encode({ alg: 'RS256', kid: 'test-kid' }))}.${b64url(encode({
    sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  }))}`;
  return `${head}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, encode(head)))}`;
}

beforeAll(async () => {
  pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'],
  );
  publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'test-kid', alg: 'RS256', use: 'sig' };
  const pem = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))));
  serviceAccount = JSON.stringify({ client_email: 'sa@example.com', private_key: `-----BEGIN PRIVATE KEY-----\n${pem}\n-----END PRIVATE KEY-----\n` });
});

// `docs` is the database, `accounts` the sign-in accounts. `fail(method, path)`
// may return a Response that takes the place of the answer.
let docs;
let accounts;
let fail;
let audit;
let realFetch;

function firestore(method, path, body) {
  if (path === ':batchWrite') {
    const { writes } = JSON.parse(body);
    for (const w of writes) docs.delete(w.delete.split(DOCS)[1]);
    return Response.json({ status: writes.map(() => ({})) });
  }
  if (path === ':runQuery') return Response.json([{}]);
  if (method === 'DELETE') { docs.delete(path); return Response.json({}); }
  if (path.split('/').length % 2) {
    const found = [...docs.keys()].filter((k) => k.startsWith(`${path}/`));
    return Response.json(found.length ? { documents: found.map((k) => ({ name: `projects/p/databases/(default)${DOCS}${k}` })) } : {});
  }
  return docs.has(path) ? Response.json({ fields: docs.get(path) }) : new Response('{}', { status: 404 });
}

beforeEach(() => {
  docs = new Map([
    [`users/${ADMIN}`, { role: { stringValue: 'admin' } }],
    [`users/${USER}`, { role: { stringValue: 'user' } }],
    [`users/${USER}/trades/t1`, {}],
    [`users/${USER}/trades/t2`, {}],
    [`users/${USER}/notes/n1`, {}],
    [`leaderboard/${USER}`, {}],
  ]);
  accounts = new Set([ADMIN, USER]);
  fail = () => null;
  audit = [];
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('securetoken@system.gserviceaccount.com')) return Response.json({ keys: [publicJwk] });
    if (u.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'admin-token', expires_in: 3600 });
    const method = init.method || 'GET';
    if (u.includes('accounts:delete')) {
      const { localId } = JSON.parse(init.body);
      const broken = fail(method, 'auth');
      if (broken) return broken;
      if (!accounts.delete(localId)) return Response.json({ error: { message: 'USER_NOT_FOUND' } }, { status: 400 });
      return Response.json({});
    }
    if (u.includes('firestore.googleapis.com')) {
      const path = u.split('/documents')[1].split('?')[0].replace(/^\//, '');
      return fail(method, path) || firestore(method, path, init.body);
    }
    return new Response('not found', { status: 404 });
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

async function remove(uid = USER) {
  const kv = {
    get: async () => null,
    put: async (key, value) => { if (key.startsWith('audit:')) audit.push(JSON.parse(value)); },
    delete: async () => {},
    list: async () => ({ keys: [], list_complete: true }),
  };
  const res = await worker.fetch(new Request('https://tradeos.test/admin/delete-user', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await firebaseToken(ADMIN)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid }),
  }), { ALERTS_KV: kv, FIREBASE_SERVICE_ACCOUNT: serviceAccount });
  return { status: res.status, body: await res.json() };
}
const left = () => [...docs.keys()].filter((k) => k.includes(USER));
const refused = () => new Response('{}', { status: 503 });

describe('POST /admin/delete-user', () => {
  it('deletes the data, the profile and the sign-in account, and writes it to the log', async () => {
    expect(await remove()).toEqual({ status: 200, body: { ok: true, docs: 3, authDeleted: true } });
    expect(left()).toEqual([]);
    expect(accounts.has(USER)).toBe(false);
    expect(audit).toMatchObject([{ kind: 'account_deleted', source: 'admin', actor: ADMIN, target: USER, docs: 3, authDeleted: true }]);
  });

  it('keeps no email or name of the deleted user in the log', async () => {
    docs.set(`users/${USER}`, { email: { stringValue: 'dana@example.com' }, displayName: { stringValue: 'Dana Levi' } });
    await remove();
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toMatch(/dana/i);
  });

  it('does not say deleted when Firestore refused to delete the profile', async () => {
    fail = (method, path) => (method === 'DELETE' && path === `users/${USER}` ? refused() : null);
    expect(await remove()).toEqual({ status: 502, body: { error: 'not_deleted' } });
    expect(accounts.has(USER)).toBe(true);
    expect(audit).toEqual([]);
  });

  it.each([
    ['a list of documents', (m, p) => m === 'GET' && p === `users/${USER}/trades`],
    ['a deletion of documents', (m, p) => p === ':batchWrite'],
    ['the leaderboard entry', (m, p) => m === 'DELETE' && p === `leaderboard/${USER}`],
  ])('keeps the profile in the list when %s failed, and a second try finishes', async (_name, broken) => {
    fail = (method, path) => (broken(method, path) ? refused() : null);
    expect((await remove()).status).toBe(502);
    expect(docs.has(`users/${USER}`)).toBe(true);

    fail = () => null;
    expect((await remove()).body).toMatchObject({ ok: true, authDeleted: true });
    expect(left()).toEqual([]);
  });

  it('sees a single write that failed inside an answer of 200', async () => {
    fail = (_m, path) => (path === ':batchWrite' ? Response.json({ status: [{}, { code: 14, message: 'unavailable' }] }) : null);
    expect((await remove()).body).toEqual({ error: 'not_deleted' });
    expect(docs.has(`users/${USER}`)).toBe(true);
  });

  it('says when the sign-in account stayed', async () => {
    fail = (_m, path) => (path === 'auth' ? Response.json({ error: { message: 'PERMISSION_DENIED' } }, { status: 403 }) : null);
    expect((await remove()).body).toEqual({ ok: true, docs: 3, authDeleted: false });
    expect(left()).toEqual([]);
  });

  it('counts a sign-in account that was already gone as deleted', async () => {
    accounts.delete(USER);
    expect((await remove()).body).toMatchObject({ ok: true, authDeleted: true });
  });

  it('never deletes an admin, also when the role could not be read', async () => {
    const other = 'otherAdmin0001';
    docs.set(`users/${other}`, { role: { stringValue: 'admin' } });
    expect((await remove(other)).status).toBe(400);
    fail = (method, path) => (method === 'GET' && path === `users/${other}` ? refused() : null);
    expect(await remove(other)).toEqual({ status: 502, body: { error: 'not_deleted' } });
    expect(docs.has(`users/${other}`)).toBe(true);
  });

  it('goes over every place the app writes to', async () => {
    for (const sub of USER_SUBCOLLECTIONS) docs.set(`users/${USER}/${sub}/x`, {});
    await remove();
    expect(left()).toEqual([]);
  });
});
