// @vitest-environment happy-dom
// Data hooks keep their state per key (user, wallet, market, nonce). These
// tests pin what each hook shows on mount, on a key change and on answers.
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const auth = vi.hoisted(() => ({ user: { uid: 'u1' } }));
const fs = vi.hoisted(() => ({ cache: {}, listeners: [], settingListeners: [] }));
const net = vi.hoisted(() => ({ calls: [] }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));

vi.mock('../services/firestoreService', () => ({
  seedUserCollection: (uid, name) => {
    if (!uid) return { data: [], loading: false };
    const hit = fs.cache[`${uid}/${name}`];
    return hit ? { data: hit, loading: false } : { data: [], loading: true };
  },
  subscribeToUserCollection: (uid, name, _opts, onData, onError) => {
    const l = { uid, name, onData, onError, active: true };
    fs.listeners.push(l);
    return () => { l.active = false; };
  },
  subscribeToUserSetting: (uid, docId, onData) => {
    const l = { uid, docId, onData, active: true };
    fs.settingListeners.push(l);
    return () => { l.active = false; };
  },
  setUserSetting: vi.fn(),
  addToUserCollection: vi.fn(),
  addToUserCollectionBulk: vi.fn(),
  updateUserDocument: vi.fn(),
  deleteUserDocument: vi.fn(),
  getUserDocument: vi.fn(),
  timestamp: () => 0,
  dateToTimestamp: (d) => d,
  unsetField: () => null,
}));
vi.mock('../services/tradeImageService', () => ({ deleteTradeImages: vi.fn() }));

// Each network call returns a promise the test settles by hand.
function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
vi.mock('../services/polymarketService', () => {
  const call = (kind) => (arg, opts) => {
    const d = deferred();
    net.calls.push({ kind, arg, opts, ...d });
    return d.promise;
  };
  return {
    fetchPositions: call('positions'),
    fetchActivity: call('activity'),
    fetchHolders: call('holders'),
    fetchMarkets: (opts) => call('markets')(null, opts),
  };
});

const { useTrades } = await import('./useTrades');
const { useMentalityJournals } = await import('./useMentalityJournals');
const { useUserList } = await import('./useUserList');
const { useWalletPositions } = await import('./useWalletPositions');
const { useMarketHolders, usePolymarkets } = await import('./usePolymarkets');
const { useDCA } = await import('./useDCA');
const { useProcesses } = await import('./useProcesses');
const { usePolymarketStrategies } = await import('./usePolymarketStrategies');
const { useWalletActivity } = await import('./useWalletActivity');

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
beforeEach(() => {
  auth.user = { uid: 'u1' };
  fs.cache = {};
  fs.listeners = [];
  fs.settingListeners = [];
  net.calls = [];
});
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
});

// Renders `useHook(...args)` and records every committed result.
function Probe({ useHook, args, seen }) {
  const value = useHook(...args);
  useEffect(() => { seen.push(value); });
  return null;
}
async function render(useHook, args, seen) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<Probe useHook={useHook} args={args} seen={seen} />); });
}
const live = (name) => fs.listeners.filter((l) => l.active && l.name === name);

describe('useTrades', () => {
  const trade = (id, journalId = 'j1') => ({ id, journalId });

  it('starts from the cache, then follows the listener', async () => {
    fs.cache['u1/trades'] = [trade('t1')];
    const seen = [];
    await render(useTrades, ['j1'], seen);
    expect(seen.at(-1).loading).toBe(false);
    expect(seen.at(-1).trades.map((t) => t.id)).toEqual(['t1']);
    await act(async () => { live('trades')[0].onData([trade('t1'), trade('t2'), trade('t3', 'j2')]); });
    expect(seen.at(-1).trades.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('loads until the first answer, and stops loading on a listener error', async () => {
    const seen = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(useTrades, [null], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { live('trades')[0].onError(new Error('offline')); });
    expect(seen.at(-1).loading).toBe(false);
    console.error.mockRestore();
  });

  it('clears the rows in the same render as a sign-out', async () => {
    fs.cache['u1/trades'] = [trade('t1')];
    const seen = [];
    await render(useTrades, [null], seen);
    auth.user = null;
    await render(useTrades, [null], seen);
    expect(seen.map((s) => s.trades.length)).toEqual([1, 0]);
    expect(seen.at(-1).loading).toBe(false);
    expect(live('trades')).toHaveLength(0);
  });

  it('ignores a late answer from the previous user', async () => {
    const seen = [];
    await render(useTrades, [null], seen);
    const oldListener = live('trades')[0];
    auth.user = { uid: 'u2' };
    await render(useTrades, [null], seen);
    await act(async () => { oldListener.onData([trade('stale')]); });
    expect(seen.at(-1).trades).toEqual([]);
    expect(seen.at(-1).loading).toBe(true);
  });
});

describe('useMentalityJournals', () => {
  it('keeps loading until both collections answer', async () => {
    const seen = [];
    await render(useMentalityJournals, [], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { live('morningJournals')[0].onData([{ id: 'm1' }]); });
    expect(seen.at(-1).loading).toBe(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { live('eveningJournals')[0].onError(new Error('denied')); });
    console.error.mockRestore();
    expect(seen.at(-1).loading).toBe(false);
    expect(seen.at(-1).morningEntries.map((e) => e.id)).toEqual(['m1']);
  });

  it('is not loading when both collections are cached', async () => {
    fs.cache['u1/morningJournals'] = [{ id: 'm1' }];
    fs.cache['u1/eveningJournals'] = [{ id: 'e1' }];
    const seen = [];
    await render(useMentalityJournals, [], seen);
    expect(seen.at(-1).loading).toBe(false);
    expect(seen.at(-1).eveningEntries.map((e) => e.id)).toEqual(['e1']);
  });
});

describe('useUserList', () => {
  const DEFAULTS = ['a', 'b'];

  it('merges the saved document with the defaults', async () => {
    const seen = [];
    await render(useUserList, [DEFAULTS, 'tags'], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { fs.settingListeners[0].onData({ custom: ['c'], removedDefaults: ['a'] }); });
    expect(seen.at(-1).all).toEqual(['b', 'c']);
    expect(seen.at(-1).loading).toBe(false);
  });

  it('keeps the current list while a new document id loads', async () => {
    const seen = [];
    await render(useUserList, [DEFAULTS, 'tags'], seen);
    await act(async () => { fs.settingListeners[0].onData({ custom: ['c'] }); });
    await render(useUserList, [DEFAULTS, 'mistakes'], seen);
    expect(seen.at(-1).all).toEqual(['a', 'b', 'c']);
    expect(fs.settingListeners.filter((l) => l.active).map((l) => l.docId)).toEqual(['mistakes']);
  });

  it('is empty and idle without a user', async () => {
    auth.user = null;
    const seen = [];
    await render(useUserList, [DEFAULTS, 'tags'], seen);
    expect(seen.at(-1)).toMatchObject({ all: DEFAULTS, loading: false });
    expect(fs.settingListeners).toHaveLength(0);
  });
});

describe('useWalletPositions', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ asset: `a${i}`, size: 10 - i, currentValue: 10 - i }));

  it('is idle without a wallet and loading from the first render with one', async () => {
    const seen = [];
    await render(useWalletPositions, [null], seen);
    expect(seen.at(-1)).toMatchObject({ positions: [], loading: false });
    await render(useWalletPositions, ['0xa'], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { net.calls[0].resolve(rows(2)); });
    expect(seen.at(-1).loading).toBe(false);
    expect(seen.at(-1).positions).toHaveLength(2);
  });

  it('keeps the old rows while the next wallet loads, and drops its late answer', async () => {
    const seen = [];
    await render(useWalletPositions, ['0xa'], seen);
    await act(async () => { net.calls[0].resolve(rows(2)); });
    await render(useWalletPositions, ['0xb'], seen);
    expect(seen.at(-1)).toMatchObject({ loading: true, error: '' });
    expect(seen.at(-1).positions).toHaveLength(2);
    expect(net.calls[1].arg).toBe('0xb');
    // Switch again before 0xb answers: its answer arrives late and is dropped.
    await render(useWalletPositions, ['0xc'], seen);
    expect(net.calls[1].opts.signal.aborted).toBe(true);
    await act(async () => { net.calls[1].resolve(rows(5)); });
    expect(seen.at(-1)).toMatchObject({ loading: true });
    expect(seen.at(-1).positions).toHaveLength(2);
    await act(async () => { net.calls[2].resolve(rows(1)); });
    expect(seen.at(-1)).toMatchObject({ loading: false });
    expect(seen.at(-1).positions).toHaveLength(1);
  });

  it('shows the error and stops loading when the request fails', async () => {
    const seen = [];
    await render(useWalletPositions, ['0xa'], seen);
    await act(async () => { net.calls[0].reject(new Error('down')); });
    expect(seen.at(-1)).toMatchObject({ loading: false, error: 'טעינת הפוזיציות נכשלה.' });
  });
});

describe('useMarketHolders', () => {
  it('aborts the previous market and ignores its answer', async () => {
    const seen = [];
    await render(useMarketHolders, ['c1'], seen);
    await render(useMarketHolders, ['c2'], seen);
    expect(net.calls[0].opts.signal.aborted).toBe(true);
    await act(async () => { net.calls[0].resolve([{ wallet: 'stale' }]); });
    expect(seen.at(-1)).toMatchObject({ holders: [], loading: true });
    await act(async () => { net.calls[1].resolve([{ wallet: 'w2' }]); });
    expect(seen.at(-1)).toMatchObject({ holders: [{ wallet: 'w2' }], loading: false });
  });
});

describe('usePolymarkets', () => {
  it('fetches on first use, reuses the fresh cache, and keeps rows during a refetch', async () => {
    const seen = [];
    await render(usePolymarkets, [], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { net.calls[0].resolve([{ id: 'm1' }]); });
    expect(seen.at(-1)).toMatchObject({ markets: [{ id: 'm1' }], loading: false });

    // A second mount inside the cache TTL uses the cache without a request.
    await act(async () => { root.unmount(); });
    root = null;
    const again = [];
    await render(usePolymarkets, [], again);
    expect(again.at(-1)).toMatchObject({ markets: [{ id: 'm1' }], loading: false });
    expect(net.calls).toHaveLength(1);

    await act(async () => { again.at(-1).refetch(); });
    expect(again.at(-1)).toMatchObject({ markets: [{ id: 'm1' }], loading: true, error: '' });
    expect(net.calls).toHaveLength(2);
    await act(async () => { net.calls[1].reject(new Error('down')); });
    expect(again.at(-1)).toMatchObject({ markets: [{ id: 'm1' }], loading: false, error: 'טעינת השווקים נכשלה. נסה שוב בעוד רגע.' });
  });
});

describe.each([
  ['useDCA', () => useDCA, 'dca', 'dcaPlans'],
  ['useProcesses', () => useProcesses, 'processes', 'processes'],
  ['usePolymarketStrategies', () => usePolymarketStrategies, 'polymarketStrategies', 'strategies'],
])('%s', (_name, getHook, collection, field) => {
  it('loads, follows the listener, and clears on sign-out', async () => {
    const hook = getHook();
    const seen = [];
    await render(hook, [], seen);
    expect(seen.at(-1)).toMatchObject({ [field]: [], loading: true });
    await act(async () => { live(collection)[0].onData([{ id: 'x1' }]); });
    expect(seen.at(-1)).toMatchObject({ [field]: [{ id: 'x1' }], loading: false });
    auth.user = null;
    await render(hook, [], seen);
    expect(seen.at(-1)).toMatchObject({ [field]: [], loading: false });
    expect(live(collection)).toHaveLength(0);
  });

  it('stops loading on a listener error', async () => {
    const hook = getHook();
    const seen = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(hook, [], seen);
    await act(async () => { live(collection)[0].onError(new Error('denied')); });
    console.error.mockRestore();
    expect(seen.at(-1).loading).toBe(false);
  });
});

describe('useWalletActivity', () => {
  it('stays idle while disabled and loads once enabled', async () => {
    const seen = [];
    await render(useWalletActivity, ['0xa', { enabled: false }], seen);
    expect(seen.at(-1)).toMatchObject({ activity: [], loading: false });
    expect(net.calls).toHaveLength(0);
    await render(useWalletActivity, ['0xa', { enabled: true }], seen);
    expect(seen.at(-1).loading).toBe(true);
    await act(async () => { net.calls[0].resolve([{ tx: 't1' }]); });
    expect(seen.at(-1)).toMatchObject({ activity: [{ tx: 't1' }], loading: false });
  });

  it('shows the error when the request fails', async () => {
    const seen = [];
    await render(useWalletActivity, ['0xa'], seen);
    await act(async () => { net.calls[0].reject(new Error('down')); });
    expect(seen.at(-1)).toMatchObject({ loading: false, error: 'טעינת ההיסטוריה נכשלה.' });
  });
});
