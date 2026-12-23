// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useNotifySchedule } from './useNotifySchedule';

const state = vi.hoisted(() => ({ load: null, save: null, saves: [], copies: [] }));

vi.mock('../services/pushService', () => ({
  getNotifySchedule: () => state.load(),
  saveNotifySchedule: (next) => { state.saves.push(next); return state.save(next); },
}));
vi.mock('../services/firestoreService', () => ({
  setUserSetting: async (...args) => { state.copies.push(args); },
}));

const STORED = {
  journal: { enabled: true, time: '21:30' },
  summary: { enabled: false, time: '22:00' },
  calendar: { enabled: true },
  newsImpact: { enabled: true },
  weekly: { enabled: true, day: 4, time: '18:00' },
};

const handle = { current: null };
function Probe({ uid }) {
  const value = useNotifySchedule(uid);
  useEffect(() => { handle.current = value; });
  return <output>{value.status}</output>;
}
async function mount(uid = 'u1') {
  const el = document.createElement('div');
  const root = createRoot(el);
  const show = (id) => act(async () => { root.render(<Probe uid={id} />); });
  await show(uid);
  return { el, show, unmount: () => act(async () => { root.unmount(); }) };
}

describe('useNotifySchedule', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    state.load = async () => STORED;
    state.save = async (next) => next;
    state.saves = [];
    state.copies = [];
  });

  it('saves one section and sends all the others as they were', async () => {
    const view = await mount();
    expect(view.el.textContent).toBe('ready');
    await act(async () => { await handle.current.save({ calendar: { enabled: false } }); });
    expect(state.saves).toEqual([{ ...STORED, calendar: { enabled: false } }]);
    expect(handle.current.schedule.calendar.enabled).toBe(false);
    expect(handle.current.schedule.weekly).toEqual(STORED.weekly);
    expect(state.copies).toEqual([['u1', 'notifications', { schedule: state.saves[0] }, true]]);
    await view.unmount();
  });

  it('saves nothing after a failed load, and works again after a retry', async () => {
    state.load = async () => { throw new Error('offline'); };
    const view = await mount();
    expect(view.el.textContent).toBe('failed');
    expect(handle.current.schedule).toBeNull();
    await act(async () => { await expect(handle.current.save({ calendar: { enabled: true } })).rejects.toThrow('ההגדרות עוד לא נטענו'); });
    expect(state.saves).toEqual([]);

    state.load = async () => STORED;
    await act(async () => { handle.current.retry(); });
    expect(view.el.textContent).toBe('ready');
    expect(handle.current.schedule.weekly).toEqual(STORED.weekly);
    await view.unmount();
  });

  it('goes back to what is stored when a save fails', async () => {
    const view = await mount();
    state.save = async () => { throw new Error('boom'); };
    await act(async () => { await expect(handle.current.save({ weekly: { enabled: false, day: 0, time: '08:00' } })).rejects.toThrow('boom'); });
    expect(handle.current.schedule).toEqual(STORED);
    expect(handle.current.saving).toBe(false);
    expect(state.copies).toEqual([]);
    await view.unmount();
  });

  it('knows a Worker from before the weekly summary by its answer', async () => {
    const view = await mount();
    expect(handle.current.weeklyReady).toBe(true);
    await view.unmount();

    const old = { ...STORED };
    delete old.weekly;
    state.load = async () => old;
    const older = await mount();
    expect(handle.current.weeklyReady).toBe(false);
    expect(handle.current.schedule.weekly).toEqual({ enabled: false, day: 0, time: '08:00' });
    await older.unmount();
  });

  it('never shows one user the settings of another', async () => {
    const view = await mount();
    let answer;
    state.load = () => new Promise((resolve) => { answer = resolve; });
    await view.show('u2');
    expect(view.el.textContent).toBe('loading');
    expect(handle.current.schedule).toBeNull();
    await act(async () => { answer({ ...STORED, weekly: { enabled: false, day: 1, time: '09:00' } }); });
    expect(handle.current.schedule.weekly.day).toBe(1);
    await view.unmount();
  });

  it('asks for nothing without a user', async () => {
    state.load = vi.fn(async () => STORED);
    const view = await mount('');
    expect(state.load).not.toHaveBeenCalled();
    expect(view.el.textContent).toBe('loading');
    await view.unmount();
  });
});
