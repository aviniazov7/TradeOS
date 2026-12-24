import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { syncExchangeTrades, syncOpenPositions } from '../services/exchangeService';
import { onRefresh } from '../utils/pageRefresh';

// Exchanges the Worker can pull trades from via API (the rest are CSV-only).
const SYNCABLE = new Set(['bybit', 'mexc', 'okx', 'bitget', 'hyperliquid']);

// In-memory cache keyed by "uid|exchangeId" so switching tabs / journals back
// and forth doesn't re-hit the exchange API (and the Worker's KV) every time.
// The uid scope prevents a soft account switch from serving the previous
// user's rows. A manual refresh() bypasses the TTL.
const CACHE_TTL_MS = 3 * 60_000; // 3 minutes
const cache = new Map(); // "uid|exchangeId" -> { rows, ts }

async function fetchProposals(exchangeId) {
  const [tradesResult, openResult] = await Promise.allSettled([
    syncExchangeTrades(exchangeId, { days: 0 }),
    syncOpenPositions(exchangeId),
  ]);
  const closedTrades = tradesResult.status === 'fulfilled' ? tradesResult.value : [];
  const openPos = openResult.status === 'fulfilled' ? openResult.value : [];
  // Surface a real error only when BOTH calls failed — a partial result (e.g.
  // open positions unavailable) should still show whatever we did get.
  if (tradesResult.status === 'rejected' && openResult.status === 'rejected') {
    throw tradesResult.reason || openResult.reason || new Error('הסנכרון נכשל');
  }
  const taggedOpen = openPos.map((p) => ({ ...p, _isOpen: true, pnlFromExchange: null }));
  // Open positions first so the freshest, still-running trades sit on top.
  return [...taggedOpen, ...closedTrades];
}

// Auto-fetches the exchange's recent trades + open positions so the trades tab
// can proactively PROPOSE them for import (instead of the user having to open
// the exchange tab and click sync). Returns the raw synced rows; the caller
// dedups against the journal's existing externalIds so already-logged trades
// aren't re-proposed. `enabled` should reflect that the exchange is actually
// connected (not merely syncable) so we don't fetch / error for a stale link.
export function useExchangeProposals(exchangeId, { enabled = true } = {}) {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const reqIdRef = useRef(0);

  const active = enabled && !!uid && !!exchangeId && SYNCABLE.has(exchangeId);
  const cacheKey = active ? `${uid}|${exchangeId}` : null;

  const load = useCallback(async (force = false) => {
    if (!cacheKey) { setRows([]); return; }
    const cached = cache.get(cacheKey);
    if (!force && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      setRows(cached.rows);
      setLastSyncedAt(cached.ts);
      return;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchProposals(exchangeId);
      // A newer request superseded us — do NOT touch React state OR the cache,
      // otherwise a slow, older snapshot could overwrite the cache with stale
      // rows carrying a fresh timestamp and get served again on remount.
      if (reqId !== reqIdRef.current) return;
      cache.set(cacheKey, { rows: fresh, ts: Date.now() });
      setRows(fresh);
      setLastSyncedAt(Date.now());
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setError(e);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [cacheKey, exchangeId]);

  useEffect(() => {
    if (!cacheKey) { setRows([]); setError(null); setLastSyncedAt(null); return; }
    // Serve a fresh cache entry immediately (no spinner) on remount; otherwise
    // kick off a background fetch.
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      setRows(cached.rows);
      setLastSyncedAt(cached.ts);
    } else {
      load(false);
    }
  }, [cacheKey, load]);

  const refresh = useCallback(() => load(true), [load]);
  useEffect(() => onRefresh(refresh), [refresh]);

  return { rows, loading, error, lastSyncedAt, refresh, active };
}
