// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import WeeklyPush from './WeeklyPush';
import { buildWeeklySummary } from '../../utils/weeklySummary';
import { weeklyPushText } from '../../utils/weeklySummaryText';

const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  settings: null,
  device: null,
  log: [],
  answer: null,
}));

vi.mock('react-hot-toast', () => ({ default: mocks.toast }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../../hooks/useNotifySchedule', () => ({ useNotifySchedule: () => mocks.settings }));
vi.mock('../../hooks/usePushDevice', () => ({ usePushDevice: () => mocks.device }));
vi.mock('../../services/pushService', async () => ({
  ...(await vi.importActual('../../services/pushService')),
  sendWeeklyPush: async (week) => { mocks.log.push(['send', week]); return mocks.answer; },
}));
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }));

const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
const TRADES = [
  ['a', '2026-12-14', 200], ['b', '2026-12-15', -60],
].map(([id, day, pnl]) => ({
  id, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London', strategy: 'Breakout', stopLoss: 90,
  result: pnl > 0 ? 'win' : 'loss', netPnl: pnl, entryDate: il(day), exitDate: il(day, '12:30'),
}));
const SUMMARY = buildWeeklySummary(TRADES, { week: '2026-12-13', today: '2026-12-23' });

const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const byLabel = (label) => document.querySelector(`[aria-label="${label}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const click = (node) => act(async () => { node.click(); });
const theSwitch = () => byLabel('לשלוח לי את הסיכום כל שבוע');

describe('the weekly summary on the phone', () => {
  let root;
  let el;
  const show = (props = {}) => act(async () => { root.render(<WeeklyPush summary={SUMMARY} sample={false} {...props} />); });

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(il('2026-12-23', '10:00'));
    mocks.log = [];
    mocks.answer = { supported: true, sent: 1, total: 1, results: [{ status: 201 }], hasVapid: true };
    mocks.settings = {
      status: 'ready', weeklyReady: true, saving: false, retry: vi.fn(),
      schedule: { weekly: { enabled: false, day: 0, time: '08:00' } },
      save: async (patch) => { mocks.log.push(['save', patch]); },
    };
    mocks.device = { state: 'on', enable: async () => { mocks.log.push(['enable']); return true; } };
    for (const fn of [mocks.toast, mocks.toast.success, mocks.toast.error]) fn.mockClear();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });
  const weekly = (patch) => { mocks.settings.schedule = { weekly: { enabled: true, day: 0, time: '08:00', ...patch } }; };

  it('shows the very text the phone will get', async () => {
    await show();
    const { title, body } = weeklyPushText(SUMMARY);
    const [first, second] = byId('weekly-push-preview').querySelectorAll('p');
    expect([first.textContent, second.textContent]).toEqual([title, body]);
    expect(body.replace(/[\u200E\u2066-\u2069]/g, '')).toContain('נטו +$140.00 ב-2 עסקאות, 50% הצלחה');
  });

  it('is switched on after this device was registered, and off without asking anything', async () => {
    mocks.device.state = 'off';
    await show();
    expect(theSwitch().getAttribute('aria-checked')).toBe('false');
    expect(byId('weekly-next')).toBeNull();
    await click(theSwitch());
    // The device first: Safari shows its question only right after a tap.
    expect(mocks.log).toEqual([['enable'], ['save', { weekly: { enabled: true, day: 0, time: '08:00' } }]]);
    expect(mocks.toast.success).toHaveBeenCalledWith('הסיכום יגיע אליך כל שבוע');

    mocks.log = [];
    weekly();
    await show();
    expect(theSwitch().getAttribute('aria-checked')).toBe('true');
    await click(theSwitch());
    expect(mocks.log).toEqual([['save', { weekly: { enabled: false, day: 0, time: '08:00' } }]]);
  });

  it('is still saved for the phone when this browser may not notify', async () => {
    mocks.device = { state: 'blocked', enable: vi.fn() };
    await show();
    expect(byId('weekly-device').textContent).toContain('ההתראות חסומות בדפדפן הזה');
    await click(theSwitch());
    expect(mocks.device.enable).not.toHaveBeenCalled();
    expect(mocks.log).toEqual([['save', { weekly: { enabled: true, day: 0, time: '08:00' } }]]);
    expect(mocks.toast.success).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith('נשמר. הסיכום יגיע רק למכשירים שבהם התראות מופעלות.');
  });

  it('says when the next one comes, and lets the day and the hour be changed', async () => {
    weekly({ day: 0, time: '08:00' });
    await show();
    expect(byId('weekly-next').textContent).toBe('הבא: יום ראשון 27/12 ב-08:00. יסכם את 20/12 עד 26/12.');
    await click(byLabel('באיזה יום'));
    await click([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === 'יום שישי'));
    await click(byLabel('באיזו שעה'));
    await click([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === '14:30'));
    expect(mocks.log).toEqual([
      ['save', { weekly: { enabled: true, day: 5, time: '08:00' } }],
      ['save', { weekly: { enabled: true, day: 0, time: '14:30' } }],
    ]);
  });

  it('says so when a change was not saved', async () => {
    mocks.settings.save = async () => { throw new Error('השמירה נכשלה'); };
    await show();
    await click(theSwitch());
    expect(mocks.toast.error).toHaveBeenCalledWith('השמירה נכשלה');
    expect(theSwitch().disabled).toBe(false);
  });

  it('sends the week on the screen right now', async () => {
    await show();
    await click(button('שלח לי עכשיו'));
    expect(mocks.log).toEqual([['send', '2026-12-13']]);
    expect(mocks.toast.success).toHaveBeenCalledWith('הסיכום נשלח');
  });

  const nobody = { supported: true, sent: 0, total: 0, results: [], hasVapid: true };

  it('says that a private window blocks notifications, when no other device gets them', async () => {
    mocks.device = { state: 'blocked', enable: vi.fn() };
    mocks.answer = nobody;
    await show();
    expect(byId('weekly-device').textContent).toBe('ההתראות חסומות בדפדפן הזה. אם זה חלון פרטי, פתח חלון רגיל. אם לא, אפשר אותן בהגדרות הדפדפן או הפעל אותן מהטלפון.');
    await click(button('שלח לי עכשיו'));
    expect(mocks.toast.error).toHaveBeenCalledWith('ההתראות חסומות בדפדפן הזה. אם זה חלון פרטי, פתח חלון רגיל.');
    mocks.device = { state: 'unsupported', enable: vi.fn() };
    await show();
    await click(button('שלח לי עכשיו'));
    expect(mocks.toast.error).toHaveBeenLastCalledWith('הדפדפן הזה לא תומך בהתראות. באייפון: הוסף את TradeOS למסך הבית ופתח משם.');
    // The same to whoever has just said no.
    mocks.device = { state: 'off', enable: async () => false };
    await show();
    await click(button('שלח לי עכשיו'));
    expect(mocks.toast.error).toHaveBeenLastCalledWith('כדי לקבל את הסיכום כאן צריך לאשר התראות לאתר.');
    expect(mocks.toast.success).not.toHaveBeenCalled();
  });

  it('does not let a blocked browser wait for what went to the phone', async () => {
    mocks.device = { state: 'blocked', enable: vi.fn() };
    await show();
    await click(button('שלח לי עכשיו'));
    expect(mocks.toast.success).toHaveBeenCalledWith('הסיכום נשלח למכשירים האחרים שלך');
  });

  it.each([
    [{ supported: false }, 'השליחה לטלפון תיפתח כשהשרת יתעדכן לגרסה הזו.'],
    [nobody, 'המכשיר לא נרשם. כבה והפעל התראות מחדש.'],
    [{ supported: true, empty: true, sent: 0, total: 1, results: [], hasVapid: true }, 'אין עסקאות סגורות בשבועות האלה, אז אין מה לשלוח.'],
    [{ supported: true, sent: 0, total: 1, results: [{ status: 403 }], hasVapid: true }, 'רשום 1 מכשירים אך השליחה נכשלה: שגיאה 403'],
  ])('gives the reason when it was not sent: %j', async (answer, reason) => {
    mocks.answer = answer;
    await show();
    await click(button('שלח לי עכשיו'));
    expect(mocks.toast.error).toHaveBeenCalledWith(reason);
    expect(mocks.toast.success).not.toHaveBeenCalled();
  });

  it('offers this device when it gets no notifications', async () => {
    weekly();
    mocks.device.state = 'off';
    await show();
    await click(button('הפעל כאן'));
    expect(mocks.log).toEqual([['enable']]);
    expect(mocks.toast.success).toHaveBeenCalledWith('המכשיר הזה יקבל את הסיכום');

    mocks.device.enable = async () => false;
    await show();
    await click(button('הפעל כאן'));
    expect(mocks.toast.error).toHaveBeenCalledWith('כדי לקבל את הסיכום כאן צריך לאשר התראות לאתר.');
  });

  it('has no switch when the setting could not be read, only another try', async () => {
    Object.assign(mocks.settings, { status: 'failed', weeklyReady: false, schedule: null });
    await show();
    expect(theSwitch()).toBeNull();
    expect(button('שלח לי עכשיו')).toBeUndefined();
    await click(button('נסה שוב'));
    expect(mocks.settings.retry).toHaveBeenCalled();
  });

  it('says that a server from before this version cannot send yet', async () => {
    mocks.settings.weeklyReady = false;
    await show();
    expect(theSwitch()).toBeNull();
    expect(byId('weekly-push').textContent).toContain('השליחה לטלפון תיפתח כשהשרת יתעדכן לגרסה הזו.');
    expect(byId('weekly-push-preview')).toBeTruthy();
  });
});
