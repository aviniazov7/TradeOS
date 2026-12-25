// The replay itself: one clock, the candles up to it, and one trade at a time.
// No React and no chart here. The chart panes listen to `onChange` and ask
// `candles(tf)` for what they may show.

import {
  TF_MS, baseTimeframe, bucketEnd, bucketStart, decimalsFromCandles, historyStart,
} from './replayMarket';
import { createCandleStore, lowerBound } from './replayCandleStore';
import {
  closeByHand, directionSign, enterAtMarket, followExit, nearestFirst, orderTypeFor, runCandle, runFollow, stopMoveError, targetsError, ticketError,
} from './replayEngine';

const DAY = TF_MS['1D'];
// Candles shown when a pane opens. Older ones load when the user scrolls back.
export const FIRST_BARS = 500;
// How far ahead of the clock to keep loaded, so play does not stop to load.
const AHEAD_BARS = 300;
const MAX_FOLLOW_BARS = 5000;
const MAX_EMPTY_PAGES = 12;

/**
 * @param market, source      from resolveReplayMarket
 * @param clock               the moment the replay stands at (ms)
 * @param timeframes          what is on screen
 * @param helpers             higher timeframes an indicator reads from
 * @param saved               snapshot() of an earlier replay, to carry on from
 * @param fetchRange, windowMs  see replayCandleStore
 */
export function createReplay({
  market, source, clock: startClock, timeframes, helpers = [], saved = null, fetchRange, windowMs, now = () => Date.now(), sleep, newId = () => crypto.randomUUID(),
}) {
  const { kind } = market;
  const store = createCandleStore({ market, source, fetchRange, windowMs, now, ...(sleep ? { sleep } : {}) });
  const listeners = new Set();

  let base = baseTimeframe(saved?.base ? [...timeframes, saved.base] : timeframes, store.natives);
  let onScreen = timeframes;
  let behind = helpers;
  let clock = bucketStart(saved?.clock ?? startClock, base, kind);
  // Saved on finer candles that are gone by now: on to the end of this one, so
  // an open trade never meets prices from before its entry.
  if (saved && clock < saved.clock) clock = bucketEnd(clock, base, kind);
  let price = null;
  let decimals = market.decimals;
  let ticket = saved?.ticket || null;
  let position = saved?.position || null;
  let follows = saved?.follows || [];
  // Going back past a trade that was already taken would mean knowing its outcome.
  let earliest = saved?.earliest || 0;
  let ended = false;

  const tick = () => 10 ** -(decimals ?? 2);
  const round = (value) => (decimals == null ? value : Number(Number(value).toFixed(decimals)));

  const state = () => ({ base, clock, price, decimals, ticket, position, ended, canGoBack: !ticket && !position && clock > earliest });
  const emit = (change) => { for (const listener of listeners) listener({ ...change, ...state() }); };

  function readPrice() {
    const recent = store.visible(base, base, clock);
    if (!recent.length) { price = null; return; }
    if (decimals == null) decimals = decimalsFromCandles(recent);
    price = recent[recent.length - 1].c;
  }

  const helperTimeframe = () => (TF_MS[base] < TF_MS['30m'] ? '30m' : base);

  /** Everything the screen needs at the clock, plus the next stretch. */
  async function prepare() {
    const helper = helperTimeframe();
    const shown = [...new Set([...onScreen, ...behind])].filter((tf) => TF_MS[tf] >= TF_MS[base]);
    await Promise.all([
      ...shown.map((tf) => store.ensureVisible(tf, base, clock, FIRST_BARS)),
      store.ensureVisible(base, base, clock, FIRST_BARS),
      // Yesterday's and today's levels, over a long weekend too.
      store.ensureVisible(helper, base, clock, Math.ceil((8 * DAY) / TF_MS[helper])),
    ]);
    readPrice();
    prefetch();
  }

  function prefetch() {
    const reach = clock + AHEAD_BARS * TF_MS[base];
    if (!store.isLoaded(base, clock, reach)) store.ensure(base, clock, reach).catch(() => { /* asked for again when it is needed */ });
  }

  /** First base candle at or after the clock, over nights and weekends. Null at the present. */
  async function nextCandle() {
    const stretch = AHEAD_BARS * TF_MS[base];
    for (let from = clock; from < now(); from += stretch) {
      await store.ensure(base, from, from + stretch);
      const list = store.get(base);
      const candle = list[lowerBound(list, clock)];
      if (candle) return candle;
    }
    return null;
  }

  function record(closed, candle) {
    earliest = Math.max(earliest, clock);
    const last = closed.exits[closed.exits.length - 1];
    // Out at the first stop: there is nothing more to follow.
    if (last.reason === 'stop' && closed.stop === closed.initialStop) return null;
    const follow = followExit(closed);
    // The rest of the exit candle counts too, unless it reached the first stop.
    const run = candle ? runFollow(follow, candle) : { follow, done: false };
    if (!run.done) follows = [...follows.slice(-4), run.follow];
    return run;
  }

  function followOn(candle) {
    if (!follows.length) return [];
    const finished = [];
    const still = [];
    for (const f of follows) {
      const run = runFollow(f, candle);
      if (run.done) finished.push(run.follow); else still.push(run.follow);
    }
    follows = still;
    return finished;
  }

  /** Move the clock to `target`, candle by candle. Stops early when the trade fills or closes. */
  async function runTo(target) {
    await store.ensure(base, clock, target);
    const from = clock;
    const list = store.get(base);
    const events = [];
    const finished = [];
    let stopped = false;
    for (let i = lowerBound(list, clock); i < list.length && list[i].t < target; i += 1) {
      const candle = list[i];
      finished.push(...followOn(candle));
      const run = runCandle({ ticket, position }, candle);
      ticket = run.ticket;
      position = run.position;
      price = candle.c;
      clock = bucketEnd(candle.t, base, kind);
      events.push(...run.events);
      const closed = run.events.some((e) => e.type === 'closed');
      if (closed) {
        const done = position;
        position = null;
        const follow = record(done, candle);
        events[events.length - 1] = { ...events[events.length - 1], trade: done, follow: follow?.follow || null };
      }
      if (closed || run.events.some((e) => e.type === 'filled' || e.type === 'cancelled')) { stopped = true; break; }
    }
    if (!stopped) clock = target;
    ended = false;
    emit({ type: 'tick', from, events, followed: finished });
    prefetch();
    return { events, stopped };
  }

  /** One candle of `tf` forward. */
  async function step(tf) {
    const next = await nextCandle();
    if (!next) {
      ended = true;
      emit({ type: 'end' });
      return { events: [], stopped: true, ended: true };
    }
    return runTo(bucketEnd(bucketStart(next.t, tf, kind), tf, kind));
  }

  /** One candle of `tf` back. Only with no order or trade, and not past the last one. */
  function stepBack(tf) {
    if (!state().canGoBack) return false;
    const recent = store.visible(tf, base, clock, clock - 7 * DAY - TF_MS[tf]);
    const last = recent[recent.length - 1];
    if (!last) return false;
    clock = Math.max(earliest, last.t);
    ended = false;
    readPrice();
    emit({ type: 'reset' });
    return true;
  }

  /** Jump to a moment. With an open order or trade, every candle on the way is run. */
  async function goTo(target) {
    const to = Math.min(bucketStart(target, base, kind), bucketStart(now(), base, kind));
    if (to === clock) return { events: [], stopped: false };
    if (to > clock && (ticket || position)) return runTo(to);
    if (to < clock && !state().canGoBack) return { events: [], stopped: true };

    const finished = [];
    if (to > clock && follows.length) {
      if ((to - clock) / TF_MS[base] <= MAX_FOLLOW_BARS) {
        await store.ensure(base, clock, to);
        const list = store.get(base);
        for (let i = lowerBound(list, clock); i < list.length && list[i].t < to && follows.length; i += 1) finished.push(...followOn(list[i]));
      } else {
        finished.push(...follows);
        follows = [];
      }
    }
    const before = clock;
    clock = Math.max(to, to < clock ? earliest : 0);
    ended = false;
    try {
      await prepare();
    } catch (err) {
      clock = before;
      throw err;
    }
    emit({ type: 'reset', followed: finished });
    return { events: [], stopped: false };
  }

  /**
   * The next moment the local clock shows `minutes` after midnight on a day
   * with trading. Null when that is still in the future.
   */
  async function nextTimeOfDay(minutes) {
    const near = Math.max(2 * TF_MS['1H'], TF_MS[base]);
    for (let day = 0; day < 12; day += 1) {
      const d = new Date(clock);
      d.setDate(d.getDate() + day);
      d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      const at = d.getTime();
      if (at <= clock) continue;
      if (at >= now()) return null;
      await store.ensure(base, at - near, at + near);
      const list = store.get(base);
      const candle = list[lowerBound(list, at - TF_MS[base] + 1)];
      if (candle && candle.t < at + near) return at;
    }
    return null;
  }

  /** Show these timeframes. Throws a RangeError when one has no history here. */
  async function setTimeframes(tfs, helperTfs = behind) {
    const wanted = baseTimeframe(tfs, store.natives);
    const finer = TF_MS[wanted] < TF_MS[base];
    if (finer) {
      const start = historyStart(source, wanted, now());
      if (start && clock < start) throw new RangeError(String(start));
    }
    const before = { onScreen, behind, base };
    onScreen = tfs;
    behind = helperTfs;
    // The base only gets finer: the clock may stand in the middle of a coarser candle.
    if (finer) base = wanted;
    try {
      await prepare();
    } catch (err) {
      ({ onScreen, behind, base } = before);
      throw err;
    }
    emit({ type: 'timeframes' });
  }

  // ── The trade ────────────────────────────────────────────────────────

  function clean({ direction, timeframe, entry, stop, targets = [] }) {
    const toEntry = targets.some((t) => t.toEntry);
    return {
      direction,
      // The timeframe it was taken on, kept for the record.
      timeframe: timeframe || null,
      entry: round(entry),
      stop: round(stop),
      targets: nearestFirst(targets.map((t) => ({ price: round(t.price), fraction: t.fraction })), directionSign(direction))
        // Only the first one to be reached moves the stop to the entry.
        .map((t, i) => ({ ...t, toEntry: toEntry && i === 0 })),
    };
  }

  /** Place an order. Returns a Hebrew reason when it is not possible. */
  function place(draft) {
    if (ticket || position) return 'יש כבר עסקה פתוחה';
    if (price == null) return 'אין עדיין מחיר';
    const order = clean(draft);
    const type = orderTypeFor(order.direction, order.entry, price, tick());
    if (type === 'market') order.entry = price;
    const problem = ticketError(order);
    if (problem) return problem;
    const id = newId();
    if (type === 'market') position = enterAtMarket({ id, ...order }, price, clock);
    else ticket = { id, type, placedAt: clock, ...order };
    emit({ type: 'trade', events: [{ type: type === 'market' ? 'filled' : 'placed', price: order.entry, at: clock }] });
    return null;
  }

  function cancelOrder() {
    if (!ticket) return;
    ticket = null;
    emit({ type: 'trade', events: [] });
  }

  function changeOrder(patch) {
    const next = clean({ ...ticket, ...patch });
    const type = orderTypeFor(next.direction, next.entry, price, tick());
    const problem = ticketError(next) || (type === 'market' ? 'הכניסה צריכה להיות רחוקה מהמחיר הנוכחי' : null);
    if (!problem) ticket = { ...ticket, ...next, type };
    return problem;
  }

  function changePosition({ stop, targets }) {
    const next = clean({ ...position, stop: stop ?? position.stop, targets: targets || position.targets });
    const problem = (stop == null ? null : stopMoveError(position, next.stop, price)) || (targets ? targetsError(position, next.targets, price) : null);
    if (!problem) position = { ...position, stop: next.stop, targets: next.targets };
    return problem;
  }

  /**
   * Change the waiting order or the open trade: { entry, stop, targets }, any
   * of them. Returns a Hebrew reason when it is not possible.
   */
  function change(patch) {
    if (!ticket && !position) return null;
    const problem = ticket ? changeOrder(patch) : changePosition(patch);
    emit({ type: 'trade', events: [] });
    return problem;
  }

  /** Close part (0-1) of what is open, at the price on screen. */
  function close(share) {
    if (!position) return;
    const next = closeByHand(position, share, price, clock);
    const exit = next.exits[next.exits.length - 1];
    if (next.left) {
      position = next;
      emit({ type: 'trade', events: [{ type: 'partial', reason: 'manual', price: exit.price, at: clock }] });
      return;
    }
    position = null;
    const follow = record(next, null);
    emit({ type: 'trade', events: [{ type: 'closed', reason: 'manual', price: exit.price, at: clock, trade: next, follow: follow?.follow || null }] });
  }

  const snapshot = () => ({
    base, clock, ticket, position, follows, earliest,
  });

  return {
    market,
    source,
    state,
    prepare,
    step,
    stepBack,
    goTo,
    nextTimeOfDay,
    setTimeframes,
    place,
    cancelOrder,
    change,
    close,
    snapshot,
    /**
     * What `tf` looked like at the clock, or at an earlier moment. Without
     * `from`: all that is loaded without a hole.
     */
    candles: (tf, from = 0, until = clock) => {
      const at = Math.min(until, clock);
      const loaded = store.loadedFrom(tf, base, at);
      return loaded >= at ? [] : store.visible(tf, base, at, Math.max(from, loaded));
    },
    /** Older candles of a pane, before `before`. `more` is false at the start of history. */
    async loadOlder(tf, before, bars = FIRST_BARS) {
      const main = baseTimeframe([tf], store.natives);
      const start = historyStart(source, main, now()) ?? 0;
      for (let from = before, page = 0; from > start && page < MAX_EMPTY_PAGES; page += 1) {
        from = Math.max(start, from - bars * TF_MS[tf]);
        await store.ensure(main, from, before);
        const candles = store.visible(tf, base, clock, Math.max(from, store.loadedFrom(tf, base, clock))).filter((c) => c.t < before);
        if (candles.length) return { candles, more: from > start };
        // Crypto trades around the clock, so an empty page is before the
        // listing. Any other market may just have been closed.
        if (kind === 'crypto') break;
      }
      return { candles: [], more: false };
    },
    levelCandles: (until = clock) => store.visible(helperTimeframe(), base, Math.min(until, clock), Math.min(until, clock) - 8 * DAY),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
