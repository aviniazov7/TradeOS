import { useEffect, useState } from 'react';
import { fetchStockQuotes } from '../services/stocksApi';

// The Worker serves at most 40 symbols per request.
const CHUNK = 40;
const REFRESH_MS = 60_000;

// Quotes for a fixed symbol list → { quotes, loading }. Refreshes every
// minute while the page is visible; the Worker edge-caches each list for 30s,
// so many open tabs cost Yahoo one call per list per half minute.
export function useMarketQuotes(symbols) {
  const key = [...new Set(symbols || [])].join(',');
  const [state, setState] = useState({ key: '', quotes: {}, loading: true });

  useEffect(() => {
    const list = key ? key.split(',') : [];
    if (!list.length) return undefined;
    let cancelled = false;
    let controller = null;

    const load = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      controller?.abort();
      controller = new AbortController();
      const chunks = [];
      for (let i = 0; i < list.length; i += CHUNK) chunks.push(list.slice(i, i + CHUNK));
      const parts = await Promise.all(chunks.map((chunk) => fetchStockQuotes(chunk, { signal: controller.signal })));
      if (cancelled) return;
      const quotes = Object.assign({}, ...parts);
      // A failed refresh keeps the last good prices on screen.
      setState((prev) => ({
        key,
        quotes: Object.keys(quotes).length ? quotes : (prev.key === key ? prev.quotes : {}),
        loading: false,
      }));
    };

    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [key]);

  const current = state.key === key;
  return { quotes: current ? state.quotes : {}, loading: !current || state.loading };
}
