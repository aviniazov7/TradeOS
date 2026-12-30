// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import NotificationSettings from './NotificationSettings';

const state = vi.hoisted(() => ({
  user: { uid: 'u1' }, load: null, saves: [], test: null,
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('react-hot-toast', () => ({ default: state.toast }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../../services/firestoreService', () => ({
  subscribeToUserSetting: (uid, id, onData) => { onData({ pushEnabled: true }); return () => {}; },
  setUserSetting: async () => {},
}));
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }));
vi.mock('../../services/pushService', async () => ({
  ...(await vi.importActual('../../services/pushService')),
  pushSupported: () => true,
  subscribeToPush: async () => {},
  sendTestPush: async () => state.test,
  getNotifySchedule: () => state.load(),
  saveNotifySchedule: async (next) => { state.saves.push(next); return next; },
}));

const STORED = {
  journal: { enabled: true, time: '21:30' },
  summary: { enabled: false, time: '22:00' },
  calendar: { enabled: true },
  newsImpact: { enabled: false },
  weekly: { enabled: true, day: 0, time: '08:00' },
};

const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const byLabel = (label) => document.querySelector(`[aria-label="${label}"]`);
const click = (node) => act(async () => { node.click(); });
const pick = async (label, option) => {
  await click(byLabel(label));
  await click([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === option));
};

describe('scheduled notifications in the profile', () => {
  let root;
  let el;
  const open = async () => {
    await act(async () => {
      root.render(<LazyMotion features={domAnimation} strict><NotificationSettings /></LazyMotion>);
    });
    await click(button('כל ההתראות'));
  };

  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
  });
  beforeEach(() => {
    Object.assign(state, { load: async () => STORED, saves: [], test: null });
    for (const fn of [state.toast, state.toast.success, state.toast.error]) fn.mockClear();
    vi.stubGlobal('Notification', { permission: 'granted' });
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.unstubAllGlobals();
  });

  it('has the weekly summary with a day and an hour, and saves it beside the others', async () => {
    await open();
    expect(el.textContent).toContain('סיכום שבועי');
    await pick('סיכום שבועי: באיזה יום', 'יום שישי');
    expect(state.saves.pop()).toEqual({ ...STORED, weekly: { enabled: true, day: 5, time: '08:00' } });
    await click(byLabel('סיכום שבועי'));
    expect(state.saves.pop()).toEqual({ ...STORED, weekly: { enabled: false, day: 5, time: '08:00' } });
    // Off: nothing to choose.
    expect(byLabel('סיכום שבועי: באיזה יום')).toBeNull();
  });

  it('has no switch for trades: the exchange announces them itself', async () => {
    await open();
    expect(el.textContent).not.toContain('התראות עסקאות');
    expect([...el.querySelectorAll('[aria-label]')].map((b) => b.getAttribute('aria-label')).filter((l) => !l.includes(':')))
      .toEqual(['תזכורת מילוי יומן', 'סיכום יומי', 'סיכום שבועי', 'אירועים כלכליים (שעה לפני)', 'תנועת מחיר חריגה עם סיבה']);
  });

  it('leaves the row out when the server is from before the weekly summary', async () => {
    const older = { ...STORED };
    delete older.weekly;
    state.load = async () => older;
    await open();
    expect(el.textContent).toContain('סיכום יומי');
    expect(el.textContent).not.toContain('סיכום שבועי');
  });

  it('shows no made-up switches after a failed load, so nothing is saved over the real ones', async () => {
    state.load = async () => { throw new Error('offline'); };
    await open();
    expect(byLabel('סיכום יומי')).toBeNull();
    expect(el.textContent).toContain('לא הצלחנו לטעון את ההתראות המתוזמנות.');
    state.load = async () => STORED;
    await click(button('נסה שוב'));
    expect(byLabel('סיכום יומי')).toBeTruthy();
    expect(state.saves).toEqual([]);
  });

  it('gives the reason when a test notification did not arrive', async () => {
    await open();
    state.test = { sent: 0, total: 0, results: [], hasVapid: true };
    await click(button('שלח התראת בדיקה'));
    expect(state.toast.error).toHaveBeenCalledWith('המכשיר לא נרשם. כבה והפעל התראות מחדש.');
    state.test = { sent: 1, total: 1, results: [{ status: 201 }], hasVapid: true };
    await click(button('שלח התראת בדיקה'));
    expect(state.toast.success.mock.calls[0][0]).toBe('נשלחה התראת בדיקה');
  });
});
