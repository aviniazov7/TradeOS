// The candles a backtest replay has loaded, and what a timeframe looks like at
// one moment in the past.
//
// The rule that matters: nothing after the replay clock may leak. A higher
// timeframe shows ready-made candles only once they have closed. The part since
// then is built from finer candles, so a 4H candle seen at 15:35 holds exactly
// what had traded by 15:35.

import {
  TF_MS, aggregateCandles, bucketEnd, bucketStart, historyStart, nativeTimeframes, timeframeChain,
} from './replayMarket';

const MAX_PARALLEL = 4;
const RETRY_MS = { network: [600, 1800], busy: [4000, 9000, 16000] };

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Index of the first candle with t ≥ ms. */
export function lowerBound(candles, ms) {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].t < ms) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * @param market     { kind, decimals } from resolveReplayMarket
 * @param source     the price source in use
 * @param fetchRange ({ source, kind, decimals, tf, from, to }) → ascending candles
 * @param windowMs   (source, tf) → length of one request
 */
export function createCandleStore({ market, source, fetchRange, windowMs, now = () => Date.now(), sleep = wait }) {
  const { kind } = market;
  const natives = nativeTimeframes(kind, source);
  const series = new Map(); // tf → { windows: Map(index → candles), pending: Map(index → promise), list }
  let running = 0;
  const waiting = [];

  const seriesOf = (tf) => {
    let s = series.get(tf);
    if (!s) {
      s = { windows: new Map(), pending: new Map(), list: [] };
      series.set(tf, s);
    }
    return s;
  };

  async function slot(work) {
    if (running >= MAX_PARALLEL) await new Promise((resolve) => { waiting.push(resolve); });
    running += 1;
    try {
      return await work();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  }

  async function request(tf, from, to) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await fetchRange({ source, kind, decimals: market.decimals, tf, from, to });
      } catch (err) {
        const delay = RETRY_MS[err?.code]?.[attempt];
        if (delay === undefined) throw err;
        await sleep(delay);
      }
    }
  }

  // Ready-made daily and weekly candles carry the feed's own stamp (midnight
  // somewhere). Put them on this market's grid. `e` keeps the feed's close when
  // it is later than ours, so the candle is not shown before it is complete.
  function onGrid(tf, candles) {
    const at = now();
    const out = [];
    for (const c of candles) {
      const t = bucketStart(c.t, tf, kind);
      const closes = bucketEnd(t, tf, kind);
      const feedCloses = c.t + TF_MS[tf];
      const candle = { ...c, t };
      if (TF_MS[tf] >= TF_MS['1D'] && feedCloses > closes) candle.e = feedCloses;
      // The candle that is still forming right now would change under the replay.
      if ((candle.e || closes) <= at) out.push(candle);
    }
    return out;
  }

  function rebuild(s) {
    const byTime = new Map();
    for (const candles of s.windows.values()) for (const c of candles) byTime.set(c.t, c);
    s.list = [...byTime.values()].sort((a, b) => a.t - b.t);
  }

  function windowsFor(tf, from, to) {
    const size = windowMs(source, tf);
    const start = historyStart(source, tf, now());
    const first = Math.max(from, start ?? 0);
    const last = Math.min(to, now());
    const out = [];
    for (let i = Math.floor(first / size); i * size < last; i += 1) {
      out.push({ index: i, from: Math.max(i * size, start ?? 0), to: Math.min((i + 1) * size, now()) });
    }
    return out;
  }

  /** Load every window of a ready-made timeframe that touches [from, to). */
  function ensure(tf, from, to) {
    const s = seriesOf(tf);
    return Promise.all(windowsFor(tf, from, to).map((w) => {
      if (s.windows.has(w.index)) return undefined;
      let pending = s.pending.get(w.index);
      if (!pending) {
        pending = slot(() => request(tf, w.from, w.to)).then((candles) => {
          s.windows.set(w.index, onGrid(tf, candles));
          rebuild(s);
        }).finally(() => { s.pending.delete(w.index); });
        s.pending.set(w.index, pending);
      }
      return pending;
    }));
  }

  const isLoaded = (tf, from, to) => {
    const s = seriesOf(tf);
    return windowsFor(tf, from, to).every((w) => s.windows.has(w.index));
  };

  const get = (tf) => (series.get(tf)?.list || []);

  /**
   * Start of the loaded history of `tf` that reaches `clock` without a hole.
   * After a jump there may be older windows with a gap behind them: a moving
   * average must not run across that gap. Goes from the fine candles near the
   * clock to the coarse ones behind them.
   */
  function loadedFrom(tf, base, clock) {
    let from = clock;
    for (const x of timeframeChain(tf, base, natives).reverse()) {
      if (!natives.includes(x)) continue;
      const { windows } = seriesOf(x);
      const size = windowMs(source, x);
      let i = Math.floor((from - 1) / size);
      if (!windows.has(i)) continue;
      while (windows.has(i - 1)) i -= 1;
      from = Math.min(from, Math.max(i * size, historyStart(source, x, now()) ?? 0));
    }
    return from;
  }

  /** Ready-made candles from `from` on that have closed by `clock`. */
  function closed(tf, clock, from) {
    const list = get(tf);
    let end = lowerBound(list, clock);
    while (end > 0 && (list[end - 1].e || bucketEnd(list[end - 1].t, tf, kind)) > clock) end -= 1;
    return list.slice(Math.min(lowerBound(list, from), end), end);
  }

  function build(chain, clock, from) {
    const [tf, ...finer] = chain;
    const ready = natives.includes(tf) ? closed(tf, clock, from) : [];
    if (!finer.length) return ready;
    const since = ready.length ? bucketEnd(ready[ready.length - 1].t, tf, kind) : from;
    return ready.concat(aggregateCandles(build(finer, clock, since), tf, kind));
  }

  /**
   * `tf` as it looked at `clock`: closed candles, then the forming one.
   * `from` limits how far back to look; it is moved to that candle's open.
   */
  function visible(tf, base, clock, from = 0) {
    const start = from > 0 ? bucketStart(from, tf, kind) : 0;
    return build(timeframeChain(tf, base, natives), clock, start);
  }

  /** Load what `visible` needs for `bars` candles of `tf` before `clock`. */
  function ensureVisible(tf, base, clock, bars) {
    const ready = timeframeChain(tf, base, natives).filter((x) => natives.includes(x));
    return Promise.all(ready.map((x, i) => {
      // The coarsest ready-made timeframe carries the history. Each finer one
      // only fills the gap since the last close of the one before it, which can
      // have a weekend in it.
      const previous = ready[i - 1];
      const reach = previous
        ? 2 * TF_MS[previous] + (TF_MS[previous] >= TF_MS['1D'] ? 3 * TF_MS['1D'] : 0)
        : Math.max(bars, 1) * TF_MS[tf];
      return ensure(x, clock - reach, clock);
    }));
  }

  return { ensure, isLoaded, get, loadedFrom, visible, ensureVisible, natives };
}
