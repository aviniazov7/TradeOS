import { fillsOrder } from '../utils/limitOrders';
import { TF_MS, historyStart, nativeTimeframes } from '../utils/replayMarket';
import { tradeMarket, tradeTimes } from '../utils/tradeChart';
import { fetchReplayCandles } from './replayCandles';

// A trade is often written a few minutes after the order was sent.
const LATE_MS = 5 * 60 * 1000;
// Candles of one request.
const MOST = 950;
// The gold of a broker and the gold of Bybit are not the same to the cent.
const NEAR = 0.0005;

/** Whether the price of the order came between `from` and `to`. Null when nothing was traded there. */
async function came({ trade, market, source, from, to, below = Infinity, fetchRange, now }) {
  // Which hours make a day does not matter here, so whatever the source has will do.
  const tf = nativeTimeframes('crypto', source).find((x) => (
    TF_MS[x] < below && (to - from) / TF_MS[x] <= MOST && (historyStart(source, x, now) ?? 0) <= from));
  // Nothing finer to look with: the price came in that candle, and that is all there is to know.
  if (!tf) return below === Infinity ? null : true;
  const candles = await fetchRange({ source, kind: market.kind, decimals: market.decimals, tf, from, to });
  if (!candles.length) return below === Infinity ? null : false;
  const there = candles.filter((c) => fillsOrder(trade, c, market.near ? NEAR : 0));
  if (!there.length) return false;
  if (there.some((c) => c.t >= from)) return true;
  // Only in the candle the order was written in, so maybe before it was. A look inside.
  return came({ trade, market, source, from, to: there[0].t + TF_MS[tf], below: TF_MS[tf], fetchRange, now });
}

/** Whether a limit order was filled since it was written: true, false, or null when nobody can tell. */
export async function wasFilled(trade, { fetchRange = fetchReplayCandles, now = Date.now() } = {}) {
  const market = tradeMarket(trade);
  const times = tradeTimes(trade);
  if (!market || !times) return null;
  const from = times.entryAt - LATE_MS;
  if (from >= now) return false; // written for later
  for (const source of market.sources) {
    // A future stands some points away from the price of a broker, like an order that waits.
    if (market.near && source.id === 'worker') return null;
    try {
      const answer = await came({ trade, market, source, from, to: now, fetchRange, now });
      if (answer !== null) return answer;
    } catch { /* another source may have it */ }
  }
  return null;
}
