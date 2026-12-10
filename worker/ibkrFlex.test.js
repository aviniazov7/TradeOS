import { describe, expect, it, vi } from 'vitest';
import {
  FLEX_BASE,
  IBKR_FLEX_TTL,
  IbkrFlexError,
  fetchFlexStatement,
  getFlexStatement,
  handleIbkrFlexRoute,
  ibkrFlexErrorBody,
  readFlexResponse,
  sendFlexRequest,
  statementUrl,
  validFlexQueryId,
  validFlexToken,
} from './ibkrFlex';

// Synthetic values only.
const TOKEN = '111122223333444455556666';
const QUERY = '987654';
const REF = '5550001112';

const ok = (refCode = REF, url = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement') =>
  `<FlexStatementResponse timestamp="10 December, 2026 09:00 AM EST"><Status>Success</Status><ReferenceCode>${refCode}</ReferenceCode><Url>${url}</Url></FlexStatementResponse>`;
const fail = (code, msg = 'Synthetic error') =>
  `<FlexStatementResponse timestamp="10 December, 2026 09:00 AM EST"><Status>Fail</Status><ErrorCode>${code}</ErrorCode><ErrorMessage>${msg}</ErrorMessage></FlexStatementResponse>`;
const STATEMENT = '<FlexQueryResponse queryName="TradeOS" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000000"><Trades /></FlexStatement></FlexStatements></FlexQueryResponse>';

// Answers each call with the next reply; records URLs and headers.
function fakeFetch(...replies) {
  const calls = [];
  const fn = vi.fn(async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers || {} });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    if (next && typeof next === 'object') return { ok: next.ok, status: next.status, text: async () => next.body || '' };
    return { ok: true, status: 200, text: async () => next };
  });
  fn.calls = calls;
  return fn;
}

const noSleep = vi.fn(async () => {});

describe('Flex replies', () => {
  it('reads the status reply and ignores a real statement', () => {
    expect(readFlexResponse(ok())).toMatchObject({ status: 'Success', referenceCode: REF });
    expect(readFlexResponse(fail('1019'))).toMatchObject({ status: 'Fail', errorCode: '1019' });
    expect(readFlexResponse(STATEMENT)).toBeNull();
    expect(readFlexResponse('')).toBeNull();
  });

  it('follows the GetStatement URL only on an IBKR host', () => {
    expect(statementUrl('https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement?x=1'))
      .toBe('https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement');
    expect(statementUrl('https://evil.example.com/GetStatement')).toBe(`${FLEX_BASE}/GetStatement`);
    expect(statementUrl('https://interactivebrokers.com.evil.example/GetStatement')).toBe(`${FLEX_BASE}/GetStatement`);
    expect(statementUrl('http://ndcdyn.interactivebrokers.com/GetStatement')).toBe(`${FLEX_BASE}/GetStatement`);
    expect(statementUrl('not a url')).toBe(`${FLEX_BASE}/GetStatement`);
  });

  it('checks the token and query id format', () => {
    expect(validFlexToken(TOKEN)).toBe(true);
    expect(validFlexToken('short')).toBe(false);
    expect(validFlexToken('1111&q=1;2222')).toBe(false);
    expect(validFlexQueryId(QUERY)).toBe(true);
    expect(validFlexQueryId('12a')).toBe(false);
    expect(validFlexQueryId('')).toBe(false);
  });

  it('gives a fixed Hebrew sentence per reason, and a safe default', () => {
    expect(ibkrFlexErrorBody('token_expired')).toMatchObject({ status: 400, body: { error: 'token_expired' } });
    expect(ibkrFlexErrorBody('not_connected').status).toBe(409);
    expect(ibkrFlexErrorBody('whatever')).toMatchObject({ status: 502, body: { error: 'provider_unavailable' } });
  });
});

describe('sendFlexRequest', () => {
  it('asks for the statement with version 3 and a User-Agent', async () => {
    const f = fakeFetch(ok());
    await expect(sendFlexRequest({ token: TOKEN, queryId: QUERY, fetchImpl: f })).resolves.toEqual({
      referenceCode: REF,
      url: 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement',
    });
    const u = new URL(f.calls[0].url);
    expect(`${u.origin}${u.pathname}`).toBe(`${FLEX_BASE}/SendRequest`);
    expect(Object.fromEntries(u.searchParams)).toEqual({ t: TOKEN, q: QUERY, v: '3' });
    expect(f.calls[0].headers['User-Agent']).toMatch(/^TradeOS/);
  });

  it.each([
    ['1015', 'token_invalid'],
    ['1011', 'token_invalid'],
    ['1012', 'token_expired'],
    ['1014', 'query_invalid'],
    ['1010', 'query_invalid'],
    ['1013', 'ip_restricted'],
    ['1018', 'ibkr_rate_limited'],
    ['1009', 'ibkr_busy'],
    ['1020', 'provider_unavailable'],
  ])('maps IBKR error %s to %s', async (ibkr, code) => {
    const err = await sendFlexRequest({ token: TOKEN, queryId: QUERY, fetchImpl: fakeFetch(fail(ibkr)) }).catch((e) => e);
    expect(err).toBeInstanceOf(IbkrFlexError);
    expect(err.code).toBe(code);
    expect(err.ibkrCode).toBe(ibkr);
  });

  it('treats a network error, an HTTP error or a strange reply as unavailable', async () => {
    for (const reply of [new Error('offline'), { ok: false, status: 500 }, '<html>maintenance</html>']) {
      const err = await sendFlexRequest({ token: TOKEN, queryId: QUERY, fetchImpl: fakeFetch(reply) }).catch((e) => e);
      expect(err.code).toBe('provider_unavailable');
    }
    const limited = await sendFlexRequest({ token: TOKEN, queryId: QUERY, fetchImpl: fakeFetch({ ok: false, status: 429 }) }).catch((e) => e);
    expect(limited.code).toBe('ibkr_rate_limited');
  });
});

describe('getFlexStatement', () => {
  it('retries while IBKR is generating, then returns the statement', async () => {
    const f = fakeFetch(fail('1019'), fail('1019'), STATEMENT);
    const sleep = vi.fn(async () => {});
    await expect(getFlexStatement({ token: TOKEN, referenceCode: REF, fetchImpl: f, sleep, waits: [10, 20, 30] })).resolves.toBe(STATEMENT);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([10, 20]);
    const u = new URL(f.calls[0].url);
    expect(Object.fromEntries(u.searchParams)).toEqual({ t: TOKEN, q: REF, v: '3' });
  });

  it('gives up as busy after the last wait', async () => {
    const f = fakeFetch(fail('1019'), fail('1019'), fail('1019'));
    const err = await getFlexStatement({ token: TOKEN, referenceCode: REF, fetchImpl: f, sleep: noSleep, waits: [1, 1] }).catch((e) => e);
    expect(err.code).toBe('ibkr_busy');
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('does not retry an error the user has to fix', async () => {
    const f = fakeFetch(fail('1012'));
    const err = await getFlexStatement({ token: TOKEN, referenceCode: REF, fetchImpl: f, sleep: noSleep, waits: [1, 1] }).catch((e) => e);
    expect(err.code).toBe('token_expired');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('refuses a statement that is too large', async () => {
    const huge = `<FlexQueryResponse>${'x'.repeat(10_000_001)}</FlexQueryResponse>`;
    const err = await getFlexStatement({ token: TOKEN, referenceCode: REF, fetchImpl: fakeFetch(huge), sleep: noSleep }).catch((e) => e);
    expect(err.code).toBe('statement_too_large');
  });

  it('downloads from the URL IBKR named in step 1', async () => {
    const other = 'https://gdcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement';
    const f = fakeFetch(ok(REF, other), STATEMENT);
    await expect(fetchFlexStatement({ token: TOKEN, queryId: QUERY, fetchImpl: f, sleep: noSleep })).resolves.toBe(STATEMENT);
    expect(f.calls[1].url.startsWith(`${other}?`)).toBe(true);
  });
});

// ── Routes ──────────────────────────────────────────────────────────────────

function memoryKv() {
  const store = new Map();
  return {
    store,
    get: vi.fn(async (k) => (store.has(k) ? store.get(k).value : null)),
    put: vi.fn(async (k, value, opts) => { store.set(k, { value, opts }); }),
    delete: vi.fn(async (k) => { store.delete(k); }),
  };
}

function setup({ uid = 'uid_test_123', fetchReplies = [], hits = 1, windowCount = 1, key = 'k' } = {}) {
  const kv = memoryKv();
  const fetchImpl = fakeFetch(...fetchReplies);
  const deps = {
    env: { ALERTS_KV: kv, CREDS_ENCRYPTION_KEY: key },
    cors: { 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' },
    verifyUid: vi.fn(async () => uid),
    // Stand-in "encryption": the real one is AES-GCM in index.js.
    encrypt: vi.fn(async (obj) => `enc:${JSON.stringify(obj)}`),
    decrypt: vi.fn(async (raw) => (raw.startsWith('enc:') ? JSON.parse(raw.slice(4)) : null)),
    durableBump: vi.fn(async () => hits),
    bumpWindow: vi.fn(async () => ({ count: windowCount, durable: true })),
    sha256Hex: vi.fn(async () => 'a'.repeat(64)),
    fetchImpl,
    sleep: noSleep,
  };
  return { kv, fetchImpl, deps };
}

const req = (method, path, body) => new Request(`https://worker.test${path}`, {
  method,
  headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

async function call(deps, method, path, body) {
  const res = await handleIbkrFlexRoute(req(method, path, body), path, deps);
  return { status: res.status, body: await res.json(), headers: res.headers };
}

describe('IBKR routes', () => {
  it('ignores other paths and rejects a caller without a session', async () => {
    const { deps } = setup();
    expect(await handleIbkrFlexRoute(req('GET', '/exchange/sync'), '/exchange/sync', deps)).toBeNull();
    deps.verifyUid.mockResolvedValueOnce(null);
    expect((await call(deps, 'GET', '/broker/ibkr/status')).status).toBe(401);
    expect((await call(deps, 'GET', '/broker/ibkr/nope')).status).toBe(404);
  });

  it('connects: checks the token with IBKR, stores it encrypted, never echoes it', async () => {
    const { kv, fetchImpl, deps } = setup({ fetchReplies: [ok()] });
    const res = await call(deps, 'POST', '/broker/ibkr/connect', { token: ` ${TOKEN} `, queryId: QUERY });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, queryId: QUERY });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tradeoslive.web.app');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const saved = kv.store.get('ibkrflex:uid_test_123');
    expect(saved.opts).toEqual({ expirationTtl: IBKR_FLEX_TTL });
    expect(deps.encrypt).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN, queryId: QUERY }));
    expect(saved.value.startsWith('enc:')).toBe(true);
  });

  it('does not store a token IBKR rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { kv, deps } = setup({ fetchReplies: [fail('1015')] });
    const res = await call(deps, 'POST', '/broker/ibkr/connect', { token: TOKEN, queryId: QUERY });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('token_invalid');
    expect(res.body.message).toContain('Token');
    expect(kv.store.size).toBe(0);
    // The log names the reason, never the token.
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    warn.mockRestore();
  });

  it('checks fields, format, limits and the encryption key before calling IBKR', async () => {
    const cases = [
      [{}, {}, 400, 'missing_fields'],
      [{}, { token: 'bad token!', queryId: QUERY }, 400, 'invalid_format'],
      [{}, { token: TOKEN, queryId: 'abc' }, 400, 'invalid_format'],
      [{ hits: 6 }, { token: TOKEN, queryId: QUERY }, 429, 'rate_limited'],
      [{ hits: null }, { token: TOKEN, queryId: QUERY }, 503, 'service_unavailable'],
      [{ key: '' }, { token: TOKEN, queryId: QUERY }, 503, 'service_unavailable'],
    ];
    for (const [opts, body, status, error] of cases) {
      const { fetchImpl, deps } = setup(opts);
      const res = await call(deps, 'POST', '/broker/ibkr/connect', body);
      expect([res.status, res.body.error]).toEqual([status, error]);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it('reports the connection without the token, and disconnects', async () => {
    const { kv, deps } = setup();
    expect((await call(deps, 'GET', '/broker/ibkr/status')).body).toEqual({ connected: false, queryId: null });
    kv.store.set('ibkrflex:uid_test_123', { value: `enc:${JSON.stringify({ token: TOKEN, queryId: QUERY })}` });
    const status = await call(deps, 'GET', '/broker/ibkr/status');
    expect(status.body).toEqual({ connected: true, queryId: QUERY });
    expect(JSON.stringify(status.body)).not.toContain(TOKEN);
    expect((await call(deps, 'POST', '/broker/ibkr/disconnect')).body).toEqual({ ok: true });
    expect(kv.store.has('ibkrflex:uid_test_123')).toBe(false);
  });

  it('syncs: returns the statement and keeps the connection alive', async () => {
    const { kv, fetchImpl, deps } = setup({ fetchReplies: [ok(), fail('1019'), STATEMENT] });
    const blob = `enc:${JSON.stringify({ token: TOKEN, queryId: QUERY })}`;
    kv.store.set('ibkrflex:uid_test_123', { value: blob });
    const res = await call(deps, 'POST', '/broker/ibkr/sync');
    expect(res.status).toBe(200);
    expect(res.body.statement).toBe(STATEMENT);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(deps.bumpWindow).toHaveBeenCalledWith(deps.env, 'rl:ibkr:uid_test_123', 120);
    expect(kv.store.get('ibkrflex:uid_test_123')).toEqual({ value: blob, opts: { expirationTtl: IBKR_FLEX_TTL } });
  });

  it('asks to reconnect when nothing is stored, and limits sync bursts', async () => {
    const { deps } = setup();
    const res = await call(deps, 'POST', '/broker/ibkr/sync');
    expect([res.status, res.body.error]).toEqual([409, 'not_connected']);
    const limited = setup({ windowCount: 5 });
    expect((await call(limited.deps, 'POST', '/broker/ibkr/sync')).status).toBe(429);
    expect(limited.fetchImpl).not.toHaveBeenCalled();
  });

  it('passes an expired token through as a reason the user can act on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { kv, deps } = setup({ fetchReplies: [fail('1012')] });
    kv.store.set('ibkrflex:uid_test_123', { value: `enc:${JSON.stringify({ token: TOKEN, queryId: QUERY })}` });
    const res = await call(deps, 'POST', '/broker/ibkr/sync');
    expect([res.status, res.body.error]).toEqual([400, 'token_expired']);
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
    warn.mockRestore();
  });
});
