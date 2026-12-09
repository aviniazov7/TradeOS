import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getCachedImage,
  markImageBroken,
  resolveCoinImage,
  subscribeCoinImages,
} from '../services/coinImageCache';

/**
 * The image URL for a coin symbol, kept up to date: it appears as soon as the
 * bundled logo map loads or a CoinGecko search finds the coin, and moves to
 * the next known URL when one fails to load. null means "draw a letter badge".
 */
export default function useCoinImage(symbol) {
  const url = useSyncExternalStore(
    subscribeCoinImages,
    () => (symbol ? getCachedImage(symbol) : null),
    () => null,
  );

  useEffect(() => {
    if (symbol) resolveCoinImage(symbol);
  }, [symbol]);

  const onError = useCallback(() => {
    if (!symbol) return;
    if (!markImageBroken(symbol, url)) resolveCoinImage(symbol);
  }, [symbol, url]);

  return { url, onError };
}
