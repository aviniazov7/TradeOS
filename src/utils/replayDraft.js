// The order a user is preparing on the replay chart, before it is placed, and
// the lines a trade shows on the chart in each of its stages.
//
// Everything hangs on R: the stop sets the risk, and the targets are kept as
// multiples of it. Moving the stop moves the targets with it.

import { directionSign, nearestFirst, orderTypeFor } from './replayEngine';

const STOP_BARS = 10;

const at = (value, decimals) => Number(value.toFixed(decimals));
const r2 = (n) => Number(n.toFixed(2));

/** '+2.4R', '-1R', '0R' */
export function shortR(r) {
  const n = Number(r.toFixed(Math.abs(r) >= 10 ? 1 : 2));
  if (!n) return '0R';
  return `${n > 0 ? '+' : ''}${n}R`;
}

/**
 * A stop behind the last swing: the extreme of the last candles, and at least
 * one average candle away so it is not inside the noise.
 */
export function structureStop({ direction, price, candles, decimals }) {
  const s = directionSign(direction);
  const recent = candles.slice(-STOP_BARS);
  const tick = 10 ** -decimals;
  if (!recent.length) return at(price * (1 - 0.01 * s), decimals);
  const size = recent.reduce((sum, c) => sum + (c.h - c.l), 0) / recent.length;
  const extreme = s > 0 ? Math.min(...recent.map((c) => c.l)) : Math.max(...recent.map((c) => c.h));
  const behind = extreme - s * Math.max(tick, size * 0.1);
  const nearest = price - s * Math.max(size, 5 * tick);
  return at(s > 0 ? Math.min(behind, nearest) : Math.max(behind, nearest), decimals);
}

/** order: the saved exit plan { targets: [{ r, percent }], toEntry } */
export function startDraft({ direction, price, candles, decimals, order }) {
  return {
    direction,
    // null: enter at the price on screen, also when it moves on.
    entry: null,
    stop: structureStop({ direction, price, candles, decimals }),
    targets: order.targets.map((t) => ({ ...t })),
    // The stop moves to the entry once the nearest target is taken.
    toEntry: order.toEntry,
  };
}

/** The draft as real prices: { direction, entry, stop, risk, targets, type }. */
export function draftOrder(draft, price, decimals) {
  const s = directionSign(draft.direction);
  const entry = draft.entry ?? price;
  const risk = Math.abs(entry - draft.stop);
  return {
    direction: draft.direction,
    entry,
    stop: draft.stop,
    risk,
    type: orderTypeFor(draft.direction, entry, price, 10 ** -decimals),
    // `r` stays as it was typed. Measured from the rounded price it would drift.
    targets: draft.targets.map((t) => ({ price: at(entry + s * t.r * risk, decimals), fraction: t.percent / 100, toEntry: draft.toEntry, r: t.r })),
  };
}

// ── The exit plan: one row a target, { r, percent } ─────────────────────

const riskOf = (trade) => trade.risk ?? Math.abs(trade.entry - trade.stop);

/** Where a price stands for a trade in any stage, in R. */
export function inR(trade, price) {
  const risk = riskOf(trade);
  return risk ? r2(((price - trade.entry) * directionSign(trade.direction)) / risk) : 0;
}

/** The targets of a trade in any stage as rows: { price, r, percent }. */
export const exitRows = (trade) => trade.targets.map((t) => ({ price: t.price, r: t.r ?? inR(trade, t.price), percent: Math.round(t.fraction * 100) }));

/** What the rows make when every one is reached, in R. */
export const plannedR = (rows) => r2(rows.reduce((sum, t) => sum + t.r * t.percent, 0) / 100);

/**
 * One more row: it takes what no other row closes, or half of the last one.
 * left: how much of the trade is still open (%). now: where the price is, in R.
 */
export function addRow(rows, { left = 100, now = 0 } = {}) {
  const rs = rows.map((t) => t.r);
  const r = Math.max(rows.length ? r2(Math.max(...rs) + Math.min(...rs)) : 3, Math.ceil(now + 1));
  const open = left - rows.reduce((sum, t) => sum + t.percent, 0);
  if (open >= 1) return [...rows, { r, percent: open }];
  const last = rows[rows.length - 1];
  const half = Math.floor((last?.percent || 0) / 2);
  return half ? [...rows.slice(0, -1), { ...last, percent: last.percent - half }, { r, percent: half }] : rows;
}

/** The targets of a placed trade with its rows changed. A row that keeps its price keeps it to the last digit. */
export function placedTargets(trade, rows, decimals) {
  const [s, risk] = [directionSign(trade.direction), riskOf(trade)];
  const toEntry = trade.targets.some((t) => t.toEntry);
  return rows.map(({ price, r, percent }) => ({ price: price ?? at(trade.entry + s * r * risk, decimals), fraction: percent / 100, toEntry }));
}

/** The rows as targets of a draft, where a typed price becomes R. */
export const draftTargets = (order, rows) => rows.map(({ price, r, percent }) => ({ r: r ?? inR(order, price), percent }));

/** The number of a target line: 'target:1' → 1. Null for the entry and the stop. */
export const targetIndex = (line) => (line.startsWith('target:') ? Number(line.slice(7)) : null);

/** The list with one row changed. */
export const changeAt = (list, index, patch) => list.map((x, i) => (i === index ? { ...x, ...patch } : x));

/**
 * A line of the draft was dragged. The entry and the stop can also be typed.
 * line: 'entry' | 'stop' | 'target:0', 'target:1'...
 */
export function moveDraft(draft, line, value, price, decimals) {
  if (!(value > 0)) return draft;
  const to = at(value, decimals);
  if (line === 'stop') return { ...draft, stop: to };
  if (line === 'entry') return { ...draft, entry: orderTypeFor(draft.direction, to, price, 10 ** -decimals) === 'market' ? null : to };
  // Never on or behind the entry, whichever way it is dragged.
  const r = Math.max(0.1, inR(draftOrder(draft, price, decimals), to));
  return { ...draft, targets: changeAt(draft.targets, targetIndex(line), { r }) };
}

// ── Lines on the chart ──────────────────────────────────────────────────

export const ORDER_LABEL = { market: 'כניסה עכשיו', stop: 'כניסה בפריצה', limit: 'כניסה בלימיט' };

// Right-to-left words with the number kept in its own direction.
const label = (words, number) => `\u2067${words}${number ? ` \u2066${number}\u2069` : ''}\u2069`;
const percentOf = (fraction) => (fraction < 0.995 ? `${Math.round(fraction * 100)}% ` : '');

/** { lines, box } for the chart, or an empty view when there is no trade. */
export function tradeView({ draft, ticket, position, price, clock, decimals }) {
  const open = position || ticket;
  const order = !open && draft ? draftOrder(draft, price, decimals) : null;
  const trade = open || order;
  if (!trade) return { lines: [], box: null };

  const rText = (p) => (riskOf(trade) ? shortR(inR(trade, p)) : '');
  const type = ticket ? ticket.type : order?.type;
  const furthest = trade.targets.length ? nearestFirst(trade.targets, directionSign(trade.direction)).at(-1).price : null;
  return {
    lines: [
      {
        id: 'entry', price: trade.entry, tone: 'entry', draggable: !position, dashed: !position,
        text: label(position ? 'כניסה' : ORDER_LABEL[type]),
      },
      { id: 'stop', price: trade.stop, tone: 'stop', draggable: true, dashed: false, text: label('סטופ', rText(trade.stop)) },
      ...trade.targets.map((t, i) => ({
        id: `target:${i}`, price: t.price, tone: 'target', draggable: true, dashed: false,
        text: label(trade.targets.length > 1 ? `TP${i + 1}` : 'יעד', `${percentOf(t.fraction)}${rText(t.price)}`),
      })),
    ],
    box: { at: position ? position.entryAt : clock, entry: trade.entry, stop: trade.stop, target: furthest },
  };
}

/** An order or an open trade as it would be with the dragged line where the pointer is. */
export function withDrag(trade, drag) {
  if (!trade || !drag) return trade;
  const index = targetIndex(drag.id);
  return index === null ? { ...trade, [drag.id]: drag.price } : { ...trade, targets: changeAt(trade.targets, index, { price: drag.price }) };
}

/** A saved replay trade as the chart marks it: where it went in and out, and its result. */
export const finishedTrade = (t) => ({
  id: t.replayId,
  entryAt: Date.parse(t.date),
  entry: t.entryPrice,
  exitAt: Date.parse(t.exitDate),
  exit: t.exitPrice,
  long: t.direction === 'long',
  text: shortR(t.rResult),
  tone: t.rResult > 0 ? 'profit' : t.rResult < 0 ? 'loss' : 'flat',
});
