import { TF_MS } from '../utils/replayMarket';
import { chartTimeframes, entryFit, firstTimeframe, waitsForEntry } from '../utils/tradeChart';
import { createTradeFeed } from '../utils/tradeFeed';
import { ReplayDataError, fetchReplayCandles, replayWindowMs } from './replayCandles';

// A long trade on short candles is loaded from its beginning, and an open one
// from its end. The rest comes when the user gets there.
const FIRST_BARS = 400;
// Candles around the trade to begin with.
const AROUND = { before: 50, after: 25 };

/** What to load of `tf` for a trade, as createTradeFeed's open() takes it. */
export function chartRange({ times, tf, now = Date.now() }) {
  const most = FIRST_BARS * TF_MS[tf];
  if (times.open) return { ...AROUND, from: Math.max(times.entryAt, now - most), to: now, live: true };
  const end = times.closedAt ?? times.entryAt;
  // Closed a moment ago: the candle it closed in is still forming.
  if (now - end < 3 * TF_MS[tf]) return { ...AROUND, from: Math.max(times.entryAt, now - most), to: now, live: true };
  return { ...AROUND, from: times.entryAt, to: Math.min(end, times.entryAt + most) };
}

// What to tell when no source had the prices: the trouble that can pass first.
const WEIGHT = { busy: 4, network: 3, range: 2, empty: 2, symbol: 1 };

/**
 * The chart of a trade, from the first source that has prices for its dates.
 * @param fits how many candles of the trade the screen has room for
 * @returns { feed, timeframes, tf, fit, waits }, see tradeChart.js for `fit` and `waits`
 * Throws a ReplayDataError with a Hebrew message. `again`: it may work in a moment.
 */
export async function openTradeChart({ trade, market, times, fits, fetchRange = fetchReplayCandles, now = () => Date.now(), sleep }) {
  let problem = null;
  const failed = (err) => { if (!problem || (WEIGHT[err?.code] || 0) > (WEIGHT[problem.code] || 0)) problem = err; };
  for (const source of market.sources) {
    const own = trade.timeframe;
    const timeframes = chartTimeframes({ market, source, times, own, now: now() });
    if (!timeframes.length) { failed(new ReplayDataError('range')); continue; }
    const tf = firstTimeframe({ timeframes, times, kind: market.kind, own, fits, now: now() });
    const feed = createTradeFeed({ market, source, fetchRange, windowMs: replayWindowMs, now, ...(sleep ? { sleep } : {}) });
    try {
      await feed.open(tf, chartRange({ times, tf, now: now() }));
    } catch (err) {
      failed(err);
      continue;
    }
    const [first] = feed.candles(tf);
    // Nothing there, or it was listed only after the trade.
    if (!first || (!times.open && first.t > times.entryAt)) { failed(new ReplayDataError('empty')); continue; }
    await feed.align([...times.entries, ...times.exits], tf);
    const candles = feed.candles(tf);
    const waits = waitsForEntry({ trade, times, candles, tf });
    // The price of an order that waits was not traded yet, and that is no mistake.
    const fit = waits ? 'ok' : entryFit({ times, candles, tf, kind: market.kind });
    if (fit === 'far') throw new ReplayDataError('far', 'המחיר שנרשם רחוק מאוד ממחיר השוק באותו זמן, ולכן אין כאן גרף. כדאי לבדוק את הנכס, המחיר והתאריך.');
    return { feed, timeframes, tf, fit, waits };
  }
  const code = problem?.code || 'symbol';
  const again = code !== 'range' && code !== 'empty' && code !== 'symbol';
  const text = code === 'symbol' ? `לא מצאנו מחירים ל-${market.symbol}` : again ? 'המחירים לא נטענו' : 'אין מחירים לתאריך של העסקה';
  throw Object.assign(new ReplayDataError(code, text), { again });
}
