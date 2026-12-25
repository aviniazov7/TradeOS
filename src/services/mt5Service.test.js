// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ user: null }));
const store = vi.hoisted(() => ({ subscribe: vi.fn(() => () => {}) }));
vi.mock('./firebase', () => ({ auth: { get currentUser() { return session.user; } } }));
vi.mock('./firestoreService', () => ({ subscribeToUserCollection: store.subscribe }));

import {
  MT5_ADDRESS, connectMt5, copyText, disconnectMt5, moveMt5, mt5Program, renewMt5File, saveMt5File, subscribeToMt5,
} from './mt5Service';

let calls;
let answer;

beforeEach(() => {
  session.user = { getIdToken: async () => 'firebase-token' };
  calls = [];
  answer = { status: 200, body: { id: 'c1', key: 'tosmt5_key' } };
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    calls.push({ url, method: options.method, token: options.headers.Authorization, body: options.body && JSON.parse(options.body) });
    if (answer instanceof Error) throw answer;
    return new Response(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body), { status: answer.status });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const problem = async (promise) => {
  try { await promise; } catch (err) { return err.message; }
  throw new Error('expected a refusal');
};

describe('the requests', () => {
  it('ask for a connection to one journal, with the zone reports are read in', async () => {
    expect(await connectMt5({ journalId: 'gold', from: '30d' })).toEqual({ id: 'c1', key: 'tosmt5_key' });
    expect(calls).toEqual([{
      url: `${MT5_ADDRESS}/api/v1/mt5/connections`, method: 'POST', token: 'Bearer firebase-token',
      body: { journalId: 'gold', from: '30d', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    }]);
  });

  it('renew the file, move to another journal and disconnect', async () => {
    await renewMt5File('c 1');
    await moveMt5('c1', 'other');
    await disconnectMt5('c1');
    expect(calls.map(({ url, method, body }) => [method, url.slice(MT5_ADDRESS.length), body])).toEqual([
      ['POST', '/api/v1/mt5/connections/c%201/key', undefined],
      ['PATCH', '/api/v1/mt5/connections/c1', { journalId: 'other' }],
      ['DELETE', '/api/v1/keys/c1', undefined],
    ]);
  });

  it('explain a refusal in Hebrew', async () => {
    const said = {};
    for (const [status, error] of [[404, 'journal not found'], [404, 'connection not found'], [405, 'method not allowed'], [409, 'at most 5 MetaTrader connections'], [429, 'rate limit'], [502, 'request failed'], [400, 'invalid JSON']]) {
      answer = { status, body: { error } };
      said[error] = await problem(connectMt5({ journalId: 'gold', from: 'now' }));
    }
    expect(said['journal not found']).toContain('היומן הזה כבר לא קיים');
    expect(said['connection not found']).toContain('החיבור הזה כבר לא פעיל');
    expect(said['method not allowed']).toContain('כשהשרת יתעדכן');
    expect(said['at most 5 MetaTrader connections']).toContain('עד 5');
    expect(said['rate limit']).toContain('בעוד שעה');
    for (const text of Object.values(said)) expect(text).toMatch(/^[\u0590-\u05FF\d\s.,"-]+$/);
  });

  it('explain a server that did not answer, or answered with a page', async () => {
    answer = new TypeError('Failed to fetch');
    expect(await problem(renewMt5File('c1'))).toContain('לא הצלחנו להגיע לשרת');
    answer = { status: 500, body: '<html>oops</html>' };
    expect(await problem(renewMt5File('c1'))).toContain('לא הצלחנו להגיע לשרת');
  });

  it('are not sent without a signed-in user', async () => {
    session.user = null;
    expect(await problem(connectMt5({ journalId: 'gold', from: 'now' }))).toContain('להתחבר מחדש');
    expect(calls).toEqual([]);
  });
});

describe('the program', () => {
  it('carries the address and the key, and Windows line ends', async () => {
    const key = `tosmt5_${'aB3-_'.repeat(8)}xyz`;
    const text = await mt5Program(key);
    const defined = (name) => new RegExp(`^#define ${name} +"(.*)"\\r$`, 'm').exec(text)?.[1];
    expect(defined('TRADEOS_ADDRESS')).toBe(MT5_ADDRESS);
    expect(defined('TRADEOS_KEY')).toBe(key);
    expect(text.includes('__TRADEOS')).toBe(false);
    expect(text.split('\n').every((line, i, all) => i === all.length - 1 || line.endsWith('\r'))).toBe(true);
    expect(text.includes('\r\r')).toBe(false);
  });

  it('is saved as TradeOS.mq5, with no type that would rename it', () => {
    const saved = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { saved.push(blob); return 'blob:program'; });
    const clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { clicked.push([this.download, this.href]); });
    saveMt5File('the program');
    expect(clicked).toEqual([['TradeOS.mq5', 'blob:program']]);
    expect(saved[0].type).toBe('application/octet-stream');
    expect(document.querySelector('a')).toBeNull();
  });
});

describe('copyText', () => {
  it('hands the text over inside the click, before it is ready', async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal('ClipboardItem', class { constructor(items) { this.items = items; } });
    vi.stubGlobal('navigator', { clipboard: { write, writeText: vi.fn() } });
    let ready;
    const done = copyText(new Promise((resolve) => { ready = resolve; }));
    // Safari refuses a copy that starts after the click is over.
    expect(write).toHaveBeenCalledTimes(1);
    ready('the program');
    await done;
    const blob = await write.mock.calls[0][0][0].items['text/plain'];
    expect(await blob.text()).toBe('the program');
  });

  it('falls back to plain copying', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('ClipboardItem', undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await copyText(Promise.resolve('the program'));
    expect(writeText).toHaveBeenCalledWith('the program');
  });
});

it('follows the active connections only', () => {
  const onRows = vi.fn();
  const onError = vi.fn();
  subscribeToMt5('u1', onRows, onError);
  const [uid, collection, options, onData, failed] = store.subscribe.mock.calls[0];
  expect([uid, collection, options]).toEqual(['u1', 'apiKeys', { orderField: 'createdAt', orderDir: 'desc' }]);
  onData([{ id: 'agent' }, { id: 'mt', scope: 'mt5', revokedAt: null }, { id: 'old', scope: 'mt5', revokedAt: '2026-12-01' }]);
  expect(onRows).toHaveBeenCalledWith([{ id: 'mt', scope: 'mt5', revokedAt: null }]);
  expect(failed).toBe(onError);
});
