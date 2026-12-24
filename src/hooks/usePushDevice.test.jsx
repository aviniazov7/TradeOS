// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { usePushDevice } from './usePushDevice';
import { askPushPermission } from '../services/pushService';

const state = vi.hoisted(() => ({ supported: true, subscribed: true, permission: 'granted', answer: 'granted', log: [] }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }));
vi.mock('../services/pushService', async () => ({
  ...(await vi.importActual('../services/pushService')),
  pushSupported: () => state.supported,
  hasPushSubscription: async () => state.subscribed,
  subscribeToPush: async () => { state.log.push('subscribe'); },
}));
vi.mock('../services/firestoreService', () => ({
  setUserSetting: async (uid, id, data, merge) => { state.log.push([uid, id, data, merge]); },
}));

const handle = { current: null };
function Probe() {
  const device = usePushDevice();
  useEffect(() => { handle.current = device; });
  return <output>{device.state}</output>;
}
async function mount() {
  const el = document.createElement('div');
  const root = createRoot(el);
  await act(async () => { root.render(<Probe />); });
  return { el, unmount: () => act(async () => { root.unmount(); }) };
}

describe('usePushDevice', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    Object.assign(state, { supported: true, subscribed: true, permission: 'granted', answer: 'granted', log: [] });
    vi.stubGlobal('Notification', {
      get permission() { return state.permission; },
      requestPermission: async () => { state.log.push('ask'); state.permission = state.answer; return state.answer; },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it.each([
    ['on', {}],
    ['off', { subscribed: false }],
    ['off', { permission: 'default' }],
    ['blocked', { permission: 'denied' }],
    ['unsupported', { supported: false }],
  ])('is %s with %j', async (expected, more) => {
    Object.assign(state, more);
    const view = await mount();
    expect(view.el.textContent).toBe(expected);
    await view.unmount();
  });

  it('asks, registers, and remembers that this account wants notifications', async () => {
    state.permission = 'default';
    const view = await mount();
    await act(async () => { expect(await handle.current.enable()).toBe(true); });
    expect(state.log).toEqual(['ask', 'subscribe', ['u1', 'notifications', { pushEnabled: true }, true]]);
    expect(view.el.textContent).toBe('on');
    await view.unmount();
  });

  it('registers nothing when the user says no', async () => {
    Object.assign(state, { permission: 'default', answer: 'denied' });
    const view = await mount();
    await act(async () => { expect(await handle.current.enable()).toBe(false); });
    expect(state.log).toEqual(['ask']);
    expect(view.el.textContent).toBe('blocked');
    await view.unmount();
  });

  it('hears when they were allowed or refused somewhere else on the page', async () => {
    Object.assign(state, { permission: 'default', subscribed: false });
    const view = await mount();
    expect(view.el.textContent).toBe('off');
    await act(async () => { await askPushPermission(); });
    expect(view.el.textContent).toBe('off');
    // Registered a moment after the answer.
    state.subscribed = true;
    await act(async () => { window.dispatchEvent(new Event('tradeos:push-change')); });
    expect(view.el.textContent).toBe('on');
    state.permission = 'denied';
    await act(async () => { window.dispatchEvent(new Event('tradeos:push-change')); });
    expect(view.el.textContent).toBe('blocked');
    await view.unmount();
  });

  it('does not ask again on a device that already said yes', async () => {
    state.subscribed = false;
    const view = await mount();
    await act(async () => { await handle.current.enable(); });
    expect(state.log[0]).toBe('subscribe');
    expect(view.el.textContent).toBe('on');
    await view.unmount();
  });
});
