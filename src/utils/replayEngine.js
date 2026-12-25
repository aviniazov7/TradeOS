// One trade inside a backtest replay: the waiting order, the open position and
// its exits. Pure: every function returns new objects. A candle is { t, o, h, l, c }.
//
// A candle does not say in which order its prices traded, so what is unknown is
// decided against the trade:
//   - stop and target inside the same candle            → the stop
//   - a stop order fills and the candle reaches the stop → stopped
// What is certain is used as is: a candle that opens beyond a level fills at its
// open, like a real gap.

const EPS = 1e-9;
const ROUNDING = 0.005;

export const directionSign = (direction) => (direction === 'short' ? -1 : 1);

/** 'market', 'stop' (enter on a break) or 'limit' (enter on a pullback). */
export function orderTypeFor(direction, entry, price, tick = 0) {
  const diff = (entry - price) * directionSign(direction);
  if (Math.abs(diff) <= tick / 2 + EPS) return 'market';
  return diff > 0 ? 'stop' : 'limit';
}

/** Hebrew reason an order cannot be placed, or null. */
export function ticketError({ direction, entry, stop, targets = [] }) {
  const s = directionSign(direction);
  if (!(entry > 0)) return 'חסר מחיר כניסה';
  if (!(stop > 0)) return 'חסר סטופ';
  if ((entry - stop) * s <= EPS) return s > 0 ? 'בלונג הסטופ צריך להיות מתחת לכניסה' : 'בשורט הסטופ צריך להיות מעל הכניסה';
  for (const target of targets) {
    if ((target.price - entry) * s <= EPS) return s > 0 ? 'בלונג היעד צריך להיות מעל הכניסה' : 'בשורט היעד צריך להיות מתחת לכניסה';
  }
  const share = targets.reduce((sum, t) => sum + t.fraction, 0);
  if (share > 1 + EPS) return 'היעדים סוגרים יותר מ-100% מהעסקה';
  return null;
}

export const nearestFirst = (targets, s) => [...targets].sort((a, b) => (a.price - b.price) * s);

function openPosition(ticket, fill, at) {
  return {
    id: ticket.id,
    direction: ticket.direction,
    timeframe: ticket.timeframe || null,
    orderType: ticket.type,
    entry: fill,
    entryAt: at,
    initialStop: ticket.stop,
    stop: ticket.stop,
    // R is measured from the real fill, also when the entry gapped.
    risk: Math.abs(fill - ticket.stop),
    targets: nearestFirst(ticket.targets || [], directionSign(ticket.direction)),
    plannedTarget: (ticket.targets || []).length ? nearestFirst(ticket.targets, directionSign(ticket.direction)).at(-1).price : null,
    left: 1,
    exits: [],
    best: fill,
    worst: fill,
  };
}

/** Enter now, at the last price on screen. */
export function enterAtMarket(ticket, price, at) {
  return openPosition({ ...ticket, type: 'market' }, price, at);
}

/** What the stop is protecting right now, for the exit label. */
export function stopKind(position) {
  const s = directionSign(position.direction);
  const locked = (position.stop - position.entry) * s;
  if (Math.abs(locked) <= position.risk * 0.001) return 'breakeven';
  return locked > 0 ? 'trail' : 'stop';
}

function exitPart(position, fraction, price, at, reason) {
  // Percents are whole numbers on screen. What is left of the rounding goes out too.
  const part = position.left - fraction <= ROUNDING + EPS ? position.left : fraction;
  return {
    ...position,
    left: position.left - part,
    exits: [...position.exits, { price, fraction: part, at, reason }],
  };
}

/**
 * Close `share` (0-1) of what is still open, by hand. The targets shrink by
 * the same share, so two halves stay two halves of what is left.
 */
export function closeByHand(position, share, price, at) {
  const next = exitPart(position, share >= 1 ? position.left : position.left * share, price, at, 'manual');
  return { ...next, targets: next.targets.map((t) => ({ ...t, fraction: t.fraction * (1 - Math.min(1, share)) })) };
}

/** Hebrew reason the stop cannot move there, or null. */
export function stopMoveError(position, stop, price) {
  if (!(stop > 0)) return 'מחיר לא תקין';
  if ((price - stop) * directionSign(position.direction) <= EPS) return 'הסטופ חייב להישאר בצד השני של המחיר';
  return null;
}

/** Hebrew reason an open trade cannot have these targets, or null. */
export function targetsError(position, targets, price) {
  if (targets.some((t) => !(t.price > 0) || !(t.fraction > 0))) return 'מחיר או אחוז לא תקינים';
  if (targets.some((t) => (t.price - price) * directionSign(position.direction) <= EPS)) return 'המחיר כבר עבר את היעד הזה';
  if (targets.reduce((sum, t) => sum + t.fraction, 0) > position.left + ROUNDING * targets.length + EPS) return 'היעדים סוגרים יותר ממה שנשאר פתוח';
  return null;
}

/**
 * Run the open position through one candle.
 * `entered` is set on the candle the order filled in:
 *   'gap'    filled at the open, so the whole candle came after the entry
 *   'stop'   filled on the way up (long): the high came after, the low is unknown
 *   'limit'  filled on the way down (long): the low came after, the high is unknown
 */
function runPosition(position, candle, entered = null) {
  const s = directionSign(position.direction);
  const at = candle.t;
  // In these units every trade is a long: higher is better.
  const open = (entered ? position.entry : candle.o) * s;
  const close = candle.c * s;
  const high = (s > 0 ? candle.h : candle.l) * s;
  const low = (s > 0 ? candle.l : candle.h) * s;
  // After a limit fill the high may have been before the entry. The close was not.
  const best = entered === 'limit' ? Math.max(open, close) : high;
  // The same for the low after a stop order filled: it still stops the trade
  // out below, but "how far it went against me" counts only what is certain.
  const worst = entered === 'stop' ? Math.min(open, close) : low;

  let next = position;
  const events = [];
  const exit = (fraction, price, reason) => {
    next = exitPart(next, fraction, price * s, at, reason);
    events.push({ type: next.left ? 'partial' : 'closed', reason, price: price * s, at });
  };
  const takeTarget = (target, price) => {
    next = { ...next, targets: next.targets.slice(1) };
    exit(target.fraction, price, 'target');
    // Never back from a stop that already locks in more.
    if (next.left && target.toEntry) next = { ...next, stop: Math.max(next.stop * s, next.entry * s) * s };
  };
  const mark = (upTo, downTo) => {
    next = {
      ...next,
      best: Math.max(next.best * s, upTo) * s,
      worst: Math.min(next.worst * s, downTo) * s,
    };
  };

  // Opened beyond the stop: out at the open.
  if (open <= next.stop * s + EPS) {
    mark(open, open);
    exit(next.left, open, stopKind(next));
    return { position: next, events };
  }
  // Opened beyond a target: that part is certain, before anything else in the candle.
  while (next.left && next.targets.length && open >= next.targets[0].price * s - EPS) {
    mark(open, open);
    takeTarget(next.targets[0], open);
  }
  if (!next.left) return { position: next, events };

  if (low <= next.stop * s + EPS) {
    mark(open, next.stop * s);
    exit(next.left, next.stop * s, stopKind(next));
    return { position: next, events };
  }
  while (next.left && next.targets.length && best >= next.targets[0].price * s - EPS) {
    const price = next.targets[0].price * s;
    mark(price, worst);
    takeTarget(next.targets[0], price);
  }
  if (!next.left) return { position: next, events };

  // A target moved the stop to the entry and the candle still closed behind it:
  // price certainly came back.
  if (close <= next.stop * s + EPS) {
    mark(best, worst);
    exit(next.left, next.stop * s, stopKind(next));
    return { position: next, events };
  }
  mark(best, worst);
  return { position: next, events };
}

/**
 * Run a waiting order or an open position through one candle.
 * @returns { ticket, position, events } events: filled | cancelled | partial | closed
 */
export function runCandle({ ticket = null, position = null }, candle) {
  if (position) {
    const run = runPosition(position, candle);
    return { ticket, position: run.position, events: run.events };
  }
  if (!ticket) return { ticket, position, events: [] };

  const s = directionSign(ticket.direction);
  const entry = ticket.entry * s;
  const open = candle.o * s;
  const high = (s > 0 ? candle.h : candle.l) * s;
  const low = (s > 0 ? candle.l : candle.h) * s;
  const gapped = ticket.type === 'stop' ? open >= entry : open <= entry;
  const reached = gapped || (ticket.type === 'stop' ? high >= entry - EPS : low <= entry + EPS);
  if (!reached) return { ticket, position: null, events: [] };

  const fill = (gapped ? open : entry) * s;
  // Opened past the order's own stop, or past its target: there is no trade left to take.
  const target = (ticket.targets || []).length ? nearestFirst(ticket.targets, s)[0].price : null;
  if ((fill - ticket.stop) * s <= EPS || (target !== null && (target - fill) * s <= EPS)) {
    return { ticket: null, position: null, events: [{ type: 'cancelled', price: candle.o, at: candle.t }] };
  }
  const opened = openPosition(ticket, fill, candle.t);
  const run = runPosition(opened, candle, gapped ? 'gap' : ticket.type);
  return {
    ticket: null,
    position: run.position,
    events: [{ type: 'filled', price: fill, at: candle.t }, ...run.events],
  };
}

const inR = (position, price) => ((price - position.entry) * directionSign(position.direction)) / position.risk;

/** R already banked by exits. */
export const bankedR = (position) => position.exits.reduce((sum, x) => sum + x.fraction * inR(position, x.price), 0);
/** Banked R plus what the open part is worth at `price`. */
export const totalR = (position, price) => bankedR(position) + position.left * inR(position, price);
/** How far it went for and against the trade while it was open, in R (both ≥ 0). */
export const bestR = (position) => Math.max(0, inR(position, position.best));
export const worstR = (position) => Math.max(0, -inR(position, position.worst));

/** Average exit price, weighted by how much was closed at each exit. */
export function averageExit(position) {
  const closed = position.exits.reduce((sum, x) => sum + x.fraction, 0);
  if (!closed) return null;
  return position.exits.reduce((sum, x) => sum + x.fraction * x.price, 0) / closed;
}

// ── After the exit ──────────────────────────────────────────────────────
// "How far would it have gone with the original stop?" Followed only as the
// replay moves on, so it never tells what comes next.

export function followExit(position) {
  return {
    id: position.id,
    direction: position.direction,
    entry: position.entry,
    risk: position.risk,
    stop: position.initialStop,
    best: position.best,
  };
}

/** @returns { follow, done } done once the original stop has been touched */
export function runFollow(follow, candle) {
  const s = directionSign(follow.direction);
  const low = (s > 0 ? candle.l : candle.h) * s;
  if (low <= follow.stop * s + EPS) return { follow, done: true };
  const high = (s > 0 ? candle.h : candle.l) * s;
  return high > follow.best * s ? { follow: { ...follow, best: high * s }, done: false } : { follow, done: false };
}

export const followR = (follow) => Math.max(0, ((follow.best - follow.entry) * directionSign(follow.direction)) / follow.risk);
