import { baseTimeframe, historyStart, nativeTimeframes } from '../utils/replayMarket';
import { createReplay } from '../utils/replayController';
import { ReplayDataError, fetchReplayCandles, replayWindowMs } from './replayCandles';

/**
 * Create a replay and load its first candles, from the first source that has
 * prices for that moment. Throws a ReplayDataError with a Hebrew message; a
 * date that is too old also carries `start`, the first one that would work.
 */
export async function openReplay({ market, sources = market.sources, clock, timeframes, helpers, saved, fetchRange = fetchReplayCandles, now = () => Date.now(), sleep }) {
  let problem = null;
  for (const source of sources) {
    const base = saved?.base || baseTimeframe(timeframes, nativeTimeframes(market.kind, source));
    const start = historyStart(source, base, now());
    if (start && clock < start) {
      problem ||= Object.assign(new ReplayDataError('range', 'אין נתונים בטווח הזמן הזה לתאריך הזה'), { start, timeframe: base });
      continue;
    }
    const replay = createReplay({ market, source, clock, timeframes, helpers, saved, fetchRange, windowMs: replayWindowMs, now, ...(sleep ? { sleep } : {}) });
    try {
      await replay.prepare();
    } catch (err) {
      if (err?.code === 'busy') throw err;
      problem = err;
      continue;
    }
    if (replay.state().price != null) return replay;
    problem = new ReplayDataError('empty', 'אין מחירים לתאריך הזה. נסה תאריך מאוחר יותר');
  }
  throw problem || new ReplayDataError('symbol', 'אין מקור מחירים לנכס הזה');
}
