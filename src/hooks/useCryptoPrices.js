import { useState, useEffect, useCallback, useRef } from 'react';
import { COINS } from '../utils/constants';
import { fetchPrices, transformPriceData } from '../services/coingeckoApi';
import { onRefresh } from '../utils/pageRefresh';

const POLL_INTERVAL = 10_000;

export function useCryptoPrices({ symbols, extraCoins = [], enabled = true } = {}) {
  const [prices, setPrices] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const intervalRef = useRef(null);

  const baseCoins = symbols
    ? COINS.filter((c) => symbols.includes(c.symbol))
    : COINS;

  // Merge extra coins (custom coins with coingeckoId) that aren't already in COINS
  const targetCoins = [
    ...baseCoins,
    ...extraCoins.filter((ec) => ec.coingeckoId && !COINS.find((c) => c.symbol === ec.symbol)),
  ];

  const idsKey = targetCoins.map((c) => c.coingeckoId).filter(Boolean).join(',');

  const abortRef = useRef(null);
  const inFlightRef = useRef(false);

  const fetchData = useCallback(async (signal) => {
    if (!idsKey) return;
    // Skip if the previous tick is still in flight — prevents stacked requests
    // when the API is slower than POLL_INTERVAL.
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      // Pass full coin objects so fetchPrices can use Binance API (no rate limits)
      const data = await fetchPrices(targetCoins, signal);
      if (signal?.aborted) return;
      const transformed = transformPriceData(data, targetCoins);
      setPrices(transformed);
      setError(null);
      setLastUpdated(new Date());
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to fetch crypto prices:', err);
      setError(err.message);
    } finally {
      inFlightRef.current = false;
      if (!signal?.aborted) setLoading(false);
    }
  }, [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    abortRef.current = new AbortController();
    const { signal } = abortRef.current;

    fetchData(signal);

    intervalRef.current = setInterval(() => fetchData(signal), POLL_INTERVAL);
    const offRefresh = onRefresh(() => fetchData(signal));

    return () => {
      offRefresh();
      abortRef.current?.abort();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchData, enabled]);

  return { prices, loading, error, lastUpdated };
}
