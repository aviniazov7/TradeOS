// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isInDollars, safePnl, signedTradeR } from '../utils/calculations';

// The database is a list in memory. The rates come through the real service, from a server that is made up here.
const db = vi.hoisted(() => ({ docs: [], listener: null, added: [], updated: [] }));
vi.mock('../services/firestoreService', () => ({
  seedUserCollection: () => ({ data: db.docs, loading: false }),
  subscribeToUserCollection: (uid, name, options, onData) => { db.listener = onData; return () => {}; },
  addToUserCollection: async (uid, name, doc) => { db.added.push(doc); },
  addToUserCollectionBulk: async (uid, name, docs) => { db.added.push(...docs); return docs.length; },
  updateUserDocument: async (uid, name, id, doc) => { db.updated.push([id, doc]); },
  deleteUserDocument: async () => {},
  timestamp: () => 'now',
  dateToTimestamp: (date) => date,
  unsetField: () => undefined,
}));
vi.mock('../services/tradeImageService', () => ({ deleteTradeImages: async () => {} }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));

const old = (id, pair, currency, entryPrice, stopLoss, exitPrice, more = {}) => {
  const pnl = (exitPrice - entryPrice) * 100000 * 0.1;
  return {
    id, journalId: 'j1', pair, assetClass: 'futures_cme', direction: 'long', status: 'closed', result: 'win', quantity: 0.1, fees: 0,
    entryPrice, stopLoss, originalStopLoss: stopLoss, exitPrice, pnl, netPnl: pnl,
    contract: { symbol: pair, pointValue: 100000, contracts: 0.1, tickSize: 0.001, currency },
    entryDate: new Date('2026-12-21T08:00:00Z'), exitDate: new Date('2026-12-21T10:00:00Z'), ...more,
  };
};
const yen = () => old('a', 'USDJPY', 'JPY', 150, 149, 152);
const cross = (more) => old('b', 'EURJPY', 'JPY', 163, 162, 165, more);

let server;
let trades;
let api;
let unmount;

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  vi.resetModules();
  Object.assign(db, { docs: [], listener: null, added: [], updated: [] });
  server = { asked: [], ok: true, rates: { JPY: { '2026-12-21': 0.00625 } } };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    server.asked.push(new URL(url).pathname + new URL(url).search);
    return server.ok ? Response.json({ year: 2026, rates: server.rates }) : new Response('{}', { status: 502 });
  }));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.unstubAllGlobals();
});

async function mount(docs) {
  db.docs = docs;
  const { useTrades } = await import('./useTrades');
  function Screen({ report }) {
    const found = useTrades('j1');
    useEffect(() => { report(found); });
    return null;
  }
  const report = (found) => { trades = found.trades; api = found; };
  const root = createRoot(document.createElement('div'));
  await act(async () => { root.render(<Screen report={report} />); });
  await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
  unmount = () => act(async () => { root.unmount(); });
}

describe('old trades that are not in dollars', () => {
  it('reach every screen in dollars, and a pair with the dollar asks for no rate', async () => {
    await mount([yen(), { id: 'c', journalId: 'j1', pair: 'BTCUSDT', netPnl: 5, pnl: 5 }]);
    expect(trades.map(safePnl).map((v) => Number(v.toFixed(2)))).toEqual([131.58, 5]);
    expect(signedTradeR(trades[0])).toBeCloseTo(2, 6);
    expect(server.asked).toEqual([]);
  });

  it('a cross is turned when the rates of its year arrive, once for all of them', async () => {
    await mount([cross(), cross({ id: 'd' })]);
    expect(server.asked).toEqual(['/fx/usd?year=2026']);
    expect(trades.map(safePnl)).toEqual([125, 125]);
    // The list from the database is as it was.
    expect(db.docs[0].netPnl).toBe(20000);
  });

  it('stays in yen when there is no answer, and a refresh of the page tries again', async () => {
    server.ok = false;
    await mount([cross()]);
    expect(isInDollars(trades[0])).toBe(false);
    expect(safePnl(trades[0])).toBe(0);
    server.ok = true;
    await act(async () => { await (await import('../utils/pageRefresh')).refreshData(); });
    expect(safePnl(trades[0])).toBe(125);
  });
});

describe('a trade that is saved', () => {
  const draft = (trade) => {
    const { id, pnl, netPnl, result, ...rest } = trade;
    expect([id, pnl, netPnl, result]).toHaveLength(4);
    return { ...rest, contract: { symbol: rest.pair, pointValue: 100000, contracts: 0.1, tickSize: 0.001 }, fees: 1 };
  };

  it('waits for its rate and is stored in dollars, one or many', async () => {
    await mount([]);
    await act(async () => { await api.addTrade(draft(cross())); });
    await act(async () => { await api.addTradesBulk([draft(yen()), draft(cross())]); });
    expect(db.added.map((doc) => Number(doc.netPnl.toFixed(2)))).toEqual([124, 130.58, 124]);
    expect(db.added[0].contract).toMatchObject({ currency: 'USD', quote: 'JPY', usdRate: 0.00625 });
    expect(server.asked).toHaveLength(1);
  });

  it('is stored in its own currency when there is no rate, and says which', async () => {
    server.ok = false;
    await mount([]);
    await act(async () => { await api.addTrade(draft(cross())); });
    expect(db.added[0].contract).toMatchObject({ currency: 'JPY', costs: 'USD', pointValue: 100000 });
  });

  it('is stored in dollars when it is changed', async () => {
    await mount([yen()]);
    await act(async () => { await api.updateTrade('a', { ...trades[0], notes: 'x' }); });
    const [[id, doc]] = db.updated;
    expect(id).toBe('a');
    expect(doc.netPnl).toBeCloseTo(131.5789, 4);
    expect(doc.positionSize).toBeCloseTo(10000, 4);
    expect(doc.contract).toMatchObject({ currency: 'USD', quote: 'JPY' });
  });
});
