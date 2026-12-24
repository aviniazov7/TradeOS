import { useEffect } from 'react';
import { fetchActivity } from '../services/polymarketService';
import { useKeyedState } from './useKeyedState';
import { onRefresh } from '../utils/pageRefresh';

// A wallet's trade history, fetched on demand. Falsy wallet resets to idle.
// `enabled=false` skips fetching (so the history tab only loads when opened).
export function useWalletActivity(wallet, { limit = 100, enabled = true } = {}) {
  // Same shape as useWalletPositions: the previous rows stay until the new
  // ones arrive, and no wallet (or disabled) resets to idle.
  const active = !!wallet && enabled;
  const key = active ? `${wallet}|${limit}` : null;
  const [snap, setSnap] = useKeyedState(key, (k, prev) => (k
    ? { activity: prev?.activity || [], loading: true, error: '' }
    : { activity: [], loading: false, error: '' }));

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    const load = () => fetchActivity(wallet, { limit, signal: controller.signal })
      .then((rows) => setSnap({ activity: rows, loading: false, error: '' }));
    load().catch((e) => {
      if (e.name === 'AbortError') return;
      setSnap((s) => ({ ...s, loading: false, error: 'טעינת ההיסטוריה נכשלה.' }));
    });
    const offRefresh = onRefresh(load);
    return () => { offRefresh(); controller.abort(); };
  }, [active, wallet, limit, setSnap]);

  return snap;
}
