// Interactive Brokers sync through the Flex Web Service.
//
// The user creates a Flex Query (Activity or Trade Confirmation, with the
// Trades section) and a Flex Web Service token in IBKR Client Portal. The
// token can only read reports: it cannot trade or move money. We store the
// token and query id encrypted in KV under `ibkrflex:{uid}`, outside the
// exchange-key index, so the alerts cron never polls IBKR.
//
// A sync is two calls: SendRequest asks IBKR to generate the statement and
// returns a reference code, then GetStatement downloads it (retrying while
// IBKR is still generating). The Worker returns the statement text as is;
// the browser parses it with the same code as the file import
// (src/utils/ibkrFlex.js), so a sync and an upload give the same trades.

export const FLEX_BASE = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService';
export const FLEX_VERSION = '3';
export const IBKR_FLEX_KV_PREFIX = 'ibkrflex:';
export const IBKR_FLEX_TTL = 60 * 60 * 24 * 120; // 120d, refreshed on each sync
export const MAX_STATEMENT_CHARS = 10_000_000;

// IBKR rejects requests without a User-Agent.
const FLEX_HEADERS = { 'User-Agent': 'TradeOS/1.0', Accept: 'application/xml, text/plain, */*' };
const FETCH_TIMEOUT_MS = 20_000;

// Waits between GetStatement attempts while IBKR builds the report. IBKR
// allows one request per second per token, so every wait is above that.
export const STATEMENT_RETRY_WAITS_MS = [1500, 2500, 3500, 5000, 5000, 5000, 5000];

// IBKR error codes, grouped by what the user can do about them.
const RETRY_CODES = new Set(['1001', '1004', '1005', '1006', '1007', '1008', '1009', '1019', '1021']);
const CODE_MAP = {
  1010: 'query_invalid', // legacy Flex Query
  1011: 'token_invalid', // service account inactive
  1012: 'token_expired',
  1013: 'ip_restricted',
  1014: 'query_invalid',
  1015: 'token_invalid',
  1016: 'token_invalid', // account invalid
  1018: 'ibkr_rate_limited',
};

export class IbkrFlexError extends Error {
  constructor(code, ibkrCode = '') {
    super(code);
    this.name = 'IbkrFlexError';
    this.code = code;
    this.ibkrCode = String(ibkrCode || '');
  }
}

// One fixed sentence per reason. Never the token or IBKR's raw reply.
const ERROR_BODIES = {
  unauthorized: { status: 401, message: 'יש להתחבר מחדש.' },
  service_unavailable: { status: 503, message: 'החיבור ל-Interactive Brokers לא זמין כרגע. נסה שוב מאוחר יותר.' },
  missing_fields: { status: 400, message: 'חסרים Token או Query ID.' },
  invalid_format: { status: 400, message: 'ה-Token או ה-Query ID לא בפורמט הנכון. העתק אותם שוב מ-IBKR.' },
  rate_limited: { status: 429, message: 'יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.' },
  token_invalid: { status: 400, message: 'ה-Token לא תקין. העתק אותו שוב מ-Flex Web Service.' },
  token_expired: { status: 400, message: 'תוקף ה-Token פג. צור Token חדש ב-Flex Web Service.' },
  query_invalid: { status: 400, message: 'ה-Query ID לא נמצא. בדוק את המספר תחת Flex Queries.' },
  ip_restricted: { status: 400, message: 'ל-Token יש הגבלת IP. צור Token בלי הגבלת IP.' },
  ibkr_busy: { status: 503, message: 'IBKR עדיין מכין את הדוח. נסה שוב בעוד דקה.' },
  ibkr_rate_limited: { status: 429, message: 'IBKR מגביל את קצב הבקשות. נסה שוב בעוד דקה.' },
  provider_unavailable: { status: 502, message: 'לא הצלחנו להתחבר ל-Interactive Brokers. נסה שוב מאוחר יותר.' },
  not_connected: { status: 409, message: 'Interactive Brokers לא מחובר. חבר אותו מחדש.' },
  statement_too_large: { status: 413, message: 'הדוח גדול מדי. קצר את התקופה ב-Flex Query ונסה שוב.' },
};

export function ibkrFlexErrorBody(code) {
  const body = ERROR_BODIES[code] || ERROR_BODIES.provider_unavailable;
  return { status: body.status, body: { error: ERROR_BODIES[code] ? code : 'provider_unavailable', message: body.message } };
}

// Formats accepted before anything is sent to IBKR (also keeps them out of
// the query string as anything but plain characters).
export const validFlexToken = (t) => /^[A-Za-z0-9]{10,64}$/.test(String(t || ''));
export const validFlexQueryId = (q) => /^\d{1,12}$/.test(String(q || ''));

function readTag(xml, tag) {
  const m = String(xml || '').match(new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`));
  return m ? m[1] : '';
}

// The small status reply IBKR sends from SendRequest, and from GetStatement
// when the statement is not ready or the request failed.
export function readFlexResponse(text) {
  const xml = String(text || '');
  if (!/<FlexStatementResponse[\s>]/.test(xml)) return null;
  return {
    status: readTag(xml, 'Status'),
    referenceCode: readTag(xml, 'ReferenceCode'),
    url: readTag(xml, 'Url'),
    errorCode: readTag(xml, 'ErrorCode'),
    errorMessage: readTag(xml, 'ErrorMessage'),
  };
}

function errorFromResponse(res) {
  const code = res?.errorCode || '';
  if (RETRY_CODES.has(code)) return new IbkrFlexError('ibkr_busy', code);
  return new IbkrFlexError(CODE_MAP[code] || 'provider_unavailable', code);
}

// Only follow the GetStatement URL IBKR gives when it is an IBKR host.
export function statementUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && (u.hostname === 'interactivebrokers.com' || u.hostname.endsWith('.interactivebrokers.com'))) {
      return `${u.origin}${u.pathname}`;
    }
  } catch {
    // fall through to the default
  }
  return `${FLEX_BASE}/GetStatement`;
}

async function flexGet(url, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(url, { headers: FLEX_HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    throw new IbkrFlexError('provider_unavailable');
  }
  if (!res.ok) throw new IbkrFlexError(res.status === 429 ? 'ibkr_rate_limited' : 'provider_unavailable');
  return res.text();
}

// Step 1: ask IBKR to generate the statement. Also how a new token and query
// id are checked on connect.
export async function sendFlexRequest({ token, queryId, fetchImpl = fetch }) {
  const qs = new URLSearchParams({ t: token, q: queryId, v: FLEX_VERSION });
  const text = await flexGet(`${FLEX_BASE}/SendRequest?${qs}`, fetchImpl);
  const res = readFlexResponse(text);
  if (!res) throw new IbkrFlexError('provider_unavailable');
  if (res.status !== 'Success' || !res.referenceCode) throw errorFromResponse(res);
  return { referenceCode: res.referenceCode, url: statementUrl(res.url) };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Step 2: download the statement, retrying while IBKR is still building it.
export async function getFlexStatement({
  token, referenceCode, url = `${FLEX_BASE}/GetStatement`, fetchImpl = fetch, sleep = defaultSleep,
  waits = STATEMENT_RETRY_WAITS_MS,
}) {
  const qs = new URLSearchParams({ t: token, q: referenceCode, v: FLEX_VERSION });
  for (let attempt = 0; ; attempt++) {
    const text = await flexGet(`${statementUrl(url)}?${qs}`, fetchImpl);
    const res = readFlexResponse(text);
    if (!res) {
      if (text.length > MAX_STATEMENT_CHARS) throw new IbkrFlexError('statement_too_large');
      return text;
    }
    const err = errorFromResponse(res);
    if (err.code !== 'ibkr_busy' || attempt >= waits.length) throw err;
    await sleep(waits[attempt]);
  }
}

export async function fetchFlexStatement({ token, queryId, fetchImpl = fetch, sleep = defaultSleep, waits }) {
  const { referenceCode, url } = await sendFlexRequest({ token, queryId, fetchImpl });
  // IBKR allows one request per second per token.
  await sleep(1100);
  return getFlexStatement({ token, referenceCode, url, fetchImpl, sleep, waits });
}

const codeOf = (err) => (err instanceof IbkrFlexError ? err.code : 'provider_unavailable');

// Routes under /broker/ibkr/. Returns null for any other path. `deps` keeps
// this module free of index.js internals so it can be tested on its own:
//   env, cors, verifyUid(request) -> uid|null, encrypt(obj) -> blob,
//   decrypt(blob) -> obj|null, durableBump, bumpWindow, sha256Hex,
//   fetchImpl, sleep
export async function handleIbkrFlexRoute(request, path, deps) {
  if (!path.startsWith('/broker/ibkr/')) return null;
  const { env, cors = {}, fetchImpl = fetch, sleep = defaultSleep } = deps;
  const json = (status, body) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  });
  const fail = (code) => {
    const { status, body } = ibkrFlexErrorBody(code);
    return json(status, body);
  };

  const uid = await deps.verifyUid(request);
  if (!uid) return fail('unauthorized');
  const kvKey = `${IBKR_FLEX_KV_PREFIX}${uid}`;
  const loadCreds = async () => {
    const raw = await env.ALERTS_KV.get(kvKey);
    const creds = raw ? await deps.decrypt(raw) : null;
    return creds?.token && creds?.queryId ? { raw, creds } : null;
  };

  if (request.method === 'POST' && path === '/broker/ibkr/connect') {
    if (!env.CREDS_ENCRYPTION_KEY) return fail('service_unavailable');
    const body = await request.json().catch(() => ({}));
    const token = String(body?.token || '').trim();
    const queryId = String(body?.queryId || '').trim();
    if (!token || !queryId) return fail('missing_fields');
    if (!validFlexToken(token) || !validFlexQueryId(queryId)) return fail('invalid_format');
    // A few attempts per hour, per user and per IP, before IBKR is called.
    const uidHits = await deps.durableBump(env, uid, `ibkrconnect:${uid}`, 3600);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipName = `rlip:${(await deps.sha256Hex(ip)).slice(0, 32)}`;
    const ipHits = await deps.durableBump(env, ipName, 'ibkrconnect', 3600);
    if (uidHits == null || ipHits == null) return fail('service_unavailable');
    if (uidHits > 5 || ipHits > 10) return fail('rate_limited');
    try {
      await sendFlexRequest({ token, queryId, fetchImpl });
    } catch (err) {
      console.warn('ibkr flex connect rejected', JSON.stringify({ uid, code: codeOf(err), ibkr: err?.ibkrCode || '' }));
      return fail(codeOf(err));
    }
    try {
      const blob = await deps.encrypt({ token, queryId, connectedAt: Date.now() });
      await env.ALERTS_KV.put(kvKey, blob, { expirationTtl: IBKR_FLEX_TTL });
    } catch {
      return fail('service_unavailable');
    }
    return json(200, { ok: true, queryId });
  }

  // Connected or not, and the query id (not a secret). Never the token.
  if (request.method === 'GET' && path === '/broker/ibkr/status') {
    const found = await loadCreds();
    return json(200, { connected: !!found, queryId: found?.creds.queryId || null });
  }

  if (request.method === 'POST' && path === '/broker/ibkr/disconnect') {
    await env.ALERTS_KV.delete(kvKey);
    return json(200, { ok: true });
  }

  if (request.method === 'POST' && path === '/broker/ibkr/sync') {
    // IBKR allows 10 requests a minute per token and a sync makes several.
    const rl = await deps.bumpWindow(env, `rl:ibkr:${uid}`, 120);
    if (rl.count > 4) return fail('rate_limited');
    const found = await loadCreds();
    if (!found) return fail('not_connected');
    let statement;
    try {
      statement = await fetchFlexStatement({ token: found.creds.token, queryId: found.creds.queryId, fetchImpl, sleep });
    } catch (err) {
      console.warn('ibkr flex sync failed', JSON.stringify({ uid, code: codeOf(err), ibkr: err?.ibkrCode || '' }));
      return fail(codeOf(err));
    }
    // Keep the connection alive while it is used.
    await env.ALERTS_KV.put(kvKey, found.raw, { expirationTtl: IBKR_FLEX_TTL }).catch(() => {});
    return json(200, { ok: true, statement, fetchedAt: Date.now() });
  }

  return json(404, { error: 'not_found' });
}
