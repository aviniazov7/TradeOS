import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pushProblem, sendTestPush, sendWeeklyPush } from './pushService';

vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: { uid: 'u1', getIdToken: async () => 'token' } }) }));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('sendWeeklyPush', () => {
  let answer;
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => answer)); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('asks for one week, as the signed-in user', async () => {
    answer = json({ ok: true, sent: 1, total: 1, results: [{ status: 201 }], hasVapid: true });
    expect(await sendWeeklyPush('2026-12-13')).toMatchObject({ supported: true, sent: 1 });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/push\/weekly$/);
    expect(options).toMatchObject({ method: 'POST', body: '{"week":"2026-12-13"}' });
    expect(options.headers.Authorization).toBe('Bearer token');
  });

  // The server's list of devices can take a minute to show a new one.
  it('introduces this browser, when it gets notifications', async () => {
    answer = json({ ok: true, sent: 1, total: 1, results: [{ status: 201 }], hasVapid: true });
    const mine = { endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } };
    let sub = { toJSON: () => mine };
    vi.stubGlobal('window', { PushManager: class {} });
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bodies = () => fetch.mock.calls.map(([, options]) => JSON.parse(options.body));
    await sendWeeklyPush('2026-12-13');
    await sendTestPush();
    expect(bodies()).toEqual([{ week: '2026-12-13', subscription: mine }, { subscription: mine }]);
    sub = null;
    await sendWeeklyPush('2026-12-13');
    navigator.serviceWorker.getRegistration = async () => undefined;
    await sendTestPush();
    navigator.serviceWorker.getRegistration = async () => { throw new Error('blocked'); };
    await sendTestPush();
    expect(bodies().slice(2)).toEqual([{ week: '2026-12-13' }, {}, {}]);
    console.log.mockRestore();
  });

  it('tells an older Worker, which answers any path with a line of text', async () => {
    answer = new Response('TradeOS Worker', { status: 200 });
    expect(await sendWeeklyPush('2026-12-13')).toEqual({ supported: false });
  });

  it('passes on the reason the Worker gave', async () => {
    answer = json({ error: 'נסה שוב מאוחר יותר.' }, 429);
    await expect(sendWeeklyPush('2026-12-13')).rejects.toThrow('נסה שוב מאוחר יותר.');
    answer = new Response('bad gateway', { status: 502 });
    await expect(sendWeeklyPush('2026-12-13')).rejects.toThrow('שליחת הסיכום נכשלה');
  });
});

// The push service can drop the address of a browser that goes on holding it.
describe('an address that is gone', () => {
  const answerOf = (status, more = {}) => ({ ok: true, sent: status === 201 ? 1 : 0, total: 1, results: [{ status, own: true }], hasVapid: true, ...more });
  let held;
  let sent;
  let answers;
  const subscriptionAt = (endpoint) => ({ toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { held = null; return true; } });
  const subscribe = vi.fn();

  beforeEach(() => {
    held = subscriptionAt('https://push.example/old');
    sent = [];
    subscribe.mockReset().mockImplementation(async () => { held = subscriptionAt('https://push.example/new'); return held; });
    const reg = { pushManager: { getSubscription: async () => held, subscribe } };
    vi.stubGlobal('window', { PushManager: class {}, dispatchEvent() {} });
    vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } });
    vi.stubGlobal('fetch', vi.fn(async (url, { body }) => {
      const path = new URL(url).pathname;
      sent.push([path, JSON.parse(body).subscription?.endpoint.split('/').pop()]);
      return json(path === '/push/subscribe' ? { ok: true } : answers.shift());
    }));
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it.each([404, 410])('is replaced by a new one, and the message is asked for again (%i)', async (status) => {
    answers = [answerOf(status), answerOf(201)];
    expect(pushProblem(await sendTestPush())).toBeNull();
    expect(sent).toEqual([['/push/test', 'old'], ['/push/subscribe', 'new'], ['/push/test', 'new']]);
  });

  it('is replaced for the weekly summary too', async () => {
    answers = [answerOf(410), answerOf(201)];
    expect(await sendWeeklyPush('2026-12-13')).toMatchObject({ supported: true, sent: 1 });
    expect(sent.map(([path]) => path)).toEqual(['/push/weekly', '/push/subscribe', '/push/weekly']);
  });

  it('is replaced once, and then the user hears of it', async () => {
    answers = [answerOf(410), answerOf(410)];
    expect(pushProblem(await sendTestPush())).toBe('הרישום של המכשיר פג. כבה והפעל התראות מחדש.');
    expect(sent.filter(([path]) => path === '/push/test')).toHaveLength(2);
  });

  it('stays when it is the address of another device that is gone, or another error', async () => {
    answers = [answerOf(201, { total: 2, results: [{ status: 410 }, { status: 201, own: true }] }), answerOf(403)];
    await sendTestPush();
    await sendTestPush();
    expect(subscribe).not.toHaveBeenCalled();
    expect(sent).toEqual([['/push/test', 'old'], ['/push/test', 'old']]);
  });

  it('does not hide the first answer when the browser gives no new one', async () => {
    subscribe.mockRejectedValue(new Error('blocked'));
    answers = [answerOf(410)];
    expect(pushProblem(await sendTestPush())).toMatch(/הרישום של המכשיר פג/);
  });
});

describe('pushProblem', () => {
  it('is null once one device got it', () => {
    expect(pushProblem({ sent: 1, total: 3, results: [{ status: 410 }], hasVapid: true })).toBeNull();
  });

  it('says what stopped it', () => {
    expect(pushProblem({ sent: 0, total: 1, results: [], hasVapid: false })).toMatch(/VAPID/);
    expect(pushProblem({ sent: 0, total: 0, results: [], hasVapid: true })).toBe('המכשיר לא נרשם. כבה והפעל התראות מחדש.');
    expect(pushProblem({ sent: 0, total: 2, results: [{ status: 403, body: 'BadJwtToken' }], hasVapid: true })).toBe('רשום 2 מכשירים אך השליחה נכשלה: שגיאה 403: BadJwtToken');
    expect(pushProblem({ sent: 0, total: 1, results: [{ status: 0 }], hasVapid: true })).toBe('רשום 1 מכשירים אך השליחה נכשלה: השליחה נכשלה');
  });
});
