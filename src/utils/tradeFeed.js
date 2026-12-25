// The prices around one journal trade, for the chart of the simulator. It has
// the shape of a replay (market, source, state, candles, loadOlder), without a
// clock: it goes on after the trade, up to now. While a trade is open, the
// candles that are still changing are added at the end.

import {
  TF_MS, aggregateCandles, baseTimeframe, bucketEnd, bucketStart, decimalsFromCandles, historyStart, marketOpen,
} from './replayMarket';
import { createCandleStore, lowerBound } from './replayCandleStore';
import { priceShift } from './tradeChart';

const MIN = TF_MS['1m'];
// Candles added when the user reaches an edge of the chart.
const PAGE = 300;
const MAX_EMPTY_PAGES = 12;

/**
 * @param market, source        from tradeMarket
 * @param fetchRange, windowMs  see replayCandleStore
 */
export function createTradeFeed({ market, source, fetchRange, windowMs, now = () => Date.now(), sleep }) {
  const { kind } = market;
  // An exchange trades gold around the clock. A broker does not.
  const breaks = kind !== 'crypto' && source.id !== 'worker';
  const traded = (request) => fetchRange(request).then((list) => (breaks ? list.filter((c) => marketOpen(c.t, kind)) : list));
  const store = createCandleStore({ market, source, fetchRange: traded, windowMs, now, ...(sleep ? { sleep } : {}) });
  const main = (tf) => baseTimeframe([tf], store.natives);
  const listeners = new Set();

  const views = new Map(); // tf → { from, until }: what is on the chart of it, with no hole
  let tail = null; // { tf, base, from, list }: `base` candles from `from` on, asked for again and again
  let shift = 0;
  let decimals = market.decimals;
  let price = null;

  /** The first whole candle a source has. */
  function firstOpen(tf) {
    const start = historyStart(source, main(tf), now());
    if (!start) return 0;
    const open = bucketStart(start, tf, kind);
    return open === start ? open : bucketEnd(open, tf, kind);
  }
  const moved = (list) => {
    if (!shift) return list;
    const at = (value) => Number((value + shift).toFixed(decimals ?? 8));
    return list.map((c) => ({ ...c, o: at(c.o), h: at(c.h), l: at(c.l), c: at(c.c) }));
  };
  const history = (tf, from, until) => store.visible(tf, main(tf), until, from);

  function changing(tf, from) {
    if (tail?.tf !== tf) return [];
    const list = tail.base === tf ? tail.list : aggregateCandles(tail.list, tf, kind);
    return list.slice(lowerBound(list, from));
  }

  /** The candles of `tf` on the chart, from `from` on. */
  function candles(tf, from = 0) {
    const view = views.get(tf);
    return view ? moved([...history(tf, Math.max(from, view.from), view.until), ...changing(tf, from)]) : [];
  }

  function settle(tf) {
    const list = candles(tf);
    if (!list.length) return;
    if (decimals == null) decimals = decimalsFromCandles(list);
    price = list[list.length - 1].c;
  }

  /**
   * Load `tf` from `before` candles ahead of `from` to `after` candles behind
   * `to`. With `live`: to this moment.
   */
  async function open(tf, { from, to, before, after, live = false }) {
    const first = firstOpen(tf);
    let edge = null;
    if (live) {
      const at = bucketStart(now(), tf, kind);
      // The two before it too: a source can still correct a candle after its close.
      edge = {
        tf,
        base: TF_MS[tf] <= TF_MS['1H'] || (kind === 'crypto' && source.id !== 'worker') ? tf : '1H',
        from: bucketStart(bucketStart(at - 1, tf, kind) - 1, tf, kind),
        list: [],
      };
    }
    const end = edge ? edge.from : now();
    const range = {
      from: Math.max(first, bucketStart(from - before * TF_MS[tf], tf, kind)),
      until: edge ? end : Math.min(end, bucketEnd(bucketStart(to + after * TF_MS[tf], tf, kind), tf, kind)),
    };
    const load = () => store.ensure(main(tf), range.from, range.until);
    await load();
    // Nights, weekends and holidays have no candles. Crypto has none of those.
    if (kind !== 'crypto') {
      for (let bars = before; bars < before * 32 && range.from > first && history(tf, range.from, Math.min(from, range.until)).length < before; bars *= 2) {
        range.from = Math.max(first, bucketStart(range.from - bars * TF_MS[tf], tf, kind));
        await load();
      }
      for (let bars = after; bars < after * 32 && range.until < end && history(tf, to, range.until).length < after; bars *= 2) {
        range.until = Math.min(end, bucketEnd(bucketStart(range.until + bars * TF_MS[tf], tf, kind), tf, kind));
        await load();
      }
    }
    views.set(tf, range);
    tail = edge;
    // What closed long ago is on the chart also when the last candles do not come.
    if (edge) await refresh().catch(() => {});
    settle(tf);
  }

  function put(list) {
    for (const c of list) {
      const t = bucketStart(c.t, tail.base, kind);
      if (t < tail.from) continue;
      const i = lowerBound(tail.list, t);
      tail.list.splice(i, tail.list[i]?.t === t ? 1 : 0, { ...c, t });
    }
    settle(tail.tf);
    for (const listener of listeners) listener({ type: 'tick' });
  }

  /** Ask for the last candles again, from the one before the last that is here. */
  async function refresh() {
    const mine = tail;
    if (!mine) return;
    const end = now();
    const size = windowMs(source, mine.base);
    const fresh = [];
    for (let at = mine.list.length > 1 ? mine.list[mine.list.length - 2].t : mine.from; at < end; at += size) {
      fresh.push(...await traded({ source, kind, decimals: market.decimals, tf: mine.base, from: at, to: Math.min(end, at + size) }));
    }
    // Another timeframe was opened in the meantime.
    if (mine === tail) put(fresh);
  }

  return {
    market,
    source,
    open,
    candles,
    refresh,
    state: () => ({ decimals, price, clock: now() }),
    /** The timeframe of the candles that push() takes, or null when nothing is followed. */
    following: () => tail?.base ?? null,
    /** The candle that is forming now, or the last one as it closed. `tf` is its own timeframe. */
    push(candle, tf) {
      if (tail?.base === tf && !(breaks && !marketOpen(candle.t, kind))) put([candle]);
    },
    /**
     * A future stands in for the spot price, some points away. Moves its candles
     * so they pass through the prices of the trade. Call it before the chart is made.
     */
    async align(fills, tf) {
      if (!market.near || source.id !== 'worker') return;
      const dated = fills.filter((f) => f.at !== null);
      if (!dated.length) return;
      const earliest = Math.min(...dated.map((f) => f.at));
      const finest = ['1m', '5m', '1H'].find((x) => (historyStart(source, x, now()) ?? 0) <= earliest - MIN);
      let found = null;
      if (finest) {
        await Promise.all(dated.map(({ at }) => store.ensure(finest, at - MIN, at + 2 * MIN))).catch(() => {});
        found = priceShift(dated, store.get(finest), finest);
      }
      // The candle a trade was opened in a moment ago is not closed yet.
      shift = found ?? priceShift(dated, candles(tf), tf) ?? 0;
      settle(tf);
    },
    /** Older candles, before `before`. `more` is false at the start of history. */
    async loadOlder(tf, before) {
      const view = views.get(tf);
      const first = firstOpen(tf);
      for (let from = view.from, page = 0; from > first && page < MAX_EMPTY_PAGES; page += 1) {
        from = Math.max(first, bucketStart(from - PAGE * TF_MS[tf], tf, kind));
        await store.ensure(main(tf), from, Math.min(before, view.until));
        view.from = from;
        const older = candles(tf).filter((c) => c.t < before);
        if (older.length) return { candles: older, more: from > first };
        // Nothing before the coin was listed. Other markets may just have been closed.
        if (kind === 'crypto') break;
      }
      return { candles: [], more: false };
    },
    /** Newer candles, after `after`. `more` is false at the present. */
    async loadNewer(tf, after) {
      const view = views.get(tf);
      const end = now();
      for (let page = 0; !tail && view.until < end && page < MAX_EMPTY_PAGES; page += 1) {
        const until = Math.min(end, bucketEnd(bucketStart(view.until + PAGE * TF_MS[tf], tf, kind), tf, kind));
        await store.ensure(main(tf), view.until, until);
        view.until = until;
        const newer = candles(tf, after).filter((c) => c.t > after);
        if (newer.length) return { candles: newer, more: until < end };
      }
      return { candles: [], more: false };
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
