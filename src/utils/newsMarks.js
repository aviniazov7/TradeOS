// Where the economic news go on a chart: a small pill under the candle each of
// them came in. One that has no room joins the stronger one next to it, so
// nothing is lost and nothing is written over something else.
//
// Pure, and cheap enough to run on every redraw.

import { NEWS, byRank, byTime, isKnown, isOut, newsBetween, newsCode } from './econNews';
import { TF_MS, bucketStart } from './replayMarket';

const GAP = 4; // px between two pills

/** The first candle that opens at `t` or later. */
function firstOpen({ count, at }, t) {
  let low = 0;
  let high = count;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (at(mid) < t) low = mid + 1; else high = mid;
  }
  return low;
}

/**
 * @param events   in order of time
 * @param clock    what comes after it is still a secret
 * @param opens    { count, at(i) } when each candle opens, with the ones still ahead after the last
 * @param from, to the candles in sight, by their place in `opens`
 * @param x        (i) → the middle of candle i, in px
 * @param measure  (text) → the width of a pill with it, in px
 * @returns [{ key, x, text, width, high, out, events }] with the strongest first
 */
export function newsMarks({ events, clock, tf, kind, opens, from, to, x, measure }) {
  const first = Math.max(0, from);
  const last = Math.min(opens.count - 1, to);
  if (last < first) return [];
  const end = last + 1 < opens.count ? opens.at(last + 1) : opens.at(last) + TF_MS[tf];

  const candles = new Map();
  for (const e of newsBetween(events, opens.at(first), end)) {
    // While the market rested: under the candle it opened with.
    const i = isKnown(e, clock) ? firstOpen(opens, bucketStart(e.at, tf, kind)) : opens.count;
    if (i < opens.count) candles.set(i, [...(candles.get(i) || []), e]);
  }

  const placed = [];
  const wanted = [...candles].map(([i, list]) => ({ x: x(i), events: list.sort(byRank), room: measure(`${NEWS[list[0].kind].code} +9`) }));
  for (const mark of wanted.sort((a, b) => byRank(a.events[0], b.events[0]))) {
    const near = placed.find((p) => Math.abs(p.x - mark.x) < (p.room + mark.room) / 2 + GAP);
    if (near) near.events.push(...mark.events); else placed.push(mark);
  }
  return placed.map(({ x: middle, events: [strongest, ...rest] }) => {
    const all = [strongest, ...rest].sort(byTime);
    const text = newsCode(all);
    return { key: strongest.id, x: middle, text, width: measure(text), high: NEWS[strongest.kind].high, out: isOut(strongest, clock), events: all };
  });
}
