import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleMt5Api } from './mt5Sync.js';
import { handleMcp } from './mcp.js';
import { handlePublicApi } from './publicApi.js';
import { decodeFields, encodeFields } from './firestoreValues.js';
import { memoryFirestore } from './memoryFirestore.js';
import { buildMtImportTrades } from '../src/utils/mtStatement.js';
import { buildStoredTrade } from '../src/utils/tradeDoc.js';

const PROJECT = 'p';
const NOW = '2026-12-23T10:00:00.000Z';
const sec = (iso) => Date.parse(iso) / 1000;
/** A moment on the clock of a broker at UTC+2. */
const at = (text) => sec(`${text}Z`);

let db;
let clock;
let limits;

beforeEach(() => {
  db = memoryFirestore(PROJECT);
  clock = NOW;
  limits = {};
  db.put('users/user1/journals/gold', encodeFields({ name: 'Gold', assetClass: 'futures_cme' }));
  db.put('users/user1/journals/other', encodeFields({ name: 'Other' }));
  db.put('users/user2/journals/theirs', encodeFields({ name: 'Theirs' }));
});

const deps = (extra = {}) => ({
  projectId: PROJECT,
  cors: {},
  fetchFn: db.fetchFn,
  verifyFirebaseToken: async (token) => ({ 'firebase-1': 'user1', 'firebase-2': 'user2' }[token] || null),
  getAdminToken: async () => 'admin',
  rateLimit: async (key) => ({ count: limits[key.split(':').slice(0, -1).join(':')] || 1 }),
  now: () => new Date(clock),
  ...extra,
});

function request(path, { method = 'POST', token = 'firebase-1', body } = {}) {
  return new Request(`https://trade-os.example${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const mt5 = (path, options, extra) => handleMt5Api(request(`/api/v1/mt5${path}`, options), {}, deps(extra));
const api = (path, options) => handlePublicApi(request(`/api/v1${path}`, options), {}, deps());

async function connect(body = { journalId: 'gold' }) {
  const res = await mt5('/connections', { body });
  expect(res.status).toBe(201);
  return res.json();
}

const ACCOUNT = { login: '5012345', server: 'Broker-Live', company: 'Broker Ltd', currency: 'USD', mode: 'real' };
const GOLD = { name: 'XAUUSD', digits: 2, contract: 100, tick: 0.01, tickValue: 1, profit: 'USD' };

let ticket = 100;
function position(id, { opened = '2026-12-23T12:10:00', closed = '2026-12-23T12:40:00', profit = 50, ...rest } = {}) {
  const move = profit / 10;
  return {
    id: String(id), symbol: 'XAUUSD', stop: 0,
    deals: [
      { deal: String(++ticket), time: at(opened), type: 'buy', entry: 'in', volume: 0.1, price: 2650, sl: 2645, tp: 0, commission: -0.35, fee: 0, swap: 0, profit: 0, reason: 'client' },
      { deal: String(++ticket), time: at(closed), type: 'sell', entry: 'out', volume: 0.1, price: 2650 + move, sl: 2645, tp: 0, commission: -0.35, fee: 0, swap: 0, profit, reason: 'client' },
    ],
    ...rest,
  };
}

/** What the program sends, and its answer as { status, ok, added, from, error, … }. */
async function send(key, fields = {}, extra) {
  const now = sec(clock);
  const res = await mt5('/sync', {
    token: key,
    body: {
      program: '1.0', account: ACCOUNT, time: { broker: now + 7200, utc: now }, symbols: [GOLD], positions: [],
      done: Math.max(0, ...(fields.positions || []).flatMap((p) => p.deals.map((d) => d.time))), ...fields,
    },
  }, extra);
  const answer = Object.fromEntries((await res.text()).trim().split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  return { status: res.status, ...answer };
}

const trades = (uid = 'user1') => [...db.docs.entries()]
  .filter(([path]) => path.startsWith(`users/${uid}/trades/`))
  .map(([path, fields]) => ({ id: path.split('/').pop(), ...decodeFields(fields) }));
const connection = (id) => decodeFields(db.docs.get(`users/user1/apiKeys/${id}`));

describe('connecting', () => {
  it('makes a key for one journal and stores no copy of it', async () => {
    const made = await connect({ journalId: 'gold', from: '30d', timeZone: 'Asia/Jerusalem' });
    expect(made.key).toMatch(/^tosmt5_[A-Za-z0-9_-]{43}$/);
    expect(connection(made.id)).toMatchObject({
      name: 'MetaTrader 5', scope: 'mt5', journalId: 'gold', prefix: made.key.slice(0, 15), revokedAt: null,
      since: '2026-11-23T10:00:00.000Z', timeZone: 'Asia/Jerusalem',
    });
    expect(JSON.stringify([...db.docs])).not.toContain(made.key);
  });

  it('takes a signed-in owner, an existing journal of theirs, and a known starting point', async () => {
    const status = async (options) => (await mt5('/connections', options)).status;
    expect(await status({ token: null, body: { journalId: 'gold' } })).toBe(401);
    expect(await status({ body: { journalId: 'missing' } })).toBe(404);
    expect(await status({ body: { journalId: 'theirs' } })).toBe(404);
    expect(await status({ body: { journalId: '../x' } })).toBe(400);
    expect(await status({ body: { journalId: 'gold', from: 'always' } })).toBe(400);
    expect(await status({ body: { journalId: 'gold', from: 'constructor' } })).toBe(400);
    expect(await status({ body: 'not json' })).toBe(400);
    const { key } = await (await api('/keys', { body: { name: 'agent' } })).json();
    expect(await status({ token: key, body: { journalId: 'gold' } })).toBe(403);
    expect([...db.docs.keys()].filter((path) => path.startsWith('users/user1/apiKeys/'))).toHaveLength(1);
    expect((await mt5('/connections', { method: 'GET' })).status).toBe(405);
  });

  it('allows five at a time, apart from the limit on ordinary keys', async () => {
    const all = [];
    for (let i = 0; i < 5; i++) all.push(await connect());
    expect((await mt5('/connections', { body: { journalId: 'gold' } })).status).toBe(409);
    expect((await api(`/keys/${all[0].id}`, { method: 'DELETE' })).status).toBe(200);
    await connect();
    for (let i = 0; i < 10; i++) expect((await api('/keys', { body: {} })).status).toBe(201);
    expect((await api('/keys', { body: {} })).status).toBe(409);
  });

  it('counts new keys in the same hourly window as every other key', async () => {
    limits['rl:apikey'] = 11;
    expect((await mt5('/connections', { body: { journalId: 'gold' } })).status).toBe(429);
  });
});

describe('an account that is not in dollars', () => {
  // The rates of the day, as Yahoo answers.
  const yahoo = (ok = true) => vi.stubGlobal('fetch', vi.fn(async () => (ok
    ? Response.json({ chart: { result: [{
      meta: { exchangeTimezoneName: 'Europe/London' }, timestamp: [sec('2026-12-23T00:00:00Z')],
      indicators: { quote: [{ high: [1.08], low: [1.06], close: [1.06] }] },
    }] } })
    : new Response('busy', { status: 429 }))));
  const euro = { ...ACCOUNT, currency: 'EUR' };
  const symbols = [{ ...GOLD, tickValue: 0.92 }];
  const closed = () => position(1, { profit: 46 });

  it('has its trades written in dollars, at the rate of the day', async () => {
    yahoo();
    const { key } = await connect();
    // 0.1 lot, 4.6 dollars up. The broker paid 46 euros and charged 0.70.
    expect(await send(key, { account: euro, symbols, positions: [closed()] })).toMatchObject({ status: 200, added: '1' });
    const [trade] = trades();
    expect(trade.pnl).toBeCloseTo(46 * 1.07, 6);
    expect(trade.pnlFromExchange).toBe(trade.pnl);
    expect(trade).toMatchObject({ fees: 0.75, accountCurrency: 'EUR', contract: { currency: 'USD', quote: 'EUR' } });
    expect(trade.netPnl).toBeCloseTo(46 * 1.07 - 0.75, 6);

    // An agent changes the exit through the API. The broker's point value stays.
    const patched = await (await api(`/trades/${trade.id}`, { method: 'PATCH', body: { exitPrice: 2650 } })).json();
    expect(patched.trade.pnl).toBe(0);
    expect(patched.trade.contract.pointValue).toBeCloseTo(trade.contract.pointValue, 8);
    vi.unstubAllGlobals();
  });

  it('keeps them in euros when there is no rate, and no dollar total counts them', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    yahoo(false);
    const { key } = await connect();
    expect(await send(key, { account: euro, symbols, positions: [closed()] })).toMatchObject({ status: 200, added: '1' });
    expect(trades()[0]).toMatchObject({ pnl: 46, pnlFromExchange: 46, contract: { currency: 'EUR' } });
    const stats = await (await api('/stats?journalId=gold', { method: 'GET' })).json();
    expect(stats).toMatchObject({ totalPnl: 0 });
    // The rate is back, and the same trade counts.
    yahoo();
    expect((await (await api('/stats?journalId=gold', { method: 'GET' })).json()).totalPnl).toBeCloseTo(46 * 1.07 - 0.75, 2);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks for no rate for an account in dollars', async () => {
    yahoo();
    const { key } = await connect();
    await send(key, { positions: [position(1)] });
    expect(trades()).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('what the key can do', () => {
  it('adds trades and nothing else', async () => {
    const { key, id } = await connect();
    for (const [path, method] of [['/trades', 'GET'], ['/trades', 'POST'], ['/journals', 'GET'], ['/stats', 'GET'], ['/keys', 'POST'], [`/keys/${id}`, 'DELETE']]) {
      expect((await api(path, { method, token: key, body: method === 'POST' ? {} : undefined })).status).toBe(403);
    }
    const mcp = await handleMcp(new Request('https://trade-os.example/mcp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    }), deps());
    expect(mcp.status).toBe(403);
    expect((await mt5('/connections', { token: key, body: { journalId: 'gold' } })).status).toBe(403);
    expect((await mt5(`/connections/${id}`, { method: 'PATCH', token: key, body: { journalId: 'other' } })).status).toBe(403);
  });

  it('is the only thing that can send trades', async () => {
    const { key: agent } = await (await api('/keys', { body: {} })).json();
    for (const token of [null, 'firebase-1', agent, 'tosmt5_short', `tosmt5_${'x'.repeat(43)}`]) {
      expect(await send(token, { positions: [position(1)] })).toMatchObject({ status: 401, error: 'key', wait: '1800' });
    }
    expect(trades()).toHaveLength(0);
    expect((await mt5('/sync', { method: 'GET' })).status).toBe(405);
  });

  it('stops when the owner disconnects', async () => {
    const { key, id } = await connect();
    expect((await send(key)).status).toBe(200);
    expect((await api(`/keys/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await send(key, { positions: [position(1)] })).toMatchObject({ status: 401, error: 'key' });
    expect(trades()).toHaveLength(0);
  });
});

describe('receiving trades', () => {
  it('writes a closed position into the journal of the connection', async () => {
    const { key, id } = await connect();
    expect(await send(key, { positions: [position(900)] })).toEqual({ status: 200, ok: '1', added: '1' });
    const [trade, ...more] = trades();
    expect(more).toHaveLength(0);
    expect(trade).toMatchObject({
      journalId: 'gold', pair: 'XAUUSD', direction: 'long', status: 'closed', source: 'mt5_sync', externalId: 'mt5:900',
      entryPrice: 2650, exitPrice: 2655, quantity: 0.1, pnl: 50, netPnl: 49.3, commission: 0.7, swap: 0, fees: 0.7, result: 'win', riskAmount: 50,
      entryDate: '2026-12-23T10:10:00.000Z', exitDate: '2026-12-23T10:40:00.000Z', createdAt: '2026-12-23T10:10:00.000Z',
    });
    expect(connection(id)).toMatchObject({
      account: { broker: 'Broker Ltd', lastDigits: '2345', currency: 'USD', demo: false },
      added: 1, problem: '', lastSeenAt: NOW, lastTradeAt: NOW, program: '1.0', offset: 120, cursor: at('2026-12-23T12:40:00'),
    });
    // The account number itself is not kept.
    expect(JSON.stringify([...db.docs])).not.toContain('5012345');
  });

  it('writes the same position once, from any number of computers and starts', async () => {
    const first = await connect();
    const second = await connect();
    const positions = [position(900), position(901)];
    expect((await send(first.key, { positions })).added).toBe('2');
    expect((await send(first.key, { positions })).added).toBe('0');
    expect((await send(second.key, { positions: [...positions, position(902)] })).added).toBe('1');
    expect(trades().map((t) => t.externalId).sort()).toEqual(['mt5:900', 'mt5:901', 'mt5:902']);
  });

  it('does not touch a trade the user edited, and does not bring back one they deleted', async () => {
    const { key, id } = await connect();
    const positions = [position(900), position(901)];
    await send(key, { positions });
    const [edited, deleted] = trades();
    db.put(`users/user1/trades/${edited.id}`, encodeFields({ ...edited, notes: 'my note' }));
    db.docs.delete(`users/user1/trades/${deleted.id}`);
    clock = '2026-12-24T07:00:00.000Z';
    expect(await send(key, { start: true })).toMatchObject({ from: String(at('2026-12-23T12:00:00')) });
    expect((await send(key, { positions })).added).toBe('0');
    expect(trades()).toHaveLength(1);
    expect(trades()[0].notes).toBe('my note');
    expect(connection(id).added).toBe(2);
  });

  it('adds only what closed after the starting point', async () => {
    const { key } = await connect();
    const old = position(800, { opened: '2026-12-22T12:00:00', closed: '2026-12-23T11:59:00' });
    const later = position(801, { opened: '2026-12-22T12:00:00', closed: '2026-12-23T12:01:00' });
    expect((await send(key, { positions: [old, later] })).added).toBe('1');
    expect(trades()[0].externalId).toBe('mt5:801');
  });

  it('tells the program where to start, on the clock of the broker', async () => {
    const { key } = await connect({ journalId: 'gold', from: '365d' });
    // 23/12/2025 10:00 UTC, which that broker wrote as 12:00.
    expect((await send(key, { start: true })).from).toBe(String(at('2025-12-23T12:00:00')));
    await send(key, { positions: [position(1, { closed: '2026-12-20T18:00:00', opened: '2026-12-20T17:00:00' })] });
    expect((await send(key, { start: true })).from).toBe(String(at('2026-12-18T18:00:00')));
    // An older batch that arrives late does not move the mark back.
    await send(key, { positions: [position(2, { closed: '2026-10-01T18:00:00', opened: '2026-10-01T17:00:00' })] });
    expect((await send(key, { start: true })).from).toBe(String(at('2026-12-18T18:00:00')));
    expect((await send(key)).from).toBeUndefined();
  });

  it('remembers the clock of the broker for the days it cannot be read', async () => {
    const { key, id } = await connect({ journalId: 'gold', from: '30d' });
    await send(key, { time: { broker: sec(clock) + 3 * 3600, utc: 0 } });
    expect(connection(id).offset).toBe(180);
    await send(key, { time: { broker: sec(clock) - 40 * 3600, utc: 0 }, positions: [position(1)] });
    expect(trades()[0].entryDate).toBe('2026-12-23T09:10:00.000Z');
    expect(connection(id).offset).toBe(180);
  });

  it('counts a position it cannot read once, and adds the others', async () => {
    const { key, id } = await connect();
    const noEntry = { ...position(700), deals: position(700).deals.slice(1) };
    for (let i = 0; i < 2; i++) await send(key, { positions: [noEntry, position(701)] });
    expect(trades()).toHaveLength(1);
    expect(connection(id)).toMatchObject({ added: 1, skipped: 1 });
  });

  it('adds a position it could not read once the program sends it whole', async () => {
    const { key, id } = await connect();
    const whole = position(700);
    await send(key, { positions: [{ ...whole, deals: whole.deals.slice(1) }] });
    expect((await send(key, { positions: [whole] })).added).toBe('1');
    expect((await send(key, { positions: [whole] })).added).toBe('0');
    expect(connection(id)).toMatchObject({ added: 1, skipped: 1 });
  });

  it('takes a position that was turned around many times in parts, each direction once', async () => {
    const { key, id } = await connect();
    const deals = Array.from({ length: 101 }, (_, i) => ({
      deal: String(i + 1), time: at('2026-12-23T12:01:00') + i * 20, type: i % 2 ? 'sell' : 'buy', entry: i === 0 ? 'in' : i === 100 ? 'out' : 'inout',
      volume: i === 0 || i === 100 ? 0.1 : 0.2, price: 2650, sl: 0, tp: 0, commission: 0, fee: 0, swap: 0, profit: 1, reason: 'expert',
    }));
    const turned = { id: '66', symbol: 'XAUUSD', stop: 0, deals };
    expect(await send(key, { positions: [turned] })).toMatchObject({ added: '40', more: '1' });
    expect(connection(id).cursor).toBeUndefined();
    expect(await send(key, { positions: [turned] })).toMatchObject({ added: '40', more: '1' });
    expect(await send(key, { positions: [turned] })).toEqual({ status: 200, ok: '1', added: '20' });
    expect(trades()).toHaveLength(100);
    expect(connection(id)).toMatchObject({ added: 100, cursor: deals[100].time });
    // Sent again: nothing is written, or even tried.
    const writes = db.fetchFn.mock.calls.filter(([url]) => url.endsWith(':batchWrite')).length;
    expect((await send(key, { positions: [turned] })).added).toBe('0');
    expect(db.fetchFn.mock.calls.filter(([url]) => url.endsWith(':batchWrite'))).toHaveLength(writes);
  });

  it('never goes back further than it remembers', async () => {
    const { key } = await connect({ journalId: 'gold', from: '30d' });
    const closed = (i) => at('2026-12-23T06:00:00') + i * 30;
    const many = Array.from({ length: 440 }, (_, i) => {
      const p = position(3000 + i);
      return { ...p, deals: [{ ...p.deals[0], time: closed(i) - 60 }, { ...p.deals[1], time: closed(i) }] };
    });
    for (let i = 0; i < 440; i += 40) await send(key, { positions: many.slice(i, i + 40) });
    expect(trades()).toHaveLength(440);
    // 440 trades in four hours: the last 400 are remembered, so it starts at the first of those.
    expect((await send(key, { start: true })).from).toBe(String(closed(40)));
    const gone = trades().find((t) => t.externalId === 'mt5:3041');
    db.docs.delete(`users/user1/trades/${gone.id}`);
    await send(key, { positions: many.slice(40, 80) });
    expect(trades()).toHaveLength(439);
  });

  it('writes both sides of a position that was turned around', async () => {
    const { key } = await connect();
    const base = { type: 'sell', sl: 0, tp: 0, commission: 0, fee: 0, swap: 0, reason: 'client' };
    const turned = {
      id: '55', symbol: 'XAUUSD', stop: 0, deals: [
        { ...base, deal: '1', time: at('2026-12-23T12:05:00'), type: 'buy', entry: 'in', volume: 0.1, price: 2650, profit: 0 },
        { ...base, deal: '2', time: at('2026-12-23T12:15:00'), entry: 'inout', volume: 0.3, price: 2655, profit: 50 },
        { ...base, deal: '3', time: at('2026-12-23T12:25:00'), type: 'buy', entry: 'out', volume: 0.2, price: 2645, profit: 200 },
      ],
    };
    expect((await send(key, { positions: [turned] })).added).toBe('2');
    expect(trades().map((t) => [t.direction, t.pnl]).sort()).toEqual([['long', 50], ['short', 200]]);
    expect(trades().every((t) => /^mt5_[0-9a-f]{12}_55(_1)?$/.test(t.id))).toBe(true);
  });
});

describe('next to the HTML report', () => {
  const report = (id) => {
    const plan = buildMtImportTrades([{
      ticket: String(id), openTime: '2026.12.23 12:10:00', closeTime: '2026.12.23 12:40:00', direction: 'long', lots: 0.1, symbol: 'XAUUSD',
      openPrice: 2650, closePrice: 2655, stopLoss: 2645, takeProfit: 0, commission: -0.7, taxes: 0, swap: 0, profit: 50,
    }]);
    return plan.trades[0];
  };

  it('does not add a position that a report already put in this journal', async () => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const { key } = await connect({ journalId: 'gold', from: '30d', timeZone });
    db.put('users/user1/trades/r1', encodeFields(buildStoredTrade(report(900), { journalId: 'gold', now: new Date(NOW) })));
    db.put('users/user1/trades/r2', encodeFields(buildStoredTrade(report(901), { journalId: 'other', now: new Date(NOW) })));
    expect((await send(key, { positions: [position(900), position(901), position(902)] })).added).toBe('2');
    expect(trades().filter((t) => t.source === 'mt5_sync').map((t) => t.externalId).sort()).toEqual(['mt5:901', 'mt5:902']);
  });

  it('looks for more positions than one database question may hold', async () => {
    const { key } = await connect({ journalId: 'gold', timeZone: 'Asia/Jerusalem' });
    expect((await send(key, { positions: Array.from({ length: 40 }, (_, i) => position(1000 + i)) })).added).toBe('40');
  });
});

describe('when something is in the way', () => {
  it('refuses another trading account and says so on the screen', async () => {
    const { key, id } = await connect();
    await send(key);
    const other = { ...ACCOUNT, login: '777', server: 'Broker-Demo', mode: 'demo' };
    expect(await send(key, { account: other, positions: [position(1)] })).toMatchObject({ status: 409, error: 'account' });
    expect(trades()).toHaveLength(0);
    expect(connection(id)).toMatchObject({ problem: 'account', account: { lastDigits: '2345' } });
    await send(key);
    expect(connection(id).problem).toBe('');
  });

  it('waits when the journal was deleted, and goes on in the journal chosen instead', async () => {
    const { key, id } = await connect();
    await send(key);
    db.docs.delete('users/user1/journals/gold');
    expect(await send(key, { positions: [position(1)] })).toMatchObject({ status: 409, error: 'journal' });
    expect(connection(id)).toMatchObject({ problem: 'journal' });
    expect(connection(id).cursor).toBeUndefined();
    const move = (body, token) => mt5(`/connections/${id}`, { method: 'PATCH', body, token });
    expect((await move({ journalId: 'gold' })).status).toBe(404);
    expect((await move({ journalId: 'other' }, 'firebase-2')).status).toBe(404);
    expect((await move({ journalId: 'other' })).status).toBe(200);
    expect(connection(id)).toMatchObject({ problem: '', journalId: 'other' });
    expect((await send(key, { positions: [position(1)] })).added).toBe('1');
    expect(trades()[0].journalId).toBe('other');
  });

  it('brings a very long history in over several days', async () => {
    const { key, id } = await connect();
    db.put(`users/user1/apiKeys/${id}`, { ...db.docs.get(`users/user1/apiKeys/${id}`), ...encodeFields({ dayKey: '2026-12-23', dayAdded: 1999 }) });
    expect((await send(key, { positions: [position(1)] })).added).toBe('1');
    expect(await send(key, { positions: [position(2)] })).toMatchObject({ status: 429, error: 'limit', wait: '3600' });
    expect(connection(id)).toMatchObject({ problem: 'limit', cursor: at('2026-12-23T12:40:00') });
    clock = '2026-12-24T00:10:00.000Z';
    expect((await send(key, { positions: [position(2)] })).added).toBe('1');
    expect(connection(id)).toMatchObject({ problem: '', dayKey: '2026-12-24', dayAdded: 1 });
  });

  it('keeps its place when the database is busy, and adds only what is missing next time', async () => {
    const { key, id } = await connect();
    let busy = true;
    const fetchFn = async (url, init) => {
      const res = await db.fetchFn(url, init);
      if (!busy || !String(url).endsWith(':batchWrite')) return res;
      // The first trade was written, the second was not.
      db.docs.delete(trades().find((t) => t.externalId === 'mt5:2') && `users/user1/trades/${trades().find((t) => t.externalId === 'mt5:2').id}`);
      return { ok: true, status: 200, json: async () => ({ status: [{}, { code: 14 }] }) };
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const positions = [position(1), position(2)];
    expect(await send(key, { positions }, { fetchFn })).toMatchObject({ status: 503, error: 'server', wait: '120' });
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
    expect(connection(id).cursor).toBeUndefined();
    busy = false;
    expect((await send(key, { positions }, { fetchFn })).added).toBe('1');
    expect(trades()).toHaveLength(2);
  });

  it('is not held up by one trade the database will never take', async () => {
    const { key, id } = await connect();
    const fetchFn = async (url, init) => (String(url).endsWith(':batchWrite')
      ? { ok: true, status: 200, json: async () => ({ status: [{ code: 3 }, {}] }) }
      : db.fetchFn(url, init));
    expect((await send(key, { positions: [position(1), position(2)] }, { fetchFn })).added).toBe('1');
    expect(connection(id).cursor).toBe(at('2026-12-23T12:40:00'));
  });

  it('refuses a message that is too large, unreadable or too frequent', async () => {
    const { key } = await connect();
    const raw = async (body) => (await mt5('/sync', { token: key, body })).status;
    expect(await raw('x'.repeat(256 * 1024 + 1))).toBe(413);
    expect(await raw('{')).toBe(400);
    expect(await raw({ positions: [] })).toBe(400);
    limits['rl:mt5:key'] = 61;
    expect(await send(key)).toMatchObject({ status: 429, error: 'rate', wait: '60' });
    limits = { 'rl:mt5': 61 };
    expect(await send(key)).toMatchObject({ status: 429, error: 'rate' });
  });
});

describe('a new file for the same connection', () => {
  it('stops the old file and keeps the place in the history', async () => {
    const { key, id } = await connect();
    await send(key, { positions: [position(1)] });
    const res = await mt5(`/connections/${id}/key`, {});
    expect(res.status).toBe(200);
    const next = await res.json();
    expect(next.id).toBe(id);
    expect(next.key).not.toBe(key);
    expect((await send(key)).status).toBe(401);
    expect(await send(next.key, { start: true })).toMatchObject({ status: 200, from: String(at('2026-12-23T12:00:00')) });
    expect((await send(next.key, { positions: [position(1), position(2)] })).added).toBe('1');
    expect(connection(id).prefix).toBe(next.key.slice(0, 15));
  });

  it('waits for the new file, which the old one cannot answer for', async () => {
    const { key, id } = await connect();
    await send(key, { positions: [position(1)] });
    expect(connection(id)).toMatchObject({ lastSeenAt: NOW, lastTradeAt: NOW, added: 1 });
    const { key: next } = await (await mt5(`/connections/${id}/key`, {})).json();
    // Nothing was installed yet, so it is not connected; what came in stays counted.
    expect(connection(id)).toMatchObject({ lastSeenAt: null, lastTradeAt: NOW, added: 1 });
    await send(key);
    expect(connection(id).lastSeenAt).toBeNull();
    await send(next);
    expect(connection(id).lastSeenAt).toBe(NOW);
  });

  it('settles a file that ran in the wrong account, and leaves other problems', async () => {
    const { key, id } = await connect();
    await send(key, { positions: [position(1)] });
    await send(key, { account: { ...ACCOUNT, login: '9999999' } });
    expect(connection(id).problem).toBe('account');
    const { key: next } = await (await mt5(`/connections/${id}/key`, {})).json();
    expect(connection(id).problem).toBe('');

    db.docs.delete('users/user1/journals/gold');
    await send(next, { positions: [position(2)] });
    expect(connection(id).problem).toBe('journal');
    await mt5(`/connections/${id}/key`, {});
    expect(connection(id).problem).toBe('journal');
  });

  it('belongs to the owner of a live connection', async () => {
    const { id } = await connect();
    const { id: ordinary } = await (await api('/keys', { body: {} })).json();
    const status = async (which, token) => (await mt5(`/connections/${which}/key`, { token })).status;
    expect(await status(id, 'firebase-2')).toBe(404);
    expect(await status(ordinary)).toBe(404);
    expect(await status('..')).toBe(405);
    await api(`/keys/${id}`, { method: 'DELETE' });
    expect(await status(id)).toBe(404);
  });
});
