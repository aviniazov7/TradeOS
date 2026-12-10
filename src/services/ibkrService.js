import { auth } from './firebase';

// Interactive Brokers sync (Flex Web Service). The Flex token is sent to the
// Worker once, on connect, and stored there encrypted. A sync sends nothing
// but the session: the Worker downloads the statement and returns its text,
// which the browser parses with the file-import code (src/utils/ibkrFlex.js).

const WORKER_URL =
  import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';

const FALLBACK = 'לא הצלחנו להתחבר ל-Interactive Brokers. נסה שוב מאוחר יותר.';

// Same format checks as the Worker (worker/ibkrFlex.js), so a typo shows
// before anything is sent.
export const validFlexToken = (t) => /^[A-Za-z0-9]{10,64}$/.test(String(t || ''));
export const validFlexQueryId = (q) => /^\d{1,12}$/.test(String(q || ''));

// Reasons that need the user to reconnect with a new token or query id.
export const IBKR_RECONNECT_CODES = new Set(['token_invalid', 'token_expired', 'query_invalid', 'ip_restricted', 'not_connected']);

function ibkrError(data) {
  const err = new Error(data?.message || FALLBACK);
  err.code = data?.error || 'provider_unavailable';
  return err;
}

async function call(path, { method = 'POST', body, timeoutMs }) {
  const token = await auth.currentUser?.getIdToken();
  let res;
  try {
    res = await fetch(`${WORKER_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw ibkrError(null);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw ibkrError(data);
  return data;
}

export function connectIbkrFlex({ token, queryId }) {
  return call('/broker/ibkr/connect', { body: { token, queryId }, timeoutMs: 30_000 });
}

export function getIbkrFlexStatus() {
  return call('/broker/ibkr/status', { method: 'GET', timeoutMs: 8_000 });
}

export function disconnectIbkrFlex() {
  return call('/broker/ibkr/disconnect', { body: {}, timeoutMs: 8_000 });
}

// IBKR can take a while to build the report; the Worker retries for up to
// about half a minute.
export async function syncIbkrFlexStatement() {
  const data = await call('/broker/ibkr/sync', { body: {}, timeoutMs: 75_000 });
  return String(data.statement || '');
}
