// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const account = vi.hoisted(() => ({ docs: new Map(), offline: false }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../services/firestoreService', () => ({
  getUserSetting: async (_uid, id) => { if (account.offline) throw new Error('offline'); return account.docs.get(id) || null; },
  setUserSetting: vi.fn(async () => {}),
}));

import { setUserSetting } from '../services/firestoreService';
import { useReplaySession } from './useReplaySession';

const PLACE = 'backtestReplay-j1';
const place = (clock, updatedAt) => ({ v: 1, symbol: 'BTCUSDT', clock, timeframes: ['5m'], updatedAt });

describe('where the simulator stopped', () => {
  let root;
  const seen = {};
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-22T09:00:00Z') });
    account.docs.clear();
    account.offline = false;
    localStorage.clear();
    setUserSetting.mockClear();
  });
  afterEach(async () => { if (root) await act(async () => root.unmount()); root = null; vi.useRealTimers(); });

  async function open() {
    const Probe = () => {
      const api = useReplaySession('j1');
      useEffect(() => { seen.api = api; });
      return null;
    };
    root = createRoot(document.createElement('div'));
    await act(async () => { root.render(<Probe />); });
  }
  const writes = (id) => setUserSetting.mock.calls.filter((c) => c[1] === id).map((c) => c[2]);

  it('opens from the newer copy: this device or the account', async () => {
    localStorage.setItem(`tradeos_${PLACE}_u1`, JSON.stringify(place(200, 2000)));
    account.docs.set(PLACE, place(100, 1000));
    await open();
    expect(seen.api.place.clock).toBe(200);
    await act(async () => root.unmount());
    account.docs.set(PLACE, place(300, 3000));
    await open();
    expect(seen.api.place.clock).toBe(300);
  });

  it('opens from this device without a connection', async () => {
    localStorage.setItem(`tradeos_${PLACE}_u1`, JSON.stringify(place(200, 2000)));
    account.offline = true;
    await open();
    expect(seen.api.loading).toBe(false);
    expect(seen.api.place.clock).toBe(200);
    expect(seen.api.prefs.layout).toBe(3);
  });

  it('writes once for a run of candles, and quickly for something important', async () => {
    await open();
    for (let i = 1; i <= 20; i += 1) {
      seen.api.savePlace({ symbol: 'BTCUSDT', clock: i });
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    }
    expect(writes(PLACE)).toHaveLength(0);
    seen.api.savePlace({ symbol: 'BTCUSDT', clock: 21 }, true);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(writes(PLACE).map((d) => d.clock)).toEqual([21]);
  });

  it('sends what is waiting when the user leaves', async () => {
    await open();
    seen.api.savePlace({ symbol: 'BTCUSDT', clock: 5 });
    act(() => seen.api.setPrefs({ speed: 5 }));
    await act(async () => root.unmount());
    root = null;
    expect(writes(PLACE).map((d) => d.clock)).toEqual([5]);
    expect(writes('backtestReplayPrefs')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(`tradeos_${PLACE}_u1`)).clock).toBe(5);
  });
});
