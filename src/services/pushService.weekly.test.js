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
