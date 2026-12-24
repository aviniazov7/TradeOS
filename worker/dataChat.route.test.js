import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createMemoryQuotaNamespace } from './aiQuotaActor.js';
import { DATA_CHAT_MAX_BODY, explainData, problemKind, readDataChat } from './dataChat.js';
import { NOW, sampleTrades } from '../src/utils/dataChat/dataChatFixtures.js';
import { answerFromData } from '../src/utils/dataChat/facts.js';
import { knownNames } from '../src/utils/dataChat/names.js';
import { planQuestion } from '../src/utils/dataChat/question.js';
import { readRows } from '../src/utils/dataChat/rows.js';

// A made-up trader and a stand-in for the AI. No live Firestore, KV or provider.

const PROJECT = 'tradeos-91a58';
const PRIMARY = 'openai/gpt-oss-120b';
const GOOD = 'הכי הרבה כסף אתה מפסיד בזהב: נטו -$860.65 ב-27 עסקאות, עם אחוז הצלחה של 25.9%.';
const WRONG = 'הכי הרבה כסף אתה מפסיד בזהב: נטו -$806.65 ב-27 עסקאות.';
let privateKey;
let publicJwk;
const groq = { calls: [], queue: [] };
let otherCalls = [];

/** What the site sends for a question. */
function questionBody(question = 'איפה אני מפסיד הכי הרבה', count = 96) {
  const trades = sampleTrades(count);
  const plan = planQuestion(question, { now: NOW, known: knownNames(readRows(trades), []) });
  const { answer, facts, excerpts, caveats, basis, entities, times } = answerFromData(trades, plan, { now: NOW, journalName: 'ראשי' });
  return { question, answer, facts, excerpts, caveats, basis, entities, times };
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (value) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
async function tokenFor(uid) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(encode({ alg: 'RS256', kid: 'test-kid' }))}.${b64url(encode({
    sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  }))}`;
  return `${data}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encode(data)))}`;
}

function memoryKv(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    store,
    async get(key, type) { return store.has(key) ? (type === 'json' ? JSON.parse(store.get(key)) : store.get(key)) : null; },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
    async list() { return { keys: [] }; },
  };
}
const israelDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const used = (kv, uid) => JSON.parse(kv.store.get(`aiq:${uid}`) || '{"u":0}').u;

/** A caller with their own quota. `spent` is how many questions they asked today. */
function caller(uid, { premium = false, spent = 0, key = true } = {}) {
  const kv = memoryKv({
    [`planflag:${uid}`]: JSON.stringify({ p: premium ? 1 : 0, exp: null }),
    ...(spent && { [`aiq:${uid}`]: JSON.stringify({ date: israelDate(), u: spent, i: 0, b: 0, m: null, h: null, d: null }) }),
  });
  const env = { ALERTS_KV: kv, AI_QUOTA: createMemoryQuotaNamespace({ kv }), ...(key && { GROQ_API_KEY: 'test-key' }) };
  return {
    kv,
    async ask(body = questionBody(), { auth = true } = {}) {
      const headers = { 'Content-Type': 'application/json', Origin: 'https://tradeoslive.web.app' };
      if (auth) headers.Authorization = `Bearer ${await tokenFor(uid)}`;
      const res = await worker.fetch(new Request('https://tradeos.test/ai-data-chat', {
        method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body),
      }), env);
      return { status: res.status, body: await res.json() };
    },
    used: () => used(kv, uid),
  };
}
const says = (content, finish_reason = 'stop') => groq.queue.push({ status: 200, body: { choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 10, completion_tokens: 5 } } });
const fails = (status) => groq.queue.push({ status, body: {} });

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'],
  );
  privateKey = pair.privateKey;
  publicJwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-kid', alg: 'RS256', use: 'sig' };
});

beforeEach(() => {
  groq.calls = [];
  groq.queue = [];
  otherCalls = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url, init) => {
    const address = String(url);
    if (address.includes('securetoken@system.gserviceaccount.com')) return Response.json({ keys: [publicJwk] });
    if (!address.includes('api.groq.com')) {
      otherCalls.push(address);
      return new Response('not found', { status: 404 });
    }
    groq.calls.push(JSON.parse(init.body));
    const next = groq.queue.shift() || { status: 500, body: {} };
    return Response.json(next.body, { status: next.status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /ai-data-chat', () => {
  it('gives the words of the AI, for one question of the quota', async () => {
    const trader = caller('data-chat-ok', { spent: 3 });
    says(GOOD);
    expect(await trader.ask()).toEqual({ status: 200, body: { answer: GOOD } });
    expect(trader.used()).toBe(4);
    expect(groq.calls).toHaveLength(1);
    expect(groq.calls[0]).toMatchObject({ model: PRIMARY, temperature: 0.2 });
  });

  it('sends the AI the question and what was found for it, and looks nothing up', async () => {
    const trader = caller('data-chat-scope');
    says(GOOD);
    await trader.ask();
    const [system, user, ...more] = groq.calls[0].messages;
    expect(more).toEqual([]);
    expect(system.role).toBe('system');
    expect(system.content).toContain('ענה רק מתוך מה שקיבלת');
    expect(user.content).toContain('השאלה: איפה אני מפסיד הכי הרבה');
    expect(user.content).toContain('- נכס XAUUSD: 27 עסקאות, נטו -$860.65');
    expect(JSON.stringify(groq.calls[0])).not.toContain('data-chat-scope');
    // No journal, no trade and no other user is read here.
    expect(otherCalls).toEqual([]);
  });

  it('asks once more, with the reason, when a number is not in the data', async () => {
    const trader = caller('data-chat-retry');
    says(WRONG);
    says(GOOD);
    expect((await trader.ask()).body).toEqual({ answer: GOOD });
    expect(groq.calls).toHaveLength(2);
    expect(groq.calls[1].messages.slice(2)).toEqual([
      { role: 'assistant', content: WRONG },
      { role: 'user', content: expect.stringContaining('-$806.65') },
    ]);
    expect(trader.used()).toBe(1);
  });

  it('never gives an answer that is wrong twice', async () => {
    const trader = caller('data-chat-refused');
    says(WRONG);
    says('כדאי לך להפסיק לסחור בזהב, הפסדת -$860.65.');
    expect(await trader.ask()).toEqual({ status: 200, body: { answer: '' } });
    expect(groq.calls).toHaveLength(2);
    // The AI did work for it, so it counts.
    expect(trader.used()).toBe(1);
    // The log says what kind of mistake it was, without the trader's numbers.
    expect(JSON.stringify(console.error.mock.calls)).not.toMatch(/806|860/);
  });

  it('does not take half an answer', async () => {
    const trader = caller('data-chat-cut');
    says('הכי הרבה כסף אתה מפסיד בזהב: נטו', 'length');
    says(GOOD);
    expect((await trader.ask()).body).toEqual({ answer: GOOD });
  });

  it('tries another model, and gives the question back when nobody answers', async () => {
    const first = caller('data-chat-second-model');
    fails(429);
    says(GOOD);
    expect((await first.ask()).body).toEqual({ answer: GOOD });
    expect(groq.calls.map(({ model }) => model)).toEqual([PRIMARY, 'openai/gpt-oss-20b']);

    const second = caller('data-chat-down', { spent: 5 });
    fails(503);
    fails(503);
    const { status, body } = await second.ask();
    expect(status).toBe(502);
    expect(body.error).toMatch(/[א-ת]/);
    expect(second.used()).toBe(5);
  });

  it('stops at the daily limit', async () => {
    const free = caller('data-chat-limit', { spent: 20 });
    const { status, body } = await free.ask();
    expect(status).toBe(429);
    expect(body).toMatchObject({ quotaExceeded: true });
    expect(free.used()).toBe(20);
    expect(groq.calls).toEqual([]);

    const premium = caller('data-chat-premium', { premium: true });
    for (let i = 0; i < 5; i += 1) {
      says(GOOD);
      expect((await premium.ask()).status).toBe(200);
    }
    expect((await premium.ask()).status).toBe(429);
    expect(groq.calls).toHaveLength(5);
  });

  it('is for signed-in users', async () => {
    const trader = caller('data-chat-anon');
    expect((await trader.ask(questionBody(), { auth: false })).status).toBe(401);
    expect(groq.calls).toEqual([]);
  });

  it('says that there is no AI, and charges nothing', async () => {
    const trader = caller('data-chat-no-key', { key: false });
    expect((await trader.ask()).status).toBe(503);
    expect(trader.used()).toBe(0);
  });

  it.each([
    ['not JSON', 'שלום'],
    ['a list', []],
    ['no question', { ...questionBody(), question: ' ' }],
    ['a long question', { ...questionBody(), question: 'א'.repeat(501) }],
    ['no facts', { ...questionBody(), facts: [] }],
    ['facts that are not text', { ...questionBody(), facts: [{ a: 1 }] }],
    ['too much text', { ...questionBody(), facts: Array.from({ length: 80 }, () => 'א'.repeat(700)) }],
    ['no groups', { ...questionBody(), entities: [] }],
    ['a group without numbers', { ...questionBody(), entities: [{ names: ['x'], highest: [], lowest: [] }] }],
    ['a number that is not one', { ...questionBody(), entities: [{ names: ['x'], highest: [], lowest: [], numbers: [{ id: 'net', unit: 'money', value: '5' }] }] }],
    ['an id that every object has', { ...questionBody(), entities: [{ names: ['x'], highest: [], lowest: [], numbers: [{ id: 'constructor', unit: 'money', value: 5 }] }] }],
    ['too long', 'x'.repeat(DATA_CHAT_MAX_BODY + 1)],
  ])('refuses %s, and charges nothing', async (_, body) => {
    const trader = caller('data-chat-shape');
    expect((await trader.ask(body)).status).toBe(400);
    expect(trader.used()).toBe(0);
    expect(groq.calls).toEqual([]);
  });
});

describe('readDataChat', () => {
  // Every question the site can ask fits, also with many trades and long notes.
  it.each(['איפה אני מפסיד הכי הרבה', 'מה השתנה החודש', 'למה אני מפסיד בזהב?', 'מה כתבתי על FOMO?', 'מה 5 העסקאות האחרונות שלי?', 'בננה'])('reads "%s"', (question) => {
    const body = questionBody(question, 260);
    const raw = JSON.stringify(body);
    expect(raw.length).toBeLessThan(DATA_CHAT_MAX_BODY / 2);
    expect(readDataChat(raw)).toMatchObject({ question, answer: body.answer, facts: body.facts });
  });

  it('keeps only what it knows', () => {
    expect(Object.keys(readDataChat(JSON.stringify({ ...questionBody(), role: 'system', messages: [] }))).sort())
      .toEqual(['answer', 'basis', 'caveats', 'entities', 'excerpts', 'facts', 'previous', 'question', 'times']);
  });
});

describe('explainData', () => {
  const data = readDataChat(JSON.stringify(questionBody()));
  it('has no answer and no problem when nobody answered', async () => {
    expect(await explainData(data, async () => null)).toEqual({ answer: '', problem: '' });
  });

  it('takes off the signs of a list and of bold text', async () => {
    expect((await explainData(data, async () => `**${GOOD}**`)).answer).toBe(GOOD);
  });

  it('writes the kind of mistake without the words of the trader', () => {
    expect(problemKind('"TSLA" לא מופיע בנתונים')).toBe('"..." לא מופיע בנתונים');
    expect(problemKind('המספר -$806.65 לא תואם לנתונים')).toBe('המספר ... לא תואם לנתונים');
    expect(problemKind('המספר 27 עסקאות לא תואם לנתונים')).toBe('המספר ... לא תואם לנתונים');
  });
});
