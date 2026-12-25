import { useEffect, useMemo, useRef, useState } from 'react';
import { isFilledAt, mayWait } from '../utils/limitOrders';
import { onRefresh } from '../utils/pageRefresh';

const STORE = 'tj_limit_orders';
const MOST_KEPT = 200;
const AGAIN_MS = 5 * 60 * 1000;

// An order that was changed is another order.
const keyOf = ({ id, direction, entryPrice, entryDate }) => (
  [id, direction, entryPrice, new Date(entryDate?.toDate ? entryDate.toDate() : entryDate).getTime()].join('|'));

function read() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}

/**
 * The trades of a journal, with `limitTriggered` on every open limit order:
 * false while it waits for its price, true once it is a position. Nothing is
 * written to the trade itself.
 * @param priceOf (trade) => the price of now, or nothing. Keep it the same between two prices.
 */
export function useLimitOrders(trades, priceOf) {
  // What is known of each order: true once it was filled, false while it waits.
  const [known, setKnown] = useState(read);
  const [round, setRound] = useState(0);
  const asked = useRef(new Set());
  const orders = useMemo(() => trades.filter(mayWait), [trades]);
  const any = orders.length > 0;

  // The price may come and go while the page is open.
  const filled = orders.filter((t) => !known[keyOf(t)] && isFilledAt(t, priceOf(t)));
  if (filled.length) setKnown({ ...known, ...Object.fromEntries(filled.map((t) => [keyOf(t), true])) });

  useEffect(() => {
    const ask = orders.filter((t) => !known[keyOf(t)] && !asked.current.has(keyOf(t)));
    if (!ask.length) return;
    ask.forEach((t) => asked.current.add(keyOf(t)));
    (async () => {
      const { wasFilled } = await import('../services/limitFills');
      for (const trade of ask) {
        const key = keyOf(trade);
        const answer = await wasFilled(trade);
        if (answer !== null) setKnown((prev) => (prev[key] || prev[key] === answer ? prev : { ...prev, [key]: answer }));
      }
    })().catch(() => { /* the next round asks again */ });
  }, [orders, known, round]);

  useEffect(() => {
    if (!any) return undefined;
    const again = () => {
      asked.current = new Set();
      setRound((n) => n + 1);
    };
    const timer = setInterval(() => { if (!document.hidden) again(); }, AGAIN_MS);
    const offRefresh = onRefresh(again);
    return () => { clearInterval(timer); offRefresh(); };
  }, [any]);

  useEffect(() => {
    const entries = Object.entries(known);
    if (!entries.length) return;
    try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(entries.slice(-MOST_KEPT)))); } catch { /* it will be asked again */ }
  }, [known]);

  // Until there is an answer, a price that did not come yet speaks for itself.
  const waiting = orders.filter((t) => (known[keyOf(t)] === undefined ? priceOf(t) > 0 : !known[keyOf(t)])).map(keyOf).join('\n');
  return useMemo(() => {
    if (!trades.some(mayWait)) return trades;
    const list = new Set(waiting.split('\n'));
    return trades.map((t) => (mayWait(t) ? { ...t, limitTriggered: !list.has(keyOf(t)) } : t));
  }, [trades, waiting]);
}
