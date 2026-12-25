import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { getUsdRates, loadUsdRates, subscribeUsdRates } from '../services/fxService';
import { onRefresh } from '../utils/pageRefresh';
import { makeRateOn, rateYears } from '../utils/tradeCurrency';

/**
 * The rates that turn these trades into dollars. A year is asked for only when
 * a trade waits for it, and most journals have none that does.
 *
 * @returns {(currency: string, day: string) => number} 0 until the rate has arrived
 */
export function useUsdRates(trades) {
  const tables = useSyncExternalStore(subscribeUsdRates, getUsdRates);
  const years = useMemo(() => rateYears(trades).join(), [trades]);
  useEffect(() => {
    if (!years) return undefined;
    const load = () => Promise.all(years.split(',').map((year) => loadUsdRates(Number(year))));
    load();
    return onRefresh(load);
  }, [years]);
  return useMemo(() => makeRateOn(tables), [tables]);
}
