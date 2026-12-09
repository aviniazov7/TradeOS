// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useMorningRules } from './useMorningRules';

const state = vi.hoisted(() => ({ listener: null, writes: [], fail: false, user: { uid: 'u1' } }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../services/firestoreService', () => ({
  subscribeToUserSetting: (uid, id, onData) => { state.listener = { uid, id, onData }; return () => {}; },
  setUserSetting: async (uid, id, data) => {
    state.writes.push({ uid, id, data });
    if (state.fail) throw new Error('offline');
  },
}));

const handle = { current: null };
function Probe() {
  const rules = useMorningRules();
  useEffect(() => { handle.current = rules; });
  return <output>{rules.ready ? JSON.stringify(rules.doc) : 'loading'}</output>;
}

describe('useMorningRules', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  it('reads settings/morningRules and saves a list or null', async () => {
    const el = document.createElement('div');
    const root = createRoot(el);
    await act(async () => { root.render(<Probe />); });
    expect(el.textContent).toBe('loading');
    expect(state.listener).toMatchObject({ uid: 'u1', id: 'morningRules' });

    await act(async () => { state.listener.onData(null); });
    expect(JSON.parse(el.textContent)).toEqual({ custom: false, rules: [] });

    await act(async () => { await handle.current.save(['Mine']); });
    expect(state.writes.at(-1)).toEqual({ uid: 'u1', id: 'morningRules', data: { rules: ['Mine'] } });
    expect(JSON.parse(el.textContent)).toEqual({ custom: true, rules: ['Mine'] });

    await act(async () => { state.listener.onData({ rules: ['Mine'] }); });
    await act(async () => { await handle.current.save(null); });
    expect(state.writes.at(-1).data).toEqual({ rules: null });
    expect(JSON.parse(el.textContent)).toEqual({ custom: false, rules: [] });

    await act(async () => { root.unmount(); });
  });

  it('drops the optimistic list when the write fails', async () => {
    const el = document.createElement('div');
    const root = createRoot(el);
    await act(async () => { root.render(<Probe />); });
    await act(async () => { state.listener.onData({ rules: ['Old'] }); });
    state.fail = true;
    await act(async () => { await expect(handle.current.save(['New'])).rejects.toThrow('offline'); });
    expect(JSON.parse(el.textContent)).toEqual({ custom: true, rules: ['Old'] });
    state.fail = false;
    await act(async () => { root.unmount(); });
  });
});
