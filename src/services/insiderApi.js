const WORKER_URL = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';

// Open-market insider buys and sells (SEC Form 4) →
// { trades, updatedAt, error }. Never throws: the tab shows a message instead.
export async function fetchInsiderTrades({ signal } = {}) {
  try {
    const res = await fetch(`${WORKER_URL}/insider/latest`, { signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { trades: [], updatedAt: null, error: data?.error || `http_${res.status}` };
    // A Worker without this route answers 200 with plain text: that is a
    // failure, not "no insider trades".
    if (!Array.isArray(data?.trades)) return { trades: [], updatedAt: null, error: 'bad_response' };
    return {
      trades: data.trades,
      updatedAt: data?.updatedAt || null,
      error: null,
    };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return { trades: [], updatedAt: null, error: 'network' };
  }
}
