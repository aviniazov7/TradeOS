import { describe, expect, it, vi } from 'vitest';
import { handlePublicApi } from './publicApi.js';
import { decodeFields, encodeFields, sha256Hex } from './firestoreValues.js';
import { memoryFirestore } from './memoryFirestore.js';

const PROJECT = 'p';
const UID = 'user1';

function memoryDb() {
  return memoryFirestore(PROJECT);
}

function deps(db, extra = {}) {
  return {
    projectId: PROJECT,
    cors: { 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' },
    fetchFn: db.fetchFn,
    verifyFirebaseToken: async (token) => (token === 'firebase-good' ? UID : null),
    getAdminToken: async () => 'admin',
    rateLimit: async () => ({ count: 1 }),
    now: () => new Date('2026-06-15T12:00:00.000Z'),
    ...extra,
  };
}

function call(path, { method = 'GET', token = 'firebase-good', body, headers = {}, db, extra } = {}) {
  const req = new Request(`https://trade-os.example${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
    body: body == null ? undefined : JSON.stringify(body),
  });
  return handlePublicApi(req, {}, deps(db, extra));
}

const tradeBody = {
  journalId: 'j1',
  pair: 'BTCUSDT',
  direction: 'long',
  entryPrice: 100,
  exitPrice: 110,
  quantity: 2,
  stopLoss: 90,
  leverage: 10,
  fees: 1,
  riskAmount: 0,
};

describe('public API v1', () => {
  it('rejects missing and unknown credentials', async () => {
    const db = memoryDb();
    const anon = await handlePublicApi(new Request('https://x/api/v1/trades'), {}, deps(db));
    expect(anon.status).toBe(401);
    const bad = await call('/api/v1/trades', { db, token: 'nope' });
    expect(bad.status).toBe(401);
  });

  it('writes a trade with the journal derived fields and a real risk amount', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const res = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody });
    expect(res.status).toBe(201);
    const payload = await res.json();
    expect(payload.id).toBeTruthy();
    expect(payload.trade).toMatchObject({
      journalId: 'j1',
      pair: 'BTCUSDT',
      pnl: 20,
      netPnl: 19,
      result: 'win',
      positionSize: 200,
      margin: 20,
      riskAmount: 20,
      assetClass: 'crypto',
      source: 'manual',
    });
    expect(payload.trade.pnlPercent).toBe(100);
    expect(payload.trade.custom).toBeUndefined();
    const stored = [...db.docs.keys()].find((key) => key.startsWith('users/user1/trades/'));
    const fields = decodeFields(db.docs.get(stored));
    expect(fields.riskAmount).toBe(20);
    expect(fields.custom).toBeUndefined();
    expect(fields.entryDate).toBe(payload.trade.entryDate);
  });

  it('takes a commission and a swap off the P&L, and keeps them through a patch', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const { fees: _fees, ...noFees } = tradeBody;
    const created = await call('/api/v1/trades', { method: 'POST', db, body: { ...noFees, commission: 1, swap: -3 } });
    expect(created.status).toBe(201);
    const { id, trade } = await created.json();
    // $20 from the prices, $1 charged, $3 paid to the trader.
    expect(trade).toMatchObject({ pnl: 20, commission: 1, swap: -3, fees: 0, netPnl: 22 });
    const stored = () => decodeFields(db.docs.get(`users/user1/trades/${id}`));
    const patch = async (body) => (await (await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body })).json()).trade;

    expect(await patch({ exitPrice: 120 })).toMatchObject({ pnl: 40, commission: 1, swap: -3, fees: 0, netPnl: 42 });
    expect(await patch({ swap: 2 })).toMatchObject({ commission: 1, swap: 2, fees: 3, netPnl: 37 });

    // A new total alone: the parts it was made of are gone from the document.
    expect(await patch({ fees: 5 })).toMatchObject({ fees: 5, netPnl: 35 });
    expect(stored().fees).toBe(5);
    expect(stored()).not.toHaveProperty('commission');
    expect(stored()).not.toHaveProperty('swap');
    expect(await patch({ exitPrice: 110 })).toMatchObject({ pnl: 20, fees: 5, netPnl: 15 });
  });

  describe('a yen trade', () => {
    const contract = { symbol: 'USDJPY', contracts: 0.1, pointValue: 100000, tickSize: 0.001 };
    const yen = {
      journalId: 'j1', pair: 'USDJPY', assetClass: 'futures_cme', direction: 'long', entryPrice: 150, exitPrice: 152,
      stopLoss: 149, quantity: 0.1, fees: 1, contract,
    };
    const journal = () => {
      const db = memoryDb();
      db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
      return db;
    };

    it('is added in dollars, and turned again when its exit moves', async () => {
      const db = journal();
      const created = await call('/api/v1/trades', { method: 'POST', db, body: yen });
      expect(created.status).toBe(201);
      const { id, trade } = await created.json();
      // 20,000 yen at 152 yen a dollar, and a commission of one dollar.
      expect(trade.pnl).toBeCloseTo(131.5789, 4);
      expect(trade.netPnl).toBeCloseTo(130.5789, 4);
      expect(trade).toMatchObject({ fees: 1, riskAmount: 65.79, contract: { currency: 'USD', quote: 'JPY' } });

      const patch = async (body) => (await (await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body })).json()).trade;
      const moved = await patch({ exitPrice: 160 });
      expect(moved.pnl).toBeCloseTo(100000 / 160, 6);
      expect(moved.contract.usdRate).toBeCloseTo(1 / 160, 8);
      expect((await patch({ notes: 'x' })).pnl).toBeCloseTo(moved.pnl, 8);
    });

    it('from before is listed, summed and changed in dollars', async () => {
      const db = journal();
      const old = {
        ...yen, status: 'closed', result: 'win', fees: 1520, pnl: 20000, netPnl: 18480, positionSize: 1500000, margin: 1500000,
        originalStopLoss: 149, contract: { ...contract, currency: 'JPY' }, entryDate: new Date('2026-06-10T08:00:00Z'), exitDate: new Date('2026-06-10T10:00:00Z'),
      };
      db.put('users/user1/trades/old', encodeFields(old));
      const [listed] = (await (await call('/api/v1/trades?journalId=j1', { db })).json()).trades;
      expect(listed.netPnl).toBeCloseTo(18480 / 152, 6);
      expect(listed.fees).toBeCloseTo(10, 6);
      expect(listed.positionSize).toBeCloseTo(10000, 4);
      const stats = await (await call('/api/v1/stats?journalId=j1', { db })).json();
      expect(stats.totalPnl).toBeCloseTo(18480 / 152, 2);

      const { trade } = await (await call('/api/v1/trades/old', { method: 'PATCH', db, body: { notes: 'x' } })).json();
      expect(trade.netPnl).toBeCloseTo(18480 / 152, 6);
      expect(trade.fees).toBeCloseTo(10, 6);
      expect(decodeFields(db.docs.get('users/user1/trades/old')).contract).toMatchObject({ currency: 'USD', quote: 'JPY' });
    });

    it('keeps its rate through a change when the source of the rates is down', async () => {
      const db = journal();
      vi.stubGlobal('fetch', async () => new Response('busy', { status: 429 }));
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      db.put('users/user1/trades/cross', encodeFields({
        ...yen, pair: 'EURJPY', entryPrice: 163, exitPrice: 165, stopLoss: 162, originalStopLoss: 162, status: 'closed', result: 'win',
        pnl: 125, netPnl: 124, contract: { ...contract, symbol: 'EURJPY', pointValue: 625, currency: 'USD', quote: 'JPY', usdRate: 0.00625 },
        entryDate: new Date('2026-06-10T08:00:00Z'), exitDate: new Date('2026-06-10T10:00:00Z'),
      }));
      const { trade } = await (await call('/api/v1/trades/cross', { method: 'PATCH', db, body: { exitPrice: 166 } })).json();
      expect(trade).toMatchObject({ pnl: 187.5, fees: 1, netPnl: 186.5, contract: { currency: 'USD', usdRate: 0.00625 } });

      // A new trade has no rate to keep. It says so, and no dollar total counts it.
      const body = { ...yen, pair: 'EURJPY', entryPrice: 163, exitPrice: 165, stopLoss: 162, contract: { ...contract, symbol: 'EURJPY' } };
      const added = await (await call('/api/v1/trades', { method: 'POST', db, body })).json();
      expect(added.trade.contract).toMatchObject({ currency: 'JPY', costs: 'USD' });
      expect((await (await call('/api/v1/stats?journalId=j1', { db })).json()).totalPnl).toBeCloseTo(186.5, 2);
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
  });

  it('stores mistakes as an array from a string, an array, null, or a missing field', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const created = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, mistakes: 'early_exit, moved_sl' },
    });
    expect(created.status).toBe(201);
    const payload = await created.json();
    expect(payload.trade.mistakes).toEqual(['early_exit', 'moved_sl']);
    const key = `users/user1/trades/${payload.id}`;
    expect(decodeFields(db.docs.get(key)).mistakes).toEqual(['early_exit', 'moved_sl']);

    const asArray = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT', mistakes: ['fomo_entry'] },
    });
    expect((await asArray.json()).trade.mistakes).toEqual(['fomo_entry']);

    const cleared = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'SOLUSDT', mistakes: null },
    });
    expect((await cleared.json()).trade.mistakes).toEqual([]);

    const omitted = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ADAUSDT' },
    });
    expect((await omitted.json()).trade.mistakes).toBeUndefined();

    db.put(key, { ...db.docs.get(key), mistakes: { stringValue: 'revenge_trade' } });
    const patched = await call(`/api/v1/trades/${payload.id}`, { method: 'PATCH', db, body: { fees: 2 } });
    expect(patched.status).toBe(200);
    const updated = await patched.json();
    expect(updated.trade.mistakes).toEqual(['revenge_trade']);
    expect(updated.trade.fees).toBe(2);
    expect(decodeFields(db.docs.get(key)).mistakes).toEqual(['revenge_trade']);

    const bad = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'XRPUSDT', mistakes: { key: 'nope' } },
    });
    expect(bad.status).toBe(400);
  });

  it('replays an Idempotency-Key instead of writing a second trade', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const first = await call('/api/v1/trades', {
      method: 'POST', db, body: tradeBody, headers: { 'Idempotency-Key': 'agent-retry-1' },
    });
    const second = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT' }, headers: { 'Idempotency-Key': 'agent-retry-1' },
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const a = await first.json();
    const b = await second.json();
    expect(b.idempotentReplay).toBe(true);
    expect(b.id).toBe(a.id);
    expect(b.trade.pair).toBe('BTCUSDT');
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'))).toHaveLength(1);
  });

  it('returns the original trade when marking the idempotency key done fails, including after 60s', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const inner = db.fetchFn;
    const fetchFn = async (url, init = {}) => {
      if ((init.method || 'GET') === 'PATCH' && String(url).includes('/apiIdempotency/')) {
        return { status: 500, ok: false, json: async () => ({}), text: async () => '' };
      }
      return inner(url, init);
    };
    let clock = new Date('2026-06-15T12:00:00.000Z');
    const extra = { now: () => clock, fetchFn };
    const headers = { 'Idempotency-Key': 'agent-retry-patch' };
    const trades = () => [...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'));

    const first = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody, headers, extra });
    expect(first.status).toBe(201);
    const created = await first.json();
    expect(trades()).toEqual([`users/user1/trades/${created.id}`]);
    const idemKey = [...db.docs.keys()].find((key) => key.startsWith('users/user1/apiIdempotency/'));
    expect(decodeFields(db.docs.get(idemKey))).toMatchObject({ status: 'pending', tradeId: created.id });

    const retry = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT' }, headers, extra,
    });
    expect(retry.status).toBe(200);
    const replay = await retry.json();
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.id).toBe(created.id);
    expect(replay.trade.pair).toBe('BTCUSDT');
    expect(trades()).toHaveLength(1);

    clock = new Date(clock.getTime() + 61_000);
    const later = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'SOLUSDT' }, headers, extra,
    });
    expect(later.status).toBe(200);
    const again = await later.json();
    expect(again.id).toBe(created.id);
    expect(again.idempotentReplay).toBe(true);
    expect(again.trade.pair).toBe('BTCUSDT');
    expect(trades()).toEqual([`users/user1/trades/${created.id}`]);
    expect([...db.docs.keys()].find((key) => key.startsWith('users/user1/apiIdempotency/'))).toBe(idemKey);
    expect(decodeFields(db.docs.get(idemKey)).tradeId).toBe(created.id);
  });

  it('reuses a stale pending trade id instead of allocating a second trade', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const idemId = await sha256Hex('user1:agent-stale-1');
    const tradeId = 'reserved-trade-1';
    db.put(`users/user1/apiIdempotency/${idemId}`, {
      status: { stringValue: 'pending' },
      createdAt: { timestampValue: '2026-06-15T11:00:00.000Z' },
      tradeId: { stringValue: tradeId },
    });
    let clock = new Date('2026-06-15T12:00:00.000Z');
    const extra = { now: () => clock };
    const headers = { 'Idempotency-Key': 'agent-stale-1' };
    const first = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody, headers, extra });
    expect(first.status).toBe(201);
    expect((await first.json()).id).toBe(tradeId);
    clock = new Date(clock.getTime() + 61_000);
    const second = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT' }, headers, extra,
    });
    expect(second.status).toBe(200);
    expect((await second.json()).id).toBe(tradeId);
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'))).toEqual([
      `users/user1/trades/${tradeId}`,
    ]);
  });

  it('does not replace a pending key that has no reserved trade id', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const idemId = await sha256Hex('user1:agent-legacy-1');
    db.put(`users/user1/apiIdempotency/${idemId}`, {
      status: { stringValue: 'pending' },
      createdAt: { timestampValue: '2026-06-15T11:00:00.000Z' },
    });
    db.put('users/user1/trades/already-written', {
      journalId: { stringValue: 'j1' }, pair: { stringValue: 'BTCUSDT' },
    });
    const res = await call('/api/v1/trades', {
      method: 'POST',
      db,
      body: tradeBody,
      headers: { 'Idempotency-Key': 'agent-legacy-1' },
      extra: { now: () => new Date('2026-06-15T12:05:00.000Z') },
    });
    expect(res.status).toBe(409);
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'))).toEqual([
      'users/user1/trades/already-written',
    ]);
    expect(db.docs.has(`users/user1/apiIdempotency/${idemId}`)).toBe(true);
  });

  it('ignores pnlFromExchange and computes pnl from prices', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const res = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pnlFromExchange: -999 },
    });
    expect(res.status).toBe(201);
    const payload = await res.json();
    expect(payload.trade.pnl).toBe(20);
    expect(payload.trade.netPnl).toBe(19);
    expect(payload.trade.pnlFromExchange).toBeUndefined();
    const storedKey = [...db.docs.keys()].find((key) => key.startsWith('users/user1/trades/'));
    const stored = decodeFields(db.docs.get(storedKey));
    expect(stored.pnl).toBe(20);
    expect(stored.pnlFromExchange).toBeUndefined();

    const invalid = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT', pnlFromExchange: 'nope' },
    });
    expect(invalid.status).toBe(201);
    expect((await invalid.json()).trade.pnl).toBe(20);
  });

  it('lists trades newest first, with a stable cursor and an ascending option', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { name: { stringValue: 'Main' }, exchange: { stringValue: 'MEXC' } });
    const row = (id, entryDate, extra = {}) => db.put(`users/user1/trades/${id}`, {
      journalId: { stringValue: 'j1' }, pair: { stringValue: 'BTCUSDT' }, direction: { stringValue: 'long' },
      status: { stringValue: 'closed' }, entryDate: { timestampValue: entryDate },
      ...extra,
    });
    row('a', '2026-06-02T00:00:00.000Z');
    row('m', '2026-06-02T00:00:00.000Z');
    row('b', '2026-06-01T00:00:00.000Z', { pair: { stringValue: 'ETHUSDT' }, direction: { stringValue: 'short' } });
    db.put('users/user1/trades/c', {
      journalId: { stringValue: 'other' }, pair: { stringValue: 'BTCUSDT' }, direction: { stringValue: 'long' },
      status: { stringValue: 'closed' }, entryDate: { timestampValue: '2026-06-03T00:00:00.000Z' },
    });
    db.put('users/user1/trades/nodate', {
      journalId: { stringValue: 'j1' }, pair: { stringValue: 'BTCUSDT' }, direction: { stringValue: 'long' },
      status: { stringValue: 'closed' },
    });

    const res = await call('/api/v1/trades?journalId=j1&status=closed&limit=1', { db });
    expect(res.status).toBe(200);
    const page = await res.json();
    expect(page.trades.map((t) => t.id)).toEqual(['m']);
    expect(page.nextCursor).toBeTruthy();
    const firstQuery = JSON.parse(db.fetchFn.mock.calls.find((c) => String(c[0]).includes(':runQuery'))[1].body).structuredQuery;
    expect(firstQuery.orderBy).toEqual([
      { field: { fieldPath: 'entryDate' }, direction: 'DESCENDING' },
      { field: { fieldPath: '__name__' }, direction: 'DESCENDING' },
    ]);

    const next = await call(`/api/v1/trades?journalId=j1&status=closed&limit=1&cursor=${encodeURIComponent(page.nextCursor)}`, { db });
    const second = await next.json();
    expect(second.trades.map((t) => t.id)).toEqual(['a']);
    const resume = JSON.parse(db.fetchFn.mock.calls.filter((c) => String(c[0]).includes(':runQuery')).at(-1)[1].body).structuredQuery;
    expect(resume.startAt).toEqual({
      values: [
        { timestampValue: '2026-06-02T00:00:00.000Z' },
        { referenceValue: 'projects/p/databases/(default)/documents/users/user1/trades/m' },
      ],
      before: false,
    });
    const last = await call(`/api/v1/trades?journalId=j1&status=closed&limit=10&cursor=${encodeURIComponent(second.nextCursor)}`, { db });
    const tail = await last.json();
    expect(tail.trades.map((t) => t.id)).toEqual(['b']);
    expect(tail.nextCursor).toBeNull();

    const asc = await call('/api/v1/trades?journalId=j1&status=closed&order=asc&limit=10', { db });
    expect((await asc.json()).trades.map((t) => t.id)).toEqual(['b', 'a', 'm']);
    const flipped = await call(`/api/v1/trades?journalId=j1&status=closed&order=asc&cursor=${encodeURIComponent(page.nextCursor)}`, { db });
    expect(flipped.status).toBe(400);
    const badOrder = await call('/api/v1/trades?order=newest', { db });
    expect(badOrder.status).toBe(400);
  });

  it('computes stats from the account balance and derived risk', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { integerValue: '1000' } });
    const closed = (id, pair, net, size) => db.put(`users/user1/trades/${id}`, {
      journalId: { stringValue: 'j1' },
      pair: { stringValue: pair },
      direction: { stringValue: 'long' },
      status: { stringValue: 'closed' },
      result: { stringValue: net >= 0 ? 'win' : 'loss' },
      entryPrice: { doubleValue: 100 },
      exitPrice: { doubleValue: net >= 0 ? 110 : 90 },
      quantity: { doubleValue: size / 100 },
      positionSize: { doubleValue: size },
      stopLoss: { doubleValue: 90 },
      originalStopLoss: { doubleValue: 90 },
      riskAmount: { doubleValue: 0 },
      leverage: { doubleValue: 10 },
      fees: { doubleValue: 0 },
      pnl: { doubleValue: net },
      netPnl: { doubleValue: net },
      entryDate: { timestampValue: '2026-06-01T10:00:00.000Z' },
      exitDate: { timestampValue: '2026-06-01T12:00:00.000Z' },
    });
    closed('w', 'BTCUSDT', 20, 200);
    closed('l', 'ETHUSDT', -50, 500);
    const res = await call('/api/v1/stats?journalId=j1', { db });
    expect(res.status).toBe(200);
    const statsQuery = JSON.parse(db.fetchFn.mock.calls.find((c) => String(c[0]).includes(':runQuery'))[1].body).structuredQuery;
    expect(statsQuery.orderBy).toEqual([{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }]);
    const stats = await res.json();
    expect(stats.totalPnl).toBe(-30);
    expect(stats.startBalance).toBe(1000);
    expect(stats.currentBalance).toBe(970);
    expect(stats.returnPercent).toBeCloseTo(-3);
    expect(stats.riskAmount).toBe(70);
    expect(stats.counts).toMatchObject({ wins: 1, losses: 1, breakeven: 0, closed: 2 });
    expect(stats.profitFactor).toBeCloseTo(0.4);
    expect(stats.expectancy).toBe(-15);
    expect(stats.avgR).toBeCloseTo(0);
    expect(stats.maxDrawdown).toBeGreaterThan(0);
  });

  it('does not report a return percent for a dust opening balance', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1e-8 } });
    db.put('users/user1/trades/a', {
      journalId: { stringValue: 'j1' },
      pair: { stringValue: 'DOGEUSDT' },
      direction: { stringValue: 'long' },
      status: { stringValue: 'closed' },
      result: { stringValue: 'loss' },
      netPnl: { doubleValue: -11.2239 },
      pnl: { doubleValue: -11.2239 },
      entryDate: { timestampValue: '2026-10-16T00:00:00.000Z' },
      exitDate: { timestampValue: '2026-10-16T01:00:00.000Z' },
    });
    const res = await call('/api/v1/stats?journalId=j1', { db });
    expect(res.status).toBe(200);
    const stats = await res.json();
    expect(stats.totalPnl).toBeCloseTo(-11.2239, 4);
    expect(stats.returnPercent).toBeNull();
  });

  it('mints a key once, accepts it on the API, and rejects it after revoke', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    db.put('users/user1/trades/a', {
      journalId: { stringValue: 'j1' }, pair: { stringValue: 'BTCUSDT' }, status: { stringValue: 'open' },
      direction: { stringValue: 'long' }, entryDate: { timestampValue: '2026-06-01T00:00:00.000Z' },
    });
    const minted = await call('/api/v1/keys', { method: 'POST', db, body: { name: 'Agent' } });
    expect(minted.status).toBe(201);
    const key = await minted.json();
    expect(key.key.startsWith('tos_')).toBe(true);
    expect(key.prefix).toBe(key.key.slice(0, 12));
    const listed = await call('/api/v1/trades?journalId=j1', { db, token: key.key });
    expect(listed.status).toBe(200);
    expect((await listed.json()).trades).toHaveLength(1);
    const again = await call('/api/v1/keys', { method: 'POST', db, token: key.key, body: {} });
    expect(again.status).toBe(403);
    const revoked = await call(`/api/v1/keys/${key.id}`, { method: 'DELETE', db });
    expect(revoked.status).toBe(200);
    const after = await call('/api/v1/trades?journalId=j1', { db, token: key.key });
    expect(after.status).toBe(401);
  });

  it('opens nothing for a key of the MetaTrader connection, which was taken out', async () => {
    const db = memoryDb();
    const key = `tosmt5_${'a'.repeat(43)}`;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    db.put(`apiKeyIndex/${hash}`, { uid: { stringValue: 'user1' }, keyId: { stringValue: 'k1' } });
    db.put('users/user1/apiKeys/k1', { name: { stringValue: 'MetaTrader 5' }, scope: { stringValue: 'mt5' }, revokedAt: { nullValue: null } });
    expect((await call('/api/v1/trades', { db, token: key })).status).toBe(401);
    expect((await call('/api/v1/mt5/positions', { method: 'POST', db, token: key, body: {} })).status).toBe(401);
    // Also for the owner, there is no such address any more.
    for (const method of ['GET', 'POST']) expect([404, 405]).toContain((await call('/api/v1/mt5/connections', { method, db, body: method === 'POST' ? {} : undefined })).status);
  });

  it('lists the caller\'s journals and selects one by id or name', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j-bybit', {
      name: { stringValue: 'Bybit' }, exchange: { stringValue: 'bybit' },
      assetClass: { stringValue: 'crypto' }, currency: { stringValue: 'USDT' },
      initialBalance: { doubleValue: 500 }, archived: { booleanValue: false },
    });
    db.put('users/user1/journals/mexc', {
      name: { stringValue: 'MEXC' }, exchange: { stringValue: 'MEXC' },
      assetClass: { stringValue: 'crypto' }, currency: { stringValue: 'USDT' },
      initialBalance: { doubleValue: 1000 }, starred: { booleanValue: true },
    });
    db.put('users/user1/journals/also', {
      name: { stringValue: 'MEXC' }, exchange: { stringValue: 'mexc' }, initialBalance: { doubleValue: 1 },
    });
    db.put('users/user2/journals/theirs', {
      name: { stringValue: 'Theirs' }, exchange: { stringValue: 'MEXC' }, initialBalance: { doubleValue: 9 },
    });
    db.put('users/user1/trades/on-mexc', {
      journalId: { stringValue: 'mexc' }, pair: { stringValue: 'BTCUSDT' }, direction: { stringValue: 'long' },
      status: { stringValue: 'closed' }, entryDate: { timestampValue: '2026-06-02T00:00:00.000Z' },
      netPnl: { doubleValue: 10 },
    });
    db.put('users/user1/trades/on-bybit', {
      journalId: { stringValue: 'j-bybit' }, pair: { stringValue: 'ETHUSDT' }, direction: { stringValue: 'short' },
      status: { stringValue: 'closed' }, entryDate: { timestampValue: '2026-06-03T00:00:00.000Z' },
      netPnl: { doubleValue: 4 },
    });

    const listed = await call('/api/v1/journals', { db });
    expect(listed.status).toBe(200);
    const journals = await listed.json();
    expect(journals.journals.map((j) => ({ id: j.id, name: j.name, exchange: j.exchange }))).toEqual([
      { id: 'mexc', name: 'MEXC', exchange: 'MEXC' },
      { id: 'j-bybit', name: 'Bybit', exchange: 'bybit' },
      { id: 'also', name: 'MEXC', exchange: 'mexc' },
    ]);
    expect(journals.journals[0]).toMatchObject({ starred: true, initialBalance: 1000, assetClass: 'crypto' });
    expect(JSON.stringify(journals)).not.toContain('user2');

    const missing = { ...tradeBody };
    delete missing.journalId;
    const rejected = await call('/api/v1/trades', { method: 'POST', db, body: missing });
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error).toMatch(/journalId/);
    const statsMissing = await call('/api/v1/stats', { db });
    expect(statsMissing.status).toBe(400);
    expect((await statsMissing.json()).error).toMatch(/journalId/);

    const byName = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...missing, journal: '  BYBIT ' },
    });
    expect(byName.status).toBe(201);
    expect((await byName.json()).trade.journalId).toBe('j-bybit');

    const byIdAlias = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...missing, journal: 'mexc' },
    });
    expect(byIdAlias.status).toBe(201);
    expect((await byIdAlias.json()).trade.journalId).toBe('mexc');

    const ambiguous = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...missing, journal: 'MEXC' },
    });
    expect(ambiguous.status).toBe(409);
    const mismatch = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, journalId: 'j-bybit', journal: 'not-bybit' },
    });
    expect(mismatch.status).toBe(400);
    const foreign = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, journalId: 'theirs' },
    });
    expect(foreign.status).toBe(404);

    const all = await call('/api/v1/trades?limit=10', { db });
    const allIds = (await all.json()).trades.map((t) => t.id);
    expect(allIds).toEqual(expect.arrayContaining(['on-mexc', 'on-bybit']));
    const onlyBybit = await call('/api/v1/trades?journal=Bybit&limit=10', { db });
    expect((await onlyBybit.json()).trades.every((t) => t.journalId === 'j-bybit')).toBe(true);
    const unknownJournal = await call('/api/v1/trades?journalId=theirs', { db });
    expect(unknownJournal.status).toBe(404);

    const namedStats = await call('/api/v1/stats?journal=bybit', { db });
    expect(namedStats.status).toBe(200);
    expect((await namedStats.json()).journalId).toBe('j-bybit');
  });

  it('deletes a trade the key owns and drops it from stats', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { name: { stringValue: 'MEXC' }, exchange: { stringValue: 'MEXC' }, initialBalance: { doubleValue: 1000 } });
    db.put('users/user2/trades/secret', {
      journalId: { stringValue: 'x' }, pair: { stringValue: 'BTCUSDT' }, netPnl: { doubleValue: 999 },
    });
    const first = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody });
    const second = await call('/api/v1/trades', { method: 'POST', db, body: { ...tradeBody, pair: 'ETHUSDT' } });
    const id = (await first.json()).id;
    const keep = (await second.json()).id;
    db.put(`users/user1/tradeImages/${id}_0`, { tradeId: { stringValue: id } });
    db.put(`users/user1/tradeImages/${id}_1`, { tradeId: { stringValue: id } });
    db.put('users/user1/tradeImages/keep_0', { tradeId: { stringValue: 'keep' } });

    const before = await call('/api/v1/stats?journalId=j1', { db });
    expect((await before.json()).totalPnl).toBe(38);

    const gone = await call(`/api/v1/trades/${id}`, { method: 'DELETE', db });
    expect(gone.status).toBe(200);
    expect(await gone.json()).toEqual({ id, deleted: true });
    expect(db.docs.has(`users/user1/trades/${id}`)).toBe(false);
    expect(db.docs.has(`users/user1/tradeImages/${id}_0`)).toBe(false);
    expect(db.docs.has(`users/user1/tradeImages/${id}_1`)).toBe(false);
    expect(db.docs.has('users/user1/tradeImages/keep_0')).toBe(true);
    expect(db.docs.has('users/user2/trades/secret')).toBe(true);
    expect(db.docs.has(`users/user1/trades/${keep}`)).toBe(true);

    const after = await call('/api/v1/stats?journal=MEXC', { db });
    const stats = await after.json();
    expect(stats.totalPnl).toBe(19);
    expect(stats.currentBalance).toBe(1019);
    expect(stats.counts.closed).toBe(1);
    const still = await call('/api/v1/trades?journalId=j1&limit=10', { db });
    expect((await still.json()).trades.map((t) => t.id)).toEqual([keep]);

    const again = await call(`/api/v1/trades/${id}`, { method: 'DELETE', db });
    expect(again.status).toBe(404);
    const foreign = await call('/api/v1/trades/secret', { method: 'DELETE', db });
    expect(foreign.status).toBe(404);
    expect(db.docs.has('users/user2/trades/secret')).toBe(true);
    const bad = await call(`/api/v1/trades/${'a'.repeat(129)}`, { method: 'DELETE', db });
    expect(bad.status).toBe(400);
    const collection = await call('/api/v1/trades', { method: 'DELETE', db });
    expect(collection.status).toBe(405);
  });

  it('patches one trade and recomputes derived fields without moving createdAt', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const created = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody });
    const id = (await created.json()).id;
    const before = decodeFields(db.docs.get(`users/user1/trades/${id}`));
    const clock = new Date('2026-06-16T08:00:00.000Z');
    const extra = { now: () => clock };

    const notes = await call(`/api/v1/trades/${id}`, {
      method: 'PATCH', db, body: { notes: 'scaled out' }, extra,
    });
    expect(notes.status).toBe(200);
    const noted = await notes.json();
    expect(noted.trade).toMatchObject({
      id, pair: 'BTCUSDT', notes: 'scaled out', pnl: 20, netPnl: 19, result: 'win', fees: 1,
    });
    expect(noted.trade.createdAt).toBe(before.createdAt);
    expect(noted.trade.entryDate).toBe(before.entryDate);
    expect(noted.trade.updatedAt).toBe('2026-06-16T08:00:00.000Z');

    const repriced = await call(`/api/v1/trades/${id}`, {
      method: 'PATCH', db, body: { exitPrice: 90, entryDate: '2026-01-02T00:00:00.000Z' }, extra,
    });
    expect(repriced.status).toBe(200);
    const trade = (await repriced.json()).trade;
    expect(trade).toMatchObject({
      exitPrice: 90, pnl: -20, netPnl: -21, result: 'loss', pair: 'BTCUSDT', notes: 'scaled out',
    });
    expect(trade.createdAt).toBe(before.createdAt);
    expect(trade.entryDate).toBe('2026-01-02T00:00:00.000Z');
    expect(trade.updatedAt).toBe('2026-06-16T08:00:00.000Z');
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'))).toEqual([
      `users/user1/trades/${id}`,
    ]);

    const stats = await call('/api/v1/stats?journalId=j1', { db });
    expect((await stats.json()).totalPnl).toBe(-21);
  });

  it('rejects a bad patch and does not reveal or change another user\'s trade', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    db.put('users/user2/trades/secret', {
      journalId: { stringValue: 'x' }, pair: { stringValue: 'BTCUSDT' }, fees: { doubleValue: 1 },
      createdAt: { timestampValue: '2026-01-01T00:00:00.000Z' },
    });
    const created = await call('/api/v1/trades', { method: 'POST', db, body: tradeBody });
    const id = (await created.json()).id;
    const path = `users/user1/trades/${id}`;
    const snapshot = () => JSON.stringify(db.docs.get(path));
    const unchanged = snapshot();
    const secretBefore = JSON.stringify(db.docs.get('users/user2/trades/secret'));

    const empty = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: {} });
    expect(empty.status).toBe(400);
    expect((await empty.json()).error).toBe('body must include at least one field');

    const unknown = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: { pnl: 999 } });
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error).toBe('pnl is not editable');

    const immutableId = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: { id: 'other' } });
    expect(immutableId.status).toBe(400);
    expect((await immutableId.json()).error).toBe('id is immutable');

    const immutableCreated = await call(`/api/v1/trades/${id}`, {
      method: 'PATCH', db, body: { createdAt: '2020-01-01T00:00:00.000Z' },
    });
    expect(immutableCreated.status).toBe(400);
    expect((await immutableCreated.json()).error).toBe('createdAt is immutable');

    const badExit = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: { exitPrice: -1 } });
    expect(badExit.status).toBe(400);
    expect((await badExit.json()).error).toMatch(/exitPrice/);

    const badDirection = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: { direction: 'up' } });
    expect(badDirection.status).toBe(400);
    expect((await badDirection.json()).error).toMatch(/direction/);

    const foreignJournal = await call(`/api/v1/trades/${id}`, { method: 'PATCH', db, body: { journalId: 'theirs' } });
    expect(foreignJournal.status).toBe(404);
    expect((await foreignJournal.json()).error).toBe('journal not found');
    expect(snapshot()).toBe(unchanged);

    const missing = await call('/api/v1/trades/missing', { method: 'PATCH', db, body: { fees: 2 } });
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe('trade not found');

    const foreign = await call('/api/v1/trades/secret', { method: 'PATCH', db, body: { fees: 9, pnl: 1 } });
    expect(foreign.status).toBe(404);
    expect((await foreign.json()).error).toBe('trade not found');
    expect(JSON.stringify(db.docs.get('users/user2/trades/secret'))).toBe(secretBefore);

    const badId = await call(`/api/v1/trades/${'a'.repeat(129)}`, { method: 'PATCH', db, body: { fees: 2 } });
    expect(badId.status).toBe(400);
    expect((await badId.json()).error).toBe('invalid trade id');

    const inner = db.fetchFn;
    const failed = await call(`/api/v1/trades/${id}`, {
      method: 'PATCH', db, body: { fees: 4 },
      extra: {
        fetchFn: async (url, init = {}) => {
          if ((init.method || 'GET') === 'PATCH' && String(url).includes(`/trades/${id}`)) {
            return { status: 500, ok: false, json: async () => ({}), text: async () => '' };
          }
          return inner(url, init);
        },
      },
    });
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toBe('failed to write trade');
    expect(snapshot()).toBe(unchanged);
  });

  it('stores custom answers that match the defined fields, lists them, and can clear them', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', { initialBalance: { doubleValue: 1000 } });
    const undefinedField = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, custom: { f1: 'לונדון' } },
    });
    expect(undefinedField.status).toBe(400);
    expect((await undefinedField.json()).error).toMatch(/custom\.f1/);
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/trades/'))).toHaveLength(0);

    db.put('users/user1/settings/customTradeFields', encodeFields({
      seq: 2,
      fields: [
        { id: 'f1', name: 'סשן', type: 'text' },
        { id: 'f2', name: 'ציון', type: 'number' },
      ],
    }));
    const created = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, custom: { f1: 'לונדון', f2: '2' } },
    });
    expect(created.status).toBe(201);
    const payload = await created.json();
    expect(payload.trade.custom).toEqual({ f1: 'לונדון', f2: 2 });

    const listed = await call('/api/v1/trades?journalId=j1', { db });
    expect((await listed.json()).trades.map((trade) => trade.custom)).toEqual([{ f1: 'לונדון', f2: 2 }]);

    const kept = await call(`/api/v1/trades/${payload.id}`, { method: 'PATCH', db, body: { fees: 3 } });
    const keptBody = await kept.json();
    expect(keptBody.trade.fees).toBe(3);
    expect(keptBody.trade.custom).toEqual({ f1: 'לונדון', f2: 2 });

    const cleared = await call(`/api/v1/trades/${payload.id}`, { method: 'PATCH', db, body: { custom: {} } });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).trade.custom).toBeUndefined();
    expect(decodeFields(db.docs.get(`users/user1/trades/${payload.id}`)).custom).toBeUndefined();
    expect(decodeFields(db.docs.get(`users/user1/trades/${payload.id}`)).fees).toBe(3);
  });

  it('lists live and backtest journals and filters by type', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/mexc', encodeFields({
      name: 'MEXC', exchange: 'MEXC', assetClass: 'crypto', currency: 'USDT',
      initialBalance: 1000, starred: true, archived: false, isDefault: true,
    }));
    db.put('users/user1/journals/old', encodeFields({
      name: 'Old', exchange: 'bybit', archived: true, initialBalance: 50,
    }));
    db.put('users/user1/backtestJournals/bj1', encodeFields({
      name: 'BTC backtest', description: 'trendline', isDefault: true,
      createdAt: new Date('2026-05-01T00:00:00.000Z'),
      updatedAt: new Date('2026-06-01T00:00:00.000Z'),
    }));
    db.put('users/user2/backtestJournals/theirs', encodeFields({ name: 'Theirs', description: 'secret' }));
    db.put('users/user2/journals/theirs-live', encodeFields({ name: 'Theirs', exchange: 'MEXC' }));

    const listed = await call('/api/v1/journals', { db });
    expect(listed.status).toBe(200);
    const body = await listed.json();
    expect(body.journals.map((j) => j.id)).toEqual(['mexc', 'bj1', 'old']);
    const live = body.journals.find((j) => j.id === 'mexc');
    expect(Object.keys(live).sort()).toEqual([
      'archived', 'assetClass', 'currency', 'exchange', 'id', 'initialBalance', 'isBacktest', 'isDefault', 'name', 'starred', 'type',
    ]);
    expect(live).toMatchObject({
      type: 'live', isBacktest: false, exchange: 'MEXC', assetClass: 'crypto', initialBalance: 1000, starred: true,
    });
    expect(body.journals.find((j) => j.id === 'old')).toMatchObject({ type: 'live', archived: true, isBacktest: false });
    expect(body.journals.find((j) => j.id === 'bj1')).toEqual({
      id: 'bj1',
      name: 'BTC backtest',
      exchange: '',
      assetClass: null,
      currency: '',
      initialBalance: null,
      archived: false,
      starred: false,
      isDefault: true,
      type: 'backtest',
      isBacktest: true,
      description: 'trendline',
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    });
    expect(JSON.stringify(body)).not.toContain('user2');
    expect(JSON.stringify(body)).not.toContain('secret');

    const ignored = await call('/api/v1/journals?includeArchived=true&mode=backtest', { db });
    expect((await ignored.json()).journals.map((j) => j.id)).toEqual(['mexc', 'bj1', 'old']);
    const onlyBacktest = await call('/api/v1/journals?type=backtest', { db });
    expect((await onlyBacktest.json()).journals.map((j) => j.id)).toEqual(['bj1']);
    const onlyLive = await call('/api/v1/journals?type=live', { db });
    expect((await onlyLive.json()).journals.map((j) => j.id)).toEqual(['mexc', 'old']);
    const badType = await call('/api/v1/journals?type=paper', { db });
    expect(badType.status).toBe(400);
    expect((await badType.json()).error).toMatch(/type/);
  });

  it('reads one owner\'s backtest trades and refuses to write them', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', encodeFields({ name: 'MEXC', exchange: 'MEXC', initialBalance: 1000 }));
    db.put('users/user1/backtestJournals/bj1', encodeFields({ name: 'BTC backtest', description: '' }));
    db.put('users/user1/backtestJournals/bj2', encodeFields({ name: 'ETH backtest' }));
    db.put('users/user1/trades/live-1', encodeFields({
      journalId: 'j1', pair: 'ETHUSDT', direction: 'short', status: 'closed',
      entryDate: new Date('2026-06-03T00:00:00.000Z'), netPnl: 4,
    }));
    db.put('users/user1/backtests/older', encodeFields({
      backtestJournalId: 'bj1', pair: 'BTCUSDT', direction: 'long', strategy: 'Trendline Break',
      trigger: 'CHoCH', timeframe: '4H', session: 'London', date: '2026-06-02T13:00:00.000Z',
      maxR: 5.7, stopDistancePct: 0.9, rResult: 2.4, result: 'win', notes: 'retest',
      entryChartUrl: 'https://charts.example/entry', managementChartUrl: '',
      screenshots: ['https://charts.example/shot'],
      createdAt: new Date('2026-06-02T13:05:00.000Z'),
    }));
    db.put('users/user1/backtests/newer', encodeFields({
      backtestJournalId: 'bj1', pair: 'ETHUSDT', direction: 'short', strategy: 'ORB',
      trigger: '', timeframe: '15m', session: 'New York', date: '2026-06-10T15:00:00.000Z',
      maxR: 1.2, stopDistancePct: 0.4, rResult: -1, result: 'loss',
    }));
    db.put('users/user1/backtests/other-journal', encodeFields({
      backtestJournalId: 'bj2', pair: 'SOLUSDT', direction: 'long', rResult: 3, result: 'win',
      date: '2026-06-11T12:00:00.000Z', strategy: 'Breakout',
    }));
    db.put('users/user1/backtests/orphan', encodeFields({
      pair: 'XRPUSDT', direction: 'long', rResult: 9, result: 'win', strategy: 'Loose',
    }));
    db.put('users/user2/backtestJournals/bj1', encodeFields({ name: 'Not yours' }));
    db.put('users/user2/backtests/secret', encodeFields({
      backtestJournalId: 'bj1', pair: 'BTCUSDT', direction: 'long', rResult: 99, result: 'win',
      strategy: 'Secret', session: 'London',
    }));

    const liveList = await call('/api/v1/trades?limit=10', { db });
    expect((await liveList.json()).trades.map((t) => t.id)).toEqual(['live-1']);

    const page = await call('/api/v1/trades?journalId=bj1&limit=1', { db });
    expect(page.status).toBe(200);
    const first = await page.json();
    expect(first.truncated).toBe(false);
    expect(first.trades).toEqual([{
      id: 'newer',
      backtestJournalId: 'bj1',
      journalId: 'bj1',
      type: 'backtest',
      isBacktest: true,
      pair: 'ETHUSDT',
      direction: 'short',
      strategy: 'ORB',
      trigger: '',
      timeframe: '15m',
      session: 'New York',
      date: '2026-06-10T15:00:00.000Z',
      maxR: 1.2,
      stopDistancePct: 0.4,
      rResult: -1,
      result: 'loss',
    }]);
    expect(first.trades[0].tags).toBeUndefined();
    expect(first.nextCursor).toBeTruthy();

    const rest = await call(`/api/v1/trades?journalId=bj1&limit=1&cursor=${encodeURIComponent(first.nextCursor)}`, { db });
    const second = await rest.json();
    expect(second.trades.map((t) => t.id)).toEqual(['older']);
    expect(second.trades[0]).toMatchObject({
      strategy: 'Trendline Break',
      trigger: 'CHoCH',
      session: 'London',
      stopDistancePct: 0.9,
      rResult: 2.4,
      maxR: 5.7,
      notes: 'retest',
      entryChartUrl: 'https://charts.example/entry',
      managementChartUrl: '',
      screenshots: ['https://charts.example/shot'],
      type: 'backtest',
      isBacktest: true,
      journalId: 'bj1',
    });
    expect(second.nextCursor).toBeNull();

    const byPair = await call('/api/v1/trades?journal=BTC%20backtest&pair=BTCUSDT&order=asc', { db });
    expect((await byPair.json()).trades.map((t) => t.id)).toEqual(['older']);
    const ranged = await call('/api/v1/trades?type=backtest&journalId=bj1&from=2026-06-01&to=2026-06-03', { db });
    expect((await ranged.json()).trades.map((t) => t.id)).toEqual(['older']);
    const allBacktests = await call('/api/v1/trades?type=backtest&limit=10', { db });
    const allBody = await allBacktests.json();
    expect(allBody.trades.map((t) => t.id).sort()).toEqual(['newer', 'older', 'other-journal']);
    expect(JSON.stringify(allBody)).not.toContain('Secret');

    const status = await call('/api/v1/trades?journalId=bj1&status=closed', { db });
    expect(status.status).toBe(400);
    expect((await status.json()).error).toMatch(/status/);
    const mismatch = await call('/api/v1/trades?journalId=bj1&type=live', { db });
    expect(mismatch.status).toBe(400);
    const foreign = await call('/api/v1/trades?journalId=theirs', { db });
    expect(foreign.status).toBe(404);
    const noRoute = await call('/api/v1/backtests', { db });
    expect(noRoute.status).toBe(405);

    const before = [...db.docs.keys()].filter((key) => key.includes('backtest'));
    const posted = await call('/api/v1/trades', { method: 'POST', db, body: { ...tradeBody, journalId: 'bj1' } });
    expect(posted.status).toBe(404);
    const patched = await call('/api/v1/trades/older', { method: 'PATCH', db, body: { notes: 'nope' } });
    expect(patched.status).toBe(404);
    const removed = await call('/api/v1/trades/older', { method: 'DELETE', db });
    expect(removed.status).toBe(404);
    expect([...db.docs.keys()].filter((key) => key.includes('backtest'))).toEqual(before);
    expect(decodeFields(db.docs.get('users/user1/backtests/older')).notes).toBe('retest');
    expect(db.docs.has('users/user2/backtests/secret')).toBe(true);
  });

  it('returns the prices of a simulator trade, without its saved chart', async () => {
    const db = memoryDb();
    db.put('users/user1/backtestJournals/bj1', encodeFields({ name: 'Replay' }));
    db.put('users/user1/backtests/r-1', encodeFields({
      backtestJournalId: 'bj1', source: 'replay', pair: 'BTCUSDT', direction: 'long', date: '2026-06-02T13:00:00.000Z', rResult: 2,
      entryPrice: 60000, stopLoss: 59400, exits: [{ price: 61200, percent: 100, reason: 'target', r: 2 }], chart: '1,5m,1,28000000,1,1,60000',
    }));
    const { trades } = await (await call('/api/v1/trades?journalId=bj1', { db })).json();
    expect(trades[0]).toMatchObject({ source: 'replay', entryPrice: 60000, stopLoss: 59400, exits: [{ price: 61200, percent: 100, reason: 'target', r: 2 }] });
    expect(trades[0]).not.toHaveProperty('chart');
  });

  it('computes backtest stats for the owner and keeps live writes on a shared name', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', encodeFields({ name: 'Alpha', exchange: 'MEXC', initialBalance: 1000 }));
    db.put('users/user1/backtestJournals/bj1', encodeFields({ name: 'Alpha', description: 'same name' }));
    db.put('users/user1/backtestJournals/solo', encodeFields({ name: 'Solo' }));
    db.put('users/user1/backtests/w', encodeFields({
      backtestJournalId: 'bj1', date: '2026-06-02T12:00:00.000Z', rResult: 2, result: 'win', strategy: 'A',
    }));
    db.put('users/user1/backtests/l', encodeFields({
      backtestJournalId: 'bj1', date: '2026-06-03T12:00:00.000Z', rResult: -1, result: 'loss', strategy: 'A',
    }));
    db.put('users/user1/backtests/b', encodeFields({
      backtestJournalId: 'bj1', date: '2026-06-04T12:00:00.000Z', rResult: 0, result: 'breakeven', strategy: 'B',
    }));
    db.put('users/user1/backtests/old', encodeFields({
      backtestJournalId: 'bj1', date: '2026-05-01T12:00:00.000Z', rResult: 10, result: 'win',
    }));
    db.put('users/user1/backtests/elsewhere', encodeFields({
      backtestJournalId: 'solo', date: '2026-06-02T12:00:00.000Z', rResult: 4, result: 'win',
    }));
    db.put('users/user2/backtestJournals/bj1', encodeFields({ name: 'Alpha' }));
    db.put('users/user2/backtests/secret', encodeFields({
      backtestJournalId: 'bj1', rResult: 50, result: 'win', date: '2026-06-02T12:00:00.000Z',
    }));

    const ambiguous = await call('/api/v1/stats?journal=Alpha', { db });
    expect(ambiguous.status).toBe(409);
    const statsRes = await call('/api/v1/stats?journalId=bj1&from=2026-06-01&to=2026-06-30', { db });
    expect(statsRes.status).toBe(200);
    const stats = await statsRes.json();
    expect(stats).toMatchObject({
      journalId: 'bj1',
      type: 'backtest',
      isBacktest: true,
      period: 'custom',
      initialBalance: null,
      totalPnl: null,
      startBalance: null,
      currentBalance: null,
      returnPercent: null,
      riskAmount: null,
      expectancy: null,
      maxDrawdown: null,
      maxDrawdownAmount: null,
      truncated: false,
      counts: { total: 3, closed: 3, open: 0, partial: 0, wins: 1, losses: 1, breakeven: 1 },
      profitFactorInfinite: false,
      maxWinStreak: 1,
      maxLossStreak: 1,
    });
    expect(stats.winRate).toBe(50);
    expect(stats.totalR).toBe(1);
    expect(stats.avgR).toBeCloseTo(1 / 3);
    expect(stats.bestR).toBe(2);
    expect(stats.worstR).toBe(-1);
    expect(stats.profitFactor).toBe(2);
    expect(stats.maxDrawdownR).toBe(1);

    const named = await call('/api/v1/stats?journal=Solo&period=all', { db });
    expect(named.status).toBe(200);
    expect((await named.json()).journalId).toBe('solo');
    const foreign = await call('/api/v1/stats?journalId=nope', { db });
    expect(foreign.status).toBe(404);

    const posted = await call('/api/v1/trades', {
      method: 'POST', db, body: { ...tradeBody, journalId: 'j1', journal: 'Alpha' },
    });
    expect(posted.status).toBe(201);
    expect((await posted.json()).trade.journalId).toBe('j1');
    expect([...db.docs.keys()].filter((key) => key.startsWith('users/user1/backtests/')).sort()).toEqual([
      'users/user1/backtests/b', 'users/user1/backtests/elsewhere', 'users/user1/backtests/l',
      'users/user1/backtests/old', 'users/user1/backtests/w',
    ]);

    db.put('users/user1/journals/same', encodeFields({ name: 'Both', initialBalance: 10 }));
    db.put('users/user1/backtestJournals/same', encodeFields({ name: 'Both journals' }));
    const clash = await call('/api/v1/stats?journalId=same', { db });
    expect(clash.status).toBe(409);
    expect((await clash.json()).error).toMatch(/ambiguous/);
  });

  it('lists and reads the owner\'s trading plans and does not write them', async () => {
    const db = memoryDb();
    db.put('users/user1/tradingPlans/active', encodeFields({
      name: 'London ORB',
      description: 'open drive',
      isActive: true,
      color: '#06b6d4',
      pairs: ['BTCUSDT'],
      timeframes: ['15m'],
      sessions: ['London'],
      maxDailyLoss: 3,
      maxPositions: 2,
      entryRules: 'wait for the range',
      exitRules: 'first target',
      riskManagement: '1% per trade',
      checklist: ['HTF bias'],
      mistakesToAvoid: ['revenge'],
      marketConditions: 'trend',
      dailyRoutine: 'mark levels',
      tradeManagement: 'move stop',
      goals: 'consistency',
      notes: 'skip news',
      tradeExamples: [{ title: 'example', chartUrl: 'https://charts.example/p', description: 'clean' }],
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      updatedAt: new Date('2026-06-02T00:00:00.000Z'),
    }));
    db.put('users/user1/tradingPlans/paused', encodeFields({
      name: 'Swing', isActive: false, sessions: ['New York'], pairs: [],
    }));
    db.put('users/user2/tradingPlans/secret', encodeFields({
      name: 'Secret plan', entryRules: 'do not leak',
    }));

    const listed = await call('/api/v1/plans', { db });
    expect(listed.status).toBe(200);
    const body = await listed.json();
    expect(body.plans.map((plan) => plan.id)).toEqual(['active', 'paused']);
    expect(body.plans[0]).toMatchObject({
      name: 'London ORB', isActive: true, sessions: ['London'], maxDailyLoss: 3, pairs: ['BTCUSDT'],
    });
    expect(body.plans[0].entryRules).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('Secret');

    const one = await call('/api/v1/plans/active', { db });
    expect(one.status).toBe(200);
    expect((await one.json()).plan).toMatchObject({
      id: 'active',
      entryRules: 'wait for the range',
      exitRules: 'first target',
      riskManagement: '1% per trade',
      sessions: ['London'],
      checklist: ['HTF bias'],
      mistakesToAvoid: ['revenge'],
      maxDailyLoss: 3,
      maxPositions: 2,
      tradeExamples: [{ title: 'example', chartUrl: 'https://charts.example/p', description: 'clean' }],
    });
    const foreign = await call('/api/v1/plans/secret', { db });
    expect(foreign.status).toBe(404);
    const bad = await call(`/api/v1/plans/${'a'.repeat(129)}`, { db });
    expect(bad.status).toBe(400);
    const write = await call('/api/v1/plans', { method: 'POST', db, body: { name: 'nope' } });
    expect(write.status).toBe(405);
    const patch = await call('/api/v1/plans/active', { method: 'PATCH', db, body: { name: 'changed' } });
    expect(patch.status).toBe(405);
    expect(decodeFields(db.docs.get('users/user1/tradingPlans/active')).name).toBe('London ORB');
    expect(db.docs.has('users/user2/tradingPlans/secret')).toBe(true);
  });

  it('reads daily journals and risk-rule status, and groups stats', async () => {
    const db = memoryDb();
    db.put('users/user1/journals/j1', encodeFields({
      name: 'MEXC',
      initialBalance: 1000,
      dailyLossAlert: { enabled: true, amount: 80 },
      riskRules: {
        weeklyLoss: { enabled: true, amount: 100 },
        dailyLossPercent: { enabled: false, percent: null },
        weeklyLossPercent: { enabled: false, percent: null },
        maxTradesPerDay: { enabled: true, count: 1 },
        tradingHours: { enabled: false, start: null, end: null },
      },
    }));
    db.put('users/user1/journals/quiet', encodeFields({ name: 'Quiet', initialBalance: 500 }));
    db.put('users/user1/backtestJournals/bj1', encodeFields({ name: 'BTC backtest' }));
    db.put('users/user2/journals/theirs', encodeFields({
      name: 'Theirs',
      riskRules: { weeklyLoss: { enabled: true, amount: 1 } },
    }));
    const closed = (id, extra) => db.put(`users/user1/trades/${id}`, encodeFields({
      journalId: 'j1',
      pair: 'BTCUSDT',
      direction: 'long',
      status: 'closed',
      entryPrice: 100,
      exitPrice: 90,
      quantity: 1,
      entryDate: new Date('2026-06-15T12:00:00.000Z'),
      exitDate: new Date('2026-06-15T12:00:00.000Z'),
      ...extra,
    }));
    closed('london', { session: 'London', setups: ['Spring'], result: 'win', netPnl: 10, pnl: 10, exitPrice: 110 });
    closed('ny', { session: 'New York', result: 'loss', netPnl: -110, pnl: -110 });
    db.put('users/user1/backtests/bt', encodeFields({
      backtestJournalId: 'bj1', strategy: 'ORB', session: 'London', result: 'win', rResult: 2,
      date: '2026-06-15T12:00:00.000Z',
    }));
    db.put('users/user1/morningJournals/m1', encodeFields({
      date: '2026-06-02', emotion: 'calm', readinessLevel: 7, sleepQuality: 'good', mainGoal: 'one setup',
    }));
    db.put('users/user1/eveningJournals/e1', encodeFields({
      date: '2026-06-02', dayRating: 8, lessonsLearned: 'stop after two losses', emotionAfter: 'calm',
    }));
    db.put('users/user1/morningJournals/old', encodeFields({
      date: '2026-05-01', emotion: 'anxious', mainGoal: 'old',
    }));
    db.put('users/user2/morningJournals/secret', encodeFields({
      date: '2026-06-02', emotion: 'secret', mainGoal: 'hidden',
    }));
    db.put('users/user1/notebookEntries/note', encodeFields({ title: 'private note' }));
    db.put('users/user1/businessEntries/income', encodeFields({ amount: 50, kind: 'income' }));

    const daily = await call('/api/v1/daily-journals?from=2026-06-01&to=2026-06-30&journalId=j1', { db });
    expect(daily.status).toBe(200);
    const dailyBody = await daily.json();
    expect(dailyBody.filteredByJournal).toBe(false);
    expect(dailyBody.journalId).toBe('j1');
    expect(dailyBody.entries.map((entry) => [entry.id, entry.kind])).toEqual([['m1', 'morning'], ['e1', 'evening']]);
    expect(dailyBody.entries[0]).toMatchObject({ emotion: 'calm', sleepQuality: 'good', mainGoal: 'one setup' });
    expect(dailyBody.entries[1].lessonsLearned).toBe('stop after two losses');
    expect(JSON.stringify(dailyBody)).not.toContain('hidden');
    expect(JSON.stringify(dailyBody)).not.toContain('private note');
    expect(JSON.stringify(dailyBody)).not.toContain('income');

    const evenings = await call('/api/v1/daily-journals?kind=evening', { db });
    expect((await evenings.json()).entries.map((entry) => entry.id)).toEqual(['e1']);
    const foreignJournal = await call('/api/v1/daily-journals?journalId=theirs', { db });
    expect(foreignJournal.status).toBe(404);
    const badDay = await call('/api/v1/daily-journals?from=yesterday', { db });
    expect(badDay.status).toBe(400);
    const writeDaily = await call('/api/v1/daily-journals', { method: 'POST', db, body: { emotion: 'nope' } });
    expect(writeDaily.status).toBe(405);
    expect(db.docs.has('users/user2/morningJournals/secret')).toBe(true);

    const rules = await call('/api/v1/risk-rules?journalId=j1', { db });
    expect(rules.status).toBe(200);
    const ruleBody = await rules.json();
    expect(ruleBody.journals).toHaveLength(1);
    expect(ruleBody.journals[0]).toMatchObject({
      journalId: 'j1',
      name: 'MEXC',
      riskRules: { weeklyLoss: { enabled: true, amount: 100 }, maxTradesPerDay: { enabled: true, count: 1 } },
      dailyLossAlert: { enabled: true, amount: 80 },
    });
    expect(ruleBody.journals[0].status.breached).toBe(true);
    expect(ruleBody.journals[0].status.weeklyLoss.breached).toBe(true);
    expect(ruleBody.journals[0].status.maxTrades.breached).toBe(true);
    expect(ruleBody.journals[0].status.dailyLossAlert.show).toBe(true);
    expect(ruleBody.journals[0].status.dayKey).toBe('2026-06-15');
    const quiet = await call('/api/v1/risk-rules?journal=Quiet', { db });
    expect((await quiet.json()).journals[0]).toMatchObject({
      journalId: 'quiet', riskRules: null, dailyLossAlert: null, status: { breached: false },
    });
    const backtestRules = await call('/api/v1/risk-rules?journalId=bj1', { db });
    expect(backtestRules.status).toBe(400);
    const allRules = await call('/api/v1/risk-rules', { db });
    const allRuleBody = await allRules.json();
    expect(allRuleBody.journals.map((row) => row.journalId)).toEqual(['j1', 'quiet']);
    expect(JSON.stringify(allRuleBody)).not.toContain('Theirs');
    const writeRules = await call('/api/v1/risk-rules', { method: 'POST', db, body: {} });
    expect(writeRules.status).toBe(405);

    const bySession = await call('/api/v1/stats?journalId=j1&groupBy=session', { db });
    const sessionStats = await bySession.json();
    expect(sessionStats.groupBy).toBe('session');
    expect(sessionStats.groups.map((group) => [group.key, group.count, group.totalPnl])).toEqual([
      ['London', 1, 10],
      ['New York', 1, -110],
    ]);
    const bySetup = await call('/api/v1/stats?journalId=j1&groupBy=setup', { db });
    expect((await bySetup.json()).groups.map((group) => group.key).sort()).toEqual(['Spring', 'ללא סטאפ']);
    const byClock = await call('/api/v1/stats?journalId=j1&groupBy=hour', { db });
    expect((await byClock.json()).groups).toEqual([
      expect.objectContaining({ key: '15', count: 2 }),
    ]);
    const byDay = await call('/api/v1/stats?journalId=j1&groupBy=weekday', { db });
    expect((await byDay.json()).groups[0].key).toBe('Mon');
    const backtestGroups = await call('/api/v1/stats?journalId=bj1&groupBy=setup', { db });
    expect((await backtestGroups.json()).groups).toEqual([
      expect.objectContaining({ key: 'ORB', count: 1, totalR: 2, totalPnl: null }),
    ]);
    const plain = await call('/api/v1/stats?journalId=quiet', { db });
    expect((await plain.json()).groups).toBeUndefined();
    const badGroup = await call('/api/v1/stats?journalId=j1&groupBy=pair', { db });
    expect(badGroup.status).toBe(400);
  });

  it('rate limits a user without writing KV', async () => {
    const db = memoryDb();
    const res = await call('/api/v1/stats?journalId=j1', { db, extra: { rateLimit: async () => ({ count: 61 }) } });
    expect(res.status).toBe(429);
    expect(db.fetchFn).not.toHaveBeenCalled();
  });
});
