// Live wallet balance for a connected exchange, read with the user's stored
// (read-only) API key. Used by POST /exchange/balance (the app) and by
// GET /api/v1/stats and the MCP get_stats tool, so both show the same number.
import { bybitWalletSummary, classifyExchangeAuthError } from './exchangeNormalize.js';

export const LIVE_BALANCE_EXCHANGES = new Set(['bybit', 'mexc', 'okx', 'bitget']);

export class UnsupportedExchangeError extends Error {
  constructor(exchange) {
    super('Exchange not supported');
    this.name = 'UnsupportedExchangeError';
    this.exchange = exchange;
  }
}

const enc = new TextEncoder();

async function hmacBytes(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}

async function hmacHex(secret, msg) {
  return Array.from(await hmacBytes(secret, msg)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacB64(secret, msg) {
  return btoa(String.fromCharCode(...await hmacBytes(secret, msg)));
}

/**
 * Read the wallet for one exchange.
 * Returns `{ balance, equity }`. `equity` is null except on Bybit, where
 * `balance` is the wallet balance (no unrealized P&L) and `equity` adds the
 * open positions. Throws on an exchange error, and throws
 * UnsupportedExchangeError for an exchange this module does not read.
 */
export async function readExchangeBalance(exchange, creds, { fetchFn = fetch } = {}) {
  if (!LIVE_BALANCE_EXCHANGES.has(exchange)) throw new UnsupportedExchangeError(exchange);
  const { apiKey, apiSecret, passphrase } = creds;
  let balance = 0;
  let equity = null;

  if (exchange === 'bybit') {
    const recvWindow = '5000';
    const wallet = async (accountType) => {
      const ts = Date.now().toString();
      const qs = `accountType=${accountType}`;
      const sig = await hmacHex(apiSecret, ts + apiKey + recvWindow + qs);
      const res = await fetchFn(`https://api.bybit.com/v5/account/wallet-balance?${qs}`, {
        headers: { 'X-BAPI-API-KEY': apiKey, 'X-BAPI-TIMESTAMP': ts, 'X-BAPI-SIGN': sig, 'X-BAPI-RECV-WINDOW': recvWindow },
      });
      return res.json();
    };
    // Unified account first. A Classic account has its futures money in
    // CONTRACT, and UNIFIED returns nothing (or 0) for it — the card then
    // showed $0.00 for a funded account. So fall back to CONTRACT unless
    // the key itself is the problem.
    const uni = await wallet('UNIFIED');
    const uniAuth = uni.retCode !== 0 && classifyExchangeAuthError('bybit', uni.retCode, uni.retMsg);
    if (uniAuth) throw new Error(`Bybit ${uni.retCode}: ${uni.retMsg || 'error'}`);
    const uniWallet = uni.retCode === 0 ? bybitWalletSummary(uni.result?.list) : null;
    let picked = uniWallet && (uniWallet.balance || uniWallet.equity) ? uniWallet : null;
    if (!picked) {
      const classic = await wallet('CONTRACT').catch(() => null);
      const classicWallet = classic?.retCode === 0 ? bybitWalletSummary(classic.result?.list) : null;
      picked = classicWallet || uniWallet;
      if (!picked) throw new Error(`Bybit ${uni.retCode}: ${uni.retMsg || 'no wallet data'}`);
    }
    balance = picked.balance;
    equity = picked.equity;
  } else if (exchange === 'mexc') {
    const ts = String(Date.now());
    const sig = await hmacHex(apiSecret, apiKey + ts);
    const res = await fetchFn('https://contract.mexc.com/api/v1/private/account/assets', {
      headers: { ApiKey: apiKey, 'Request-Time': ts, Signature: sig, 'Content-Type': 'application/json' },
    });
    const data = await res.json();
    if (!(data.success === true || data.code === 0)) throw new Error(`MEXC ${data.code}: ${data.message || data.msg || 'error'}`);
    const rawList = Array.isArray(data.data) ? data.data : (data.data?.list || []);
    // Sum equity across stablecoin assets (USDT/USDC) as USD-equivalent
    for (const a of rawList) {
      const cur = (a.currency || a.coin || '').toUpperCase();
      if (cur === 'USDT' || cur === 'USDC') {
        balance += parseFloat(a.equity || a.available || 0) || 0;
      }
    }
  } else if (exchange === 'okx') {
    const ts = new Date().toISOString();
    const p = '/api/v5/account/balance';
    const sign = await hmacB64(apiSecret, ts + 'GET' + p);
    const res = await fetchFn(`https://www.okx.com${p}`, {
      headers: { 'OK-ACCESS-KEY': apiKey, 'OK-ACCESS-SIGN': sign, 'OK-ACCESS-TIMESTAMP': ts, 'OK-ACCESS-PASSPHRASE': passphrase || '', 'Content-Type': 'application/json' },
    });
    const data = await res.json();
    if (data.code !== '0') throw new Error(`OKX ${data.code}: ${data.msg || 'error'}`);
    balance = parseFloat(data.data?.[0]?.totalEq) || 0;
  } else if (exchange === 'bitget') {
    const ts = String(Date.now());
    const p = '/api/v2/mix/account/accounts?productType=USDT-FUTURES';
    const sign = await hmacB64(apiSecret, ts + 'GET' + p);
    const res = await fetchFn(`https://api.bitget.com${p}`, {
      headers: { 'ACCESS-KEY': apiKey, 'ACCESS-SIGN': sign, 'ACCESS-TIMESTAMP': ts, 'ACCESS-PASSPHRASE': passphrase || '', 'Content-Type': 'application/json' },
    });
    const data = await res.json();
    if (data.code !== '00000') throw new Error(`Bitget ${data.code}: ${data.msg || 'error'}`);
    const list = Array.isArray(data.data) ? data.data : [];
    for (const a of list) {
      balance += parseFloat(a.usdtEquity || a.equity || 0) || 0;
    }
  }

  return { balance, equity };
}

// Where the relay object is placed. Bybit is based in Dubai, and the app's
// own calls from Israel already work, so the Middle East is the region tried.
// Cloudflare treats the hint as a preference, not a guarantee.
export const RELAY_LOCATION_HINT = 'me';

// Stub for the user's relay object, or null when the binding is missing
// (the cron worker and tests have none). One object per uid, so no single
// object carries every user's calls.
export function exchangeRelayStub(namespace, uid) {
  if (!namespace?.idFromName || !namespace?.get) return null;
  try {
    return namespace.get(namespace.idFromName(`relay:${uid}`), { locationHint: RELAY_LOCATION_HINT });
  } catch {
    return null;
  }
}

/**
 * Read the wallet here first, and through the relay object when that fails
 * for a reason other than the key (a country block shows up as an exchange
 * error, not a key error). A key problem is returned as is: the relay would
 * only repeat it. When the relay also fails, the first error is thrown.
 */
export async function readExchangeBalanceWithRelay(exchange, creds, { relay = null, fetchFn = fetch } = {}) {
  try {
    return await readExchangeBalance(exchange, creds, { fetchFn });
  } catch (err) {
    if (!relay || err instanceof UnsupportedExchangeError) throw err;
    if (classifyExchangeAuthError(exchange, null, err?.message)) throw err;
    let relayed = null;
    try {
      relayed = await relay.balance(exchange, creds);
    } catch {
      relayed = null;
    }
    if (relayed?.ok) {
      const balance = Number(relayed.balance);
      const equity = relayed.equity == null ? null : Number(relayed.equity);
      if (Number.isFinite(balance)) return { balance, equity: Number.isFinite(equity) ? equity : null };
    }
    if (relayed && !relayed.ok && classifyExchangeAuthError(exchange, null, relayed.message)) {
      throw new Error(relayed.message);
    }
    throw err;
  }
}

// Same per-user limit as POST /exchange/balance, on the same counter.
export const EXCHANGE_READS_PER_MINUTE = 30;

/**
 * Wallet for the public API and MCP (`GET /api/v1/stats`), keyed by the uid
 * the API key or token resolved to. Returns `{ balance, equity }` when the
 * wallet was read, `null` when the exchange is not one we read or has no
 * stored key, and `{ error }` when the read was rate limited or failed
 * (`rate_limited`, a key problem such as `key_expired`, or `exchange_error`).
 */
export async function linkedExchangeBalance(uid, rawExchange, { resolveCreds, rateLimit, relay = null, fetchFn = fetch }) {
  const exchange = String(rawExchange || '').trim().toLowerCase();
  if (!LIVE_BALANCE_EXCHANGES.has(exchange)) return null;
  const creds = await resolveCreds(uid, exchange);
  if (!creds) return null;
  const gate = await rateLimit(`rl:exch:${uid}`, 60);
  if (gate.count > EXCHANGE_READS_PER_MINUTE) return { error: 'rate_limited' };
  try {
    return await readExchangeBalanceWithRelay(exchange, creds, { relay, fetchFn });
  } catch (err) {
    return { error: classifyExchangeAuthError(exchange, null, err?.message) || 'exchange_error' };
  }
}
