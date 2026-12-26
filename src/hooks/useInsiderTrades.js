import { useEffect, useState } from 'react';
import { fetchInsiderTrades } from '../services/insiderApi';
import { onRefresh } from '../utils/pageRefresh';

// The Worker refreshes its list every 10 minutes; checking every 5 keeps the
// tab current without extra load.
const REFRESH_MS = 5 * 60_000;

export function useInsiderTrades() {
  const [state, setState] = useState({ trades: [], updatedAt: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    let controller = null;
    const load = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const result = await fetchInsiderTrades({ signal: current.signal });
        if (cancelled || controller !== current) return;
        // A failed refresh keeps the list already on screen.
        setState((prev) => (result.error && prev.trades.length
          ? { ...prev, loading: false }
          : { ...result, loading: false }));
      } catch { /* aborted */ }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    const offRefresh = onRefresh(load);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      controller?.abort();
      clearInterval(timer);
      offRefresh();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return state;
}
