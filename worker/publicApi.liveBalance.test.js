import { describe, expect, it, vi } from 'vitest';
import { handlePublicApi } from './publicApi.js';
import { handleMcp } from './mcp.js';
import { memoryFirestore } from './memoryFirestore.js';

const PROJECT = 'p';
const UID = 'user1';

function seed() {
  const db = memoryFirestore(PROJECT);
  db.put('users/user1/journals/bybit', {
    name: { stringValue: 'Bybit' },
    exchange: { stringValue: 'bybit' },
    initialBalance: { integerValue: '0' },
  });
  db.put('users/user1/journals/manual', {
    name: { stringValue: 'FTMO' },
    exchange: { stringValue: 'Vantage' },
    initialBalance: { integerValue: '10000' },
  });
  const closed = (id, journalId, net) => db.put(`users/user1/trades/${id}`, {
    journalId: { stringValue: journalId },
    pair: { stringValue: 'BTCUSDT' },
    direction: { stringValue: 'long' },
    status: { stringValue: 'closed' },
    result: { stringValue: net >= 0 ? 'win' : 'loss' },
    entryPrice: { doubleValue: 100 },
    exitPrice: { doubleValue: net >= 0 ? 110 : 90 },
    quantity: { doubleValue: 1 },
    pnl: { doubleValue: net },
    netPnl: { doubleValue: net },
    entryDate: { timestampValue: '2026-06-01T10:00:00.000Z' },
    exitDate: { timestampValue: '2026-06-01T12:00:00.000Z' },
  });
  closed('t1', 'bybit', -700);
  closed('t2', 'bybit', 79.26);
  closed('t3', 'manual', 117.95);
  return db;
}

function deps(db, liveBalance) {
  return {
    projectId: PROJECT,
    cors: { 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' },
    fetchFn: db.fetchFn,
    verifyFirebaseToken: async (token) => (token === 'firebase-good' ? UID : null),
    getAdminToken: async () => 'admin',
    rateLimit: async () => ({ count: 1 }),
    now: () => new Date('2026-06-15T12:00:00.000Z'),
    allowOrigin: () => true,
    ...(liveBalance ? { liveBalance } : {}),
  };
}

async function stats(db, journalId, liveBalance) {
  const req = new Request(`https://trade-os.example/api/v1/stats?journalId=${journalId}`, {
    headers: { Authorization: 'Bearer firebase-good' },
  });
  const res = await handlePublicApi(req, {}, deps(db, liveBalance));
  expect(res.status).toBe(200);
  return res.json();
}

describe('GET /api/v1/stats live wallet', () => {
  it('reports the exchange wallet as the current balance of a linked journal', async () => {
    const db = seed();
    const liveBalance = vi.fn(async () => ({ balance: 1419.96, equity: 1430.5 }));
    const body = await stats(db, 'bybit', liveBalance);
    expect(liveBalance).toHaveBeenCalledWith(UID, 'bybit');
    expect(body.balanceSource).toBe('exchange');
    expect(body.liveBalance).toBe(1419.96);
    expect(body.liveEquity).toBe(1430.5);
    expect(body.currentBalance).toBeCloseTo(1419.96);
    expect(body.totalPnl).toBeCloseTo(-620.74);
    expect(body.initialBalance).toBe(0);
    expect(body.liveBalanceError).toBeUndefined();
  });

  it('keeps the journal balance when the exchange is not read', async () => {
    const db = seed();
    const liveBalance = vi.fn(async () => null);
    const body = await stats(db, 'manual', liveBalance);
    expect(liveBalance).toHaveBeenCalledWith(UID, 'Vantage');
    expect(body).toMatchObject({ balanceSource: 'journal', liveBalance: null, liveEquity: null });
    expect(body.currentBalance).toBeCloseTo(10117.95);
    expect(body.liveBalanceError).toBeUndefined();
  });

  it('falls back to the journal balance and says why when the wallet read fails', async () => {
    const db = seed();
    const limited = await stats(db, 'bybit', vi.fn(async () => ({ error: 'rate_limited' })));
    expect(limited).toMatchObject({ balanceSource: 'journal', liveBalance: null, liveBalanceError: 'rate_limited' });
    expect(limited.currentBalance).toBeCloseTo(-620.74);

    const thrown = await stats(db, 'bybit', vi.fn(async () => { throw new Error('boom'); }));
    expect(thrown).toMatchObject({ balanceSource: 'journal', liveBalanceError: 'exchange_error' });
  });

  it('does not read a wallet for a backtest journal', async () => {
    const db = seed();
    db.put('users/user1/backtestJournals/bt1', { name: { stringValue: 'BTC backtest' } });
    const liveBalance = vi.fn(async () => ({ balance: 1, equity: null }));
    const body = await stats(db, 'bt1', liveBalance);
    expect(body.type).toBe('backtest');
    expect(liveBalance).not.toHaveBeenCalled();
    expect(body.liveBalance).toBeUndefined();
  });

  it('returns the wallet through the MCP get_stats tool', async () => {
    const db = seed();
    const liveBalance = vi.fn(async () => ({ balance: 1419.96, equity: null }));
    const req = new Request('https://trade-os.example/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer firebase-good',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'get_stats', arguments: { journal: 'Bybit' } },
      }),
    });
    const res = await handleMcp(req, deps(db, liveBalance));
    const rpc = await res.json();
    const body = JSON.parse(rpc.result.content[0].text);
    expect(body).toMatchObject({ balanceSource: 'exchange', liveBalance: 1419.96 });
    expect(body.currentBalance).toBeCloseTo(1419.96);
  });
});
