import { useEffect, useState } from 'react';
import { getConnectedExchanges } from '../services/exchangeService';

// null while the worker call is in flight, then the ids of the connected
// exchanges (possibly empty). Callers must not treat "unknown" as "not
// connected" — that flashed the empty-account home at people whose exchange
// was already linked.
export function useConnectedExchanges() {
  const [list, setList] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getConnectedExchanges()
      .then((ids) => { if (!cancelled) setList(Array.isArray(ids) ? ids : []); })
      .catch(() => { if (!cancelled) setList([]); });
    return () => { cancelled = true; };
  }, []);

  return list;
}

// null while unknown, then a boolean.
export function useExchangeConnected() {
  const list = useConnectedExchanges();
  return list === null ? null : list.length > 0;
}
