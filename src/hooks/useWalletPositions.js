import { useEffect } from 'react';
import { fetchPositions } from '../services/polymarketService';
import { withConviction } from '../utils/polymarketScore';
import { useKeyedState } from './useKeyedState';
import { onRefresh } from '../utils/pageRefresh';

// Fetch a single wallet's positions on demand. Sorted by size with a conviction
// share attached. Passing a falsy wallet resets to idle.
export function useWalletPositions(wallet, limit = 100) {
  // A new wallet or limit starts loading in the same render. The previous
  // rows stay on screen until the new ones arrive; no wallet resets to idle.
  const key = wallet ? `${wallet}|${limit}` : null;
  const [snap, setSnap] = useKeyedState(key, (k, prev) => (k
    ? { positions: prev?.positions || [], loading: true, error: '' }
    : { positions: [], loading: false, error: '' }));

  useEffect(() => {
    if (!wallet) return undefined;
    const controller = new AbortController();
    const load = () => fetchPositions(wallet, { limit, signal: controller.signal })
      .then((rows) => setSnap({ positions: withConviction(rows), loading: false, error: '' }));
    load().catch((e) => {
      if (e.name === 'AbortError') return;
      setSnap((s) => ({ ...s, loading: false, error: 'טעינת הפוזיציות נכשלה.' }));
    });
    const offRefresh = onRefresh(load);
    return () => { offRefresh(); controller.abort(); };
  }, [wallet, limit, setSnap]);

  return snap;
}
