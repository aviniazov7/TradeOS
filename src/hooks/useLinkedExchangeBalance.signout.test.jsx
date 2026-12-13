// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useLinkedExchange, useLinkedJournals } from './useLinkedExchangeBalance';

const auth = vi.hoisted(() => ({ user: { uid: 'u1' } }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock('../services/firestoreService', () => ({
  getUserSetting: vi.fn(async () => ({ bybit: { connected: true } })),
}));
vi.mock('../services/exchangeService', () => ({
  fetchExchangeBalance: vi.fn(async () => ({ balance: 1234, equity: 1300 })),
}));

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  auth.user = { uid: 'u1' };
});

function Probe({ useHook, arg, seen }) {
  const value = useHook(arg);
  useEffect(() => { seen.push(value); });
  return null;
}
async function render(useHook, arg, seen) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<Probe useHook={useHook} arg={arg} seen={seen} />); });
  // Let the async balance tick settle.
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('linked exchange balance on sign-out', () => {
  it('useLinkedExchange drops the wallet in the same render as a sign-out', async () => {
    const seen = [];
    await render(useLinkedExchange, 'bybit', seen);
    expect(seen.at(-1)).toMatchObject({ balance: 1234, equity: 1300 });
    const before = seen.length;
    auth.user = null;
    await render(useLinkedExchange, 'bybit', seen);
    expect(seen.slice(before).map((s) => s.balance)).toEqual([null]);
  });

  it('useLinkedJournals drops the balances in the same render as a sign-out', async () => {
    const journals = [{ id: 'j1', exchange: 'bybit' }];
    const seen = [];
    await render(useLinkedJournals, journals, seen);
    expect(seen.at(-1).balances).toEqual({ j1: 1234 });
    const before = seen.length;
    auth.user = null;
    await render(useLinkedJournals, journals, seen);
    expect(seen.slice(before).map((s) => s.balances)).toEqual([{}]);
  });

  it('useLinkedJournals is empty when no journal is linked', async () => {
    const seen = [];
    await render(useLinkedJournals, [{ id: 'j1', exchange: '' }], seen);
    expect(seen.at(-1)).toEqual({ balances: {}, problems: {} });
  });
});
