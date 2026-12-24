// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import CalendarAlertToggle from './CalendarAlertToggle';

const state = vi.hoisted(() => ({
  user: { uid: 'u1' }, load: null, saves: [], subscribed: true, permission: 'granted', answer: 'granted',
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('react-hot-toast', () => ({ default: state.toast }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../../services/firestoreService', () => ({ setUserSetting: async () => {} }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }));
vi.mock('../../services/pushService', async () => ({
  ...(await vi.importActual('../../services/pushService')),
  pushSupported: () => true,
  hasPushSubscription: async () => state.subscribed,
  subscribeToPush: async () => { state.subscribed = true; },
  getNotifySchedule: () => state.load(),
  saveNotifySchedule: async (next) => { state.saves.push(next); return next; },
}));

const STORED = {
  journal: { enabled: true, time: '21:30' },
  summary: { enabled: true, time: '22:00' },
  calendar: { enabled: false },
  newsImpact: { enabled: true },
  weekly: { enabled: true, day: 4, time: '18:00' },
};

describe('the switch for economic events', () => {
  let root;
  let el;
  const show = () => act(async () => { root.render(<CalendarAlertToggle />); });
  const theSwitch = () => el.querySelector('[role="switch"]');
  const click = (node) => act(async () => { node.click(); });

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    Object.assign(state, { load: async () => STORED, saves: [], subscribed: true, permission: 'granted', answer: 'granted' });
    for (const fn of [state.toast, state.toast.success, state.toast.error]) fn.mockClear();
    vi.stubGlobal('Notification', {
      get permission() { return state.permission; },
      requestPermission: async () => { state.permission = state.answer; return state.answer; },
    });
    el = document.createElement('div');
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    vi.unstubAllGlobals();
  });

  it('changes its own setting and none of the others', async () => {
    await show();
    expect(theSwitch().getAttribute('aria-checked')).toBe('false');
    await click(theSwitch());
    expect(state.saves).toEqual([{ ...STORED, calendar: { enabled: true } }]);
    expect(theSwitch().getAttribute('aria-checked')).toBe('true');
    await click(theSwitch());
    expect(state.saves[1]).toEqual({ ...STORED, calendar: { enabled: false } });
  });

  it('cannot turn the other notifications off after a failed load', async () => {
    state.load = async () => { throw new Error('offline'); };
    await show();
    expect(theSwitch()).toBeNull();
    expect(el.textContent).toContain('לא הצלחנו לטעון את ההגדרה.');
    state.load = async () => STORED;
    await click(el.querySelector('button'));
    expect(theSwitch().getAttribute('aria-checked')).toBe('false');
    expect(state.saves).toEqual([]);
  });

  it('is off on a device that is not registered, and registers it when turned on', async () => {
    state.load = async () => ({ ...STORED, calendar: { enabled: true } });
    state.subscribed = false;
    await show();
    expect(theSwitch().getAttribute('aria-checked')).toBe('false');
    await click(theSwitch());
    expect(state.subscribed).toBe(true);
    expect(theSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('saves nothing when the user refuses notifications', async () => {
    Object.assign(state, { permission: 'default', answer: 'denied', subscribed: false });
    await show();
    await click(theSwitch());
    expect(state.saves).toEqual([]);
    expect(state.toast.error).toHaveBeenCalled();
    expect(el.textContent).toContain('ההתראות חסומות בדפדפן');
  });
});
