// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useExchangeImport } from './useExchangeImport';

const journal = vi.hoisted(() => ({ trades: [], updateTrade: null, user: { uid: 'u1' } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: journal.user }) }));
vi.mock('./useTrades', () => ({
  useTrades: () => ({ trades: journal.trades, updateTrade: journal.updateTrade }),
}));
vi.mock('../services/firestoreService', () => ({
  addToUserCollection: vi.fn(async () => 'new'), timestamp: () => 0, dateToTimestamp: (d) => d,
}));

const row = {
  pair: 'BTCUSDT', direction: 'long', entryPrice: 100, exitPrice: 110, quantity: 2, fees: 0,
  pnlFromExchange: 20, externalId: 'x1', source: 'bybit',
  entryDate: '2026-01-01T10:00:00Z', exitDate: '2026-01-01T12:00:00Z',
};
const stored = (over = {}) => ({
  id: 't1', status: 'closed', pair: 'BTCUSDT', direction: 'long', entryPrice: 100, exitPrice: 110,
  quantity: 2, externalId: 'x1', source: 'bybit', pnlFromExchange: 20, fees: 0, ...over,
});

let view = null;

/** Syncs the row onto the given trade. Returns what was written over it. */
async function sync(trade) {
  journal.trades = [trade];
  const api = { importTrade: null };
  function Probe({ onReady }) {
    onReady(useExchangeImport('j1'));
    return null;
  }
  const el = document.createElement('div');
  const root = createRoot(el);
  await act(async () => { root.render(<Probe onReady={(hook) => { api.importTrade = hook.importTrade; }} />); });
  view = () => act(async () => { root.unmount(); });
  await act(async () => { await api.importTrade(row); });
  expect(journal.updateTrade).toHaveBeenCalledTimes(1);
  const [id, data] = journal.updateTrade.mock.calls[0];
  expect(id).toBe('t1');
  return data;
}

describe('exchange sync over a trade that is already in the journal', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { journal.updateTrade = vi.fn(async () => {}); });
  afterEach(async () => {
    await view?.();
    view = null;
  });

  it('clears a commission and a swap typed by hand, which its own total replaces', async () => {
    const data = await sync(stored({ commission: 2, swap: -5, brokerNet: 23, netPnl: 23 }));
    expect(data).toMatchObject({ fees: 0, commission: null, swap: null, brokerNet: null });
  });

  it('writes nothing about them on any other trade', async () => {
    const data = await sync(stored({ netPnl: 20 }));
    for (const key of ['commission', 'swap', 'brokerNet']) expect(data).not.toHaveProperty(key);
  });
});
