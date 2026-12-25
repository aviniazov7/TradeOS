// MetaTrader 5 → journal.
//
// A small program the user adds to their own MetaTrader (TradeOS.mq5) sends
// every position that closed. It holds a key made for it ("tosmt5_…"): the key
// can add trades to one journal and does nothing else. It reads no data, and
// REST and MCP refuse it. No broker password is involved at any point.
//
// The connection is the key's own row, users/{uid}/apiKeys/{id}. The owner's
// screen listens to that row, so it carries what the screen shows: the broker,
// when the program was last heard from, and how many trades came in. Nothing
// here touches KV.
//
//   POST  /api/v1/mt5/connections           a new connection and its key
//   PATCH /api/v1/mt5/connections/{id}      another journal
//   POST  /api/v1/mt5/connections/{id}/key  a new key, the old file stops
//   POST  /api/v1/mt5/sync                  the program's messages
//   DELETE /api/v1/keys/{id}                disconnects (publicApi.js)

import { withDerivedRiskAmount, buildStoredTrade } from '../src/utils/tradeDoc.js';
import { brokerClock, brokerOffsetMinutes, isTimeZone, wallClockInZone } from '../src/utils/brokerClock.js';
import { closedLegs, readMt5Message, tradeFromLeg } from '../src/utils/mt5Positions.js';
import { mtImportKey, mtInstrumentFor } from '../src/utils/mtStatement.js';
import { encodeFields, fsBase, sha256Hex } from './firestoreValues.js';
import { putInDollars } from './usdRates.js';
import {
  authorizeApi, bearer, dropSecrets, fsFetch, indexNewSecret, json, keyMintLimit, listKeyDocs, MT5_KEY_PREFIX,
  MT5_KEY_SCOPE, nowDate, patchDoc, readDoc, requireFirebase, resolveKey, runQuery, storeNewKey,
} from './publicApi.js';

const KEY_RE = new RegExp(`^${MT5_KEY_PREFIX}[A-Za-z0-9_-]{43}$`);
const ID_RE = /^[A-Za-z0-9-]{8,80}$/;
const JOURNAL_RE = /^[A-Za-z0-9_-]{1,128}$/;
const CONNECTION_LIMIT = 5;
const USER_RATE = 60;
const BODY_LIMIT = 256 * 1024;
const DAY = 24 * 3600;
// New trades one connection may add in a day. A long history of a fast
// strategy is brought in over several days instead of using up the database's
// daily writes for everyone.
const DAY_LIMIT = 2000;
// New trades in one message. More than that (one position that was turned
// around again and again) takes several messages: "more=1" asks for the same
// one again, so no request runs into the Worker's CPU limit.
const MESSAGE_LIMIT = 40;
// On every start the program goes over the last two days again, so a position
// that reached the terminal late, or closed while the clock changed, is not
// lost. `recent` holds what was already handled in that window: a trade the
// user deleted from the journal must not come back.
const OVERLAP = 2 * DAY;
const RECENT_LIMIT = 400;

/** How far back a new connection goes. */
const SINCE_DAYS = { now: 0, '30d': 30, '365d': 365 };

/** What the program shows on the chart, and how long it waits before the next try. */
const REFUSALS = {
  key: { status: 401, wait: 1800, message: 'This TradeOS file is no longer connected. Get a new file from the TradeOS site.' },
  account: { status: 409, wait: 1800, message: 'This TradeOS file belongs to another trading account. Add this account on the TradeOS site.' },
  journal: { status: 409, wait: 300, message: 'The journal of this connection was deleted. Choose another journal on the TradeOS site.' },
  limit: { status: 429, wait: 3600, message: 'Many trades today. TradeOS continues with the rest tomorrow.' },
  rate: { status: 429, wait: 60, message: 'TradeOS is busy. Trying again in a minute.' },
  data: { status: 400, wait: 1800, message: 'TradeOS could not read this message. Get a new file from the TradeOS site.' },
  size: { status: 413, wait: 1800, message: 'This message is too large for TradeOS.' },
  server: { status: 503, wait: 120, message: 'TradeOS is not available right now. Trying again soon.' },
};

/** One "name=value" per line: the program reads it without a JSON parser. */
function lines(status, fields) {
  const body = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${String(value).replace(/[\r\n]+/g, ' ')}\n`)
    .join('');
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function refuse(error) {
  const { status, wait, message } = REFUSALS[error];
  return lines(status, { error, wait, message });
}

export async function handleMt5Api(request, env, deps) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  if (path === '/api/v1/mt5/sync') {
    if (request.method !== 'POST') return json(deps.cors || {}, 405, { error: 'method not allowed' });
    try {
      return await receiveTrades(request, deps);
    } catch (err) {
      console.error('mt5 sync failed', err?.message || err);
      return refuse('server');
    }
  }

  const opened = await authorizeApi(request, deps);
  if (!opened.ok) return opened.response;
  const { ctx } = opened;
  const denied = requireFirebase(ctx);
  if (denied) return denied;
  try {
    if (path === '/api/v1/mt5/connections' && request.method === 'POST') return await createConnection(request, ctx);
    const item = path.match(/^\/api\/v1\/mt5\/connections\/([^/]+)(\/key)?$/);
    if (item && item[2] && request.method === 'POST') return await renewKey(item[1], ctx);
    if (item && !item[2] && request.method === 'PATCH') return await moveConnection(item[1], request, ctx);
    return json(ctx.cors, 405, { error: 'method not allowed' });
  } catch (err) {
    console.error('mt5 request failed', request.method, path, err?.message || err);
    return json(ctx.cors, 502, { error: 'request failed' });
  }
}

const userDoc = (base, uid, path) => `${base}/documents/users/${uid}/${path}`;

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/** The id when the journal exists, or the response that says why not. */
async function wantedJournal(body, ctx) {
  const journalId = typeof body?.journalId === 'string' ? body.journalId : '';
  if (!JOURNAL_RE.test(journalId)) return { response: json(ctx.cors, 400, { error: 'journalId is required' }) };
  const journal = await readDoc(ctx.fetchFn, ctx.auth.admin, userDoc(ctx.base, ctx.auth.uid, `journals/${journalId}`));
  return journal ? { journalId } : { response: json(ctx.cors, 404, { error: 'journal not found' }) };
}

async function createConnection(request, ctx) {
  const body = await readBody(request);
  if (!body) return json(ctx.cors, 400, { error: 'invalid JSON' });
  const from = body.from == null ? 'now' : String(body.from);
  if (!Object.hasOwn(SINCE_DAYS, from)) return json(ctx.cors, 400, { error: 'from must be now, 30d or 365d' });
  const journal = await wantedJournal(body, ctx);
  if (journal.response) return journal.response;
  const limited = await keyMintLimit(ctx);
  if (limited) return limited;
  const active = (await listKeyDocs(ctx)).filter((row) => row.scope === MT5_KEY_SCOPE && !row.revokedAt);
  if (active.length >= CONNECTION_LIMIT) return json(ctx.cors, 409, { error: `at most ${CONNECTION_LIMIT} MetaTrader connections` });

  const made = await storeNewKey(ctx, MT5_KEY_PREFIX, {
    name: 'MetaTrader 5',
    scope: MT5_KEY_SCOPE,
    journalId: journal.journalId,
    since: new Date(nowDate(ctx).getTime() - SINCE_DAYS[from] * DAY * 1000),
    // An HTML report is imported with the broker's times read in this zone.
    // It is how a trade that came from a report is recognised later.
    timeZone: isTimeZone(body.timeZone) ? body.timeZone : '',
  });
  if (!made) return json(ctx.cors, 502, { error: 'failed to store key' });
  return json(ctx.cors, 201, { id: made.id, key: made.key, journalId: journal.journalId });
}

/** The caller's own active connection, or the response that says it is gone. */
async function ownConnection(id, ctx) {
  const gone = { response: json(ctx.cors, 404, { error: 'connection not found' }) };
  if (!ID_RE.test(id)) return gone;
  const url = userDoc(ctx.base, ctx.auth.uid, `apiKeys/${id}`);
  const row = await readDoc(ctx.fetchFn, ctx.auth.admin, url);
  return row && row.data.scope === MT5_KEY_SCOPE && !row.data.revokedAt ? { url, row: row.data } : gone;
}

async function moveConnection(id, request, ctx) {
  const own = await ownConnection(id, ctx);
  if (own.response) return own.response;
  const journal = await wantedJournal(await readBody(request), ctx);
  if (journal.response) return journal.response;
  await patchDoc(ctx, own.url, { journalId: journal.journalId, problem: '' });
  return json(ctx.cors, 200, { id, journalId: journal.journalId });
}

async function renewKey(id, ctx) {
  const own = await ownConnection(id, ctx);
  if (own.response) return own.response;
  const limited = await keyMintLimit(ctx);
  if (limited) return limited;
  const made = await indexNewSecret(ctx, id, MT5_KEY_PREFIX, nowDate(ctx));
  if (!made) return json(ctx.cors, 502, { error: 'failed to store key' });
  // The new file is not installed yet, so the screen waits for it again. If the
  // old one sat in the wrong account, that is over too.
  await patchDoc(ctx, own.url, {
    prefix: made.shown, lastSeenAt: null, ...(own.row.problem === 'account' ? { problem: '' } : {}),
  });
  await dropSecrets(ctx, id, made.hash);
  return json(ctx.cors, 200, { id, key: made.secret });
}

/** The account, without its number: a fingerprint and the last digits for the screen. */
async function accountOf({ login, server, company, currency, demo }) {
  return {
    key: (await sha256Hex(`${server.toLowerCase()}|${login}`)).slice(0, 32),
    lastDigits: login.slice(-4),
    broker: company || server,
    currency,
    demo,
  };
}

const secondsOf = (value) => Math.floor(new Date(value || 0).getTime() / 1000) || 0;

/**
 * What was handled lately, one text for each position: "position.leg@closed".
 * The leg is the last one handled. "position.-1@closed" could not be read; it is
 * counted once, and still added if it arrives whole one day.
 */
function readRecent(rows) {
  const recent = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const [, position, leg, closed] = /^(\d+)\.(-?\d+)@(\d+)$/.exec(row) || [];
    if (position) recent.set(position, { leg: Number(leg), closed: Number(closed) });
  }
  return {
    lastLeg: (position) => recent.get(position)?.leg ?? -1,
    knows: (position) => recent.has(position),
    add(position, leg, closed) {
      recent.delete(position);
      recent.set(position, { leg, closed });
    },
    rows: () => [...recent].slice(-RECENT_LIMIT).map(([position, { leg, closed }]) => `${position}.${leg}@${closed}`),
    /** Everything that closed after this is in the list. */
    since: () => (recent.size < RECENT_LIMIT ? 0 : Math.min(...[...recent.values()].map(({ closed }) => closed))),
  };
}

async function receiveTrades(request, deps) {
  const fetchFn = deps.fetchFn || fetch;
  const token = bearer(request);
  if (!KEY_RE.test(token)) return refuse('key');
  const found = await resolveKey(token, { ...deps, fetchFn }, 'mt5');
  if (found.error) return refuse(found.status === 429 ? 'rate' : 'key');
  if (found.key.scope !== MT5_KEY_SCOPE) return refuse('key');
  const { uid, keyId, key: connection, admin } = found;
  const gate = await deps.rateLimit(`rl:mt5:${uid}`, 60);
  if (gate.count > USER_RATE) return refuse('rate');

  if (Number(request.headers.get('Content-Length')) > BODY_LIMIT) return refuse('size');
  const raw = await request.text();
  if (raw.length > BODY_LIMIT) return refuse('size');
  let message = null;
  try { message = readMt5Message(JSON.parse(raw)); } catch { /* answered below */ }
  if (!message) return refuse('data');

  const base = fsBase(deps.projectId);
  const ctx = { ...deps, fetchFn, base, auth: { uid, admin } };
  const now = nowDate(ctx);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const url = userDoc(base, uid, `apiKeys/${keyId}`);
  const save = (fields) => patchDoc(ctx, url, { lastSeenAt: now, program: message.program, ...fields });

  const account = await accountOf(message.account);
  if (connection.account?.key && connection.account.key !== account.key) {
    await save({ problem: 'account' });
    return refuse('account');
  }

  const offset = brokerOffsetMinutes({
    brokerTime: message.brokerTime, computerUtc: message.computerUtc, nowSeconds,
  }) ?? connection.offset ?? null;
  const clock = brokerClock(offset, nowSeconds);
  const since = clock.fromUtc(secondsOf(connection.since || connection.createdAt));
  const heard = { account, problem: '', ...(offset == null ? {} : { offset }) };

  const recent = readRecent(connection.recent);
  const waiting = [];
  let skipped = 0;
  for (const position of message.positions) {
    const read = closedLegs(position);
    if (read.skipped && !recent.knows(position.id)) {
      recent.add(position.id, -1, message.done);
      skipped++;
    }
    for (const leg of read.legs) {
      if (leg.closedAt >= since && leg.index > recent.lastLeg(position.id)) waiting.push({ position, leg });
    }
  }
  const facts = { symbols: message.symbols, currency: account.currency, clock };
  const legs = waiting.slice(0, MESSAGE_LIMIT).map(({ position, leg }) => ({ ...leg, trade: tradeFromLeg(position, leg, facts) }));
  const more = waiting.length > legs.length;

  let added = 0;
  const today = now.toISOString().slice(0, 10);
  const usedToday = connection.dayKey === today ? Number(connection.dayAdded) || 0 : 0;
  if (legs.length) {
    const journal = await readDoc(fetchFn, admin, userDoc(base, uid, `journals/${encodeURIComponent(connection.journalId || '-')}`));
    if (!journal) {
      await save({ ...heard, problem: 'journal' });
      return refuse('journal');
    }
    if (usedToday + legs.length > DAY_LIMIT) {
      await save({ ...heard, problem: 'limit' });
      return refuse('limit');
    }
    added = await writeTrades(ctx, { legs, journalId: connection.journalId, accountKey: account.key, timeZone: connection.timeZone, now });
  }

  for (const leg of legs) recent.add(leg.position, leg.index, leg.closedAt);
  const cursor = Number(connection.cursor) || 0;
  await save({
    ...heard,
    ...(legs.length || skipped ? { recent: recent.rows() } : {}),
    ...(!more && message.done > cursor ? { cursor: message.done } : {}),
    ...(skipped ? { skipped: (Number(connection.skipped) || 0) + skipped } : {}),
    ...(added ? { added: (Number(connection.added) || 0) + added, lastTradeAt: now, dayKey: today, dayAdded: usedToday + added } : {}),
  });

  return lines(200, {
    ok: 1,
    from: message.start ? Math.max(since, cursor - OVERLAP, recent.since()) : undefined,
    added,
    more: more ? 1 : undefined,
  });
}

/** Writes the trades that are not in the journal yet. Returns how many were new. */
async function writeTrades(ctx, { legs, journalId, accountKey, timeZone, now }) {
  const { uid, admin } = ctx.auth;
  // The id comes from the account, the journal and the position, so the same
  // position sent twice, or from two computers, is one document.
  const mark = (await sha256Hex(`${accountKey}|${journalId}`)).slice(0, 12);
  // The journal is in dollars. An account in another money is turned at the rate of the day.
  const trades = await putInDollars(legs.map((leg) => buildStoredTrade(leg.trade, { journalId, now })));
  const rows = legs.map((leg, i) => ({
    id: `mt5_${mark}_${leg.position}${leg.index ? `_${leg.index}` : ''}`,
    fields: encodeFields(withDerivedRiskAmount(trades[i])),
    importKey: reportKey(leg, timeZone),
  }));
  const imported = await alreadyImported(ctx, rows.map((row) => row.importKey).filter(Boolean), journalId);
  const fresh = rows.filter((row) => !imported.has(row.importKey));
  if (!fresh.length) return 0;

  const root = `${ctx.base.slice(ctx.base.indexOf('/projects/') + 1)}/documents/users/${uid}/trades`;
  const res = await fsFetch(ctx.fetchFn, admin, `${ctx.base}/documents:batchWrite`, {
    method: 'POST',
    body: JSON.stringify({
      writes: fresh.map((row) => ({ update: { name: `${root}/${row.id}`, fields: row.fields }, currentDocument: { exists: false } })),
    }),
  });
  if (!res.ok) throw new Error(`trades write ${res.status}`);
  const codes = ((await res.json()).status || []).map((status) => Number(status?.code) || 0);
  // 6 = the trade is already there. 3 = this one trade was refused, and would
  // be refused again. Anything else is the database being busy: the program
  // sends the same positions again and only the missing ones are added.
  const busy = codes.find((code) => code !== 0 && code !== 6 && code !== 3);
  if (busy) throw new Error(`trades write code ${busy}`);
  return codes.filter((code) => code === 0).length;
}

/** The import key an HTML report would have given this position. */
function reportKey(leg, timeZone) {
  const spec = mtInstrumentFor(leg.trade.pair);
  if (!spec || !isTimeZone(timeZone)) return '';
  return mtImportKey(leg.position, spec.symbol, wallClockInZone(leg.openedAt, timeZone));
}

/** Import keys that a report already put in this journal. */
async function alreadyImported(ctx, keys, journalId) {
  const found = new Set();
  for (let i = 0; i < keys.length; i += 30) {
    const rows = await runQuery(ctx.fetchFn, ctx.auth.admin, `${ctx.base}/documents/users/${ctx.auth.uid}:runQuery`, {
      from: [{ collectionId: 'trades' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'importKey' },
          op: 'IN',
          value: { arrayValue: { values: keys.slice(i, i + 30).map((stringValue) => ({ stringValue })) } },
        },
      },
      select: { fields: [{ fieldPath: 'importKey' }, { fieldPath: 'journalId' }] },
      limit: 100,
    });
    for (const row of rows) if (row.data.journalId === journalId) found.add(row.data.importKey);
  }
  return found;
}
