import { useState, useEffect } from 'react';
import { fetchLeaderboard } from '../services/polymarketService';
import { scoreLeaderboard } from '../utils/polymarketScore';
import { POLYMARKET as C } from '../config/polymarket';
import { onRefresh } from '../utils/pageRefresh';

// Module-level cache so switching tabs / remounting doesn't refetch. Keyed by
// category. Loading all 200 wallets up front meant four SEQUENTIAL calls before
// anything painted — the first page lands on its own now, the rest on demand.
// Data API v2 pages by cursor, so the next page's cursor is cached too.
let cache = { at: 0, category: null, data: null, loaded: 0, cursor: null };

export function usePolymarketLeaderboard(category = 'overall') {
  const hit = () => (cache.category === category && cache.data ? cache.data : null);
  const [rows, setRows] = useState(hit);
  const [loading, setLoading] = useState(() => !hit());
  const [error, setError] = useState('');
  const [nonce, setNonce] = useState(0); // bump to force a refetch (bypasses cache)
  const [loaded, setLoaded] = useState(() => (hit() ? cache.loaded : 0));
  const [cursor, setCursor] = useState(() => (hit() ? cache.cursor : null));
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchLeaderboard({ category, limit: C.LEADERBOARD_PAGE, signal: controller.signal })
      .then(({ rows: raw, nextCursor }) => {
        const scored = scoreLeaderboard(raw);
        cache = { at: Date.now(), category, data: scored, loaded: raw.length, cursor: nextCursor };
        setRows(scored);
        setLoaded(raw.length);
        setCursor(nextCursor);
        setError('');
        setLoading(false);
      });
    const offRefresh = onRefresh(load);
    const stop = () => { offRefresh(); controller.abort(); };
    const fresh = nonce === 0 && cache.data && cache.category === category && Date.now() - cache.at < C.CACHE_TTL_MS;
    if (fresh) {
      setRows(cache.data);
      setLoaded(cache.loaded);
      setCursor(cache.cursor);
      setLoading(false);
      return stop;
    }
    setLoading(true);
    setError('');
    load().catch((e) => {
      if (e.name === 'AbortError') return;
      setError('טעינת הנתונים מ-Polymarket נכשלה. נסה שוב בעוד רגע.');
      setLoading(false);
    });
    return stop;
  }, [category, nonce]);

  // Pull the next page and re-score across the whole cohort (the score is
  // normalised within the set, so it must be recomputed, not appended).
  const loadMore = async () => {
    if (loadingMore || !cursor || loaded >= C.LEADERBOARD_TOP) return;
    setLoadingMore(true);
    try {
      const { rows: more, nextCursor } = await fetchLeaderboard({ category, cursor });
      const merged = [...(cache.category === category && cache.data ? cache.data : rows || []), ...more];
      const seen = new Set();
      const unique = merged.filter((r) => (seen.has(r.wallet) ? false : seen.add(r.wallet)));
      const scored = scoreLeaderboard(unique);
      cache = { at: cache.at, category, data: scored, loaded: loaded + more.length, cursor: nextCursor };
      setRows(scored);
      setLoaded(cache.loaded);
      setCursor(nextCursor);
    } catch {
      setError('טעינת ארנקים נוספים נכשלה.');
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    rows: rows || [],
    loading,
    loadingMore,
    error,
    hasMore: loaded > 0 && !!cursor && loaded < C.LEADERBOARD_TOP,
    loadMore,
    refetch: () => setNonce((n) => n + 1),
  };
}
