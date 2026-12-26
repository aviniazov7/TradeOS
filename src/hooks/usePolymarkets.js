import { useState, useEffect } from 'react';
import { useKeyedState } from './useKeyedState';
import { fetchMarkets, fetchHolders } from '../services/polymarketService';
import { POLYMARKET as C } from '../config/polymarket';
import { onRefresh } from '../utils/pageRefresh';

// Module-level cache — the markets tab shouldn't refetch on every mount.
let cache = { at: 0, data: null };

// Whether a load for this nonce can reuse the module cache. Only the first
// load (nonce 0) may; a refetch always goes to the network. Called once per
// nonce, when that nonce's state is created.
function loadPlan(nonce, prev) {
  const fresh = nonce === 0 && !!cache.data && Date.now() - cache.at < C.CACHE_TTL_MS;
  if (fresh) return { markets: cache.data, loading: false, error: '', fetch: false };
  return { markets: prev?.markets ?? cache.data, loading: true, error: '', fetch: true };
}

// Top open markets (by 24h volume) for the explorer tab.
export function usePolymarkets() {
  const [nonce, setNonce] = useState(0);
  const [snap, setSnap] = useKeyedState(nonce, loadPlan);
  const shouldFetch = snap.fetch;

  useEffect(() => {
    if (!shouldFetch) return undefined;
    const controller = new AbortController();
    fetchMarkets({ limit: 60, signal: controller.signal })
      .then((rows) => {
        cache = { at: Date.now(), data: rows };
        setSnap((s) => ({ ...s, markets: rows, loading: false, error: '' }));
      })
      .catch((e) => {
        if (e.name === 'AbortError') return;
        setSnap((s) => ({ ...s, loading: false, error: 'טעינת השווקים נכשלה. נסה שוב בעוד רגע.' }));
      });
    return () => controller.abort();
  }, [nonce, shouldFetch, setSnap]);

  useEffect(() => onRefresh(async () => {
    const rows = await fetchMarkets({ limit: 60 });
    cache = { at: Date.now(), data: rows };
    setSnap((s) => ({ ...s, markets: rows, loading: false, error: '' }));
  }), [setSnap]);

  return {
    markets: snap.markets || [],
    loading: snap.loading,
    error: snap.error,
    refetch: () => setNonce((n) => n + 1),
  };
}

// Holders of a single market, fetched on demand (market detail page).
export function useMarketHolders(conditionId) {
  // A new market starts loading in the same render; the previous holders stay
  // until the new ones arrive. No market resets to idle.
  const [snap, setSnap] = useKeyedState(conditionId || null, (id, prev) => (id
    ? { holders: prev?.holders || [], loading: true }
    : { holders: [], loading: false }));

  useEffect(() => {
    if (!conditionId) return undefined;
    const controller = new AbortController();
    const load = () => fetchHolders(conditionId, { signal: controller.signal })
      .then((rows) => setSnap({ holders: rows, loading: false }));
    load().catch((e) => { if (e.name !== 'AbortError') setSnap((s) => ({ ...s, loading: false })); });
    const offRefresh = onRefresh(load);
    return () => { offRefresh(); controller.abort(); };
  }, [conditionId, setSnap]);

  return snap;
}
