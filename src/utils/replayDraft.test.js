import { describe, expect, it } from 'vitest';
import {
  addRow, changeAt, draftOrder, draftTargets, exitRows, finishedTrade, moveDraft, placedTargets, plannedR, shortR, startDraft, structureStop, targetIndex,
  tradeView, withDrag,
} from './replayDraft';
import { ticketError } from './replayEngine';

const candles = Array.from({ length: 12 }, (_, i) => ({ t: i, o: 100, h: 101, l: 99, c: 100 }));
const long = (extra = {}) => ({ direction: 'long', entry: null, stop: 98, targets: [{ r: 3, percent: 100 }], toEntry: true, ...extra });
const twoTargets = [{ r: 2, percent: 40 }, { r: 3, percent: 60 }];

describe('structureStop', () => {
  it('sits behind the last swing low of a long and the swing high of a short', () => {
    const list = [...candles, { t: 13, o: 100, h: 102, l: 95, c: 101 }];
    expect(structureStop({ direction: 'long', price: 101, candles: list, decimals: 2 })).toBeLessThan(95);
    expect(structureStop({ direction: 'short', price: 101, candles: list, decimals: 2 })).toBeGreaterThan(102);
  });

  it('keeps a distance when the price stands on the swing itself', () => {
    const list = candles.map((c) => ({ ...c, l: 100 }));
    expect(structureStop({ direction: 'long', price: 100, candles: list, decimals: 2 })).toBeLessThanOrEqual(99);
  });

  it('has an answer with no candles', () => {
    expect(structureStop({ direction: 'long', price: 100, candles: [], decimals: 2 })).toBe(99);
  });
});

describe('a draft', () => {
  it('starts at the price on screen with a copy of the saved exit plan', () => {
    const order = { targets: twoTargets, toEntry: true };
    const draft = startDraft({ direction: 'long', price: 100, candles, decimals: 2, order });
    expect(draft).toMatchObject({ entry: null, targets: twoTargets, toEntry: true });
    expect(draft.targets[0]).not.toBe(twoTargets[0]);
    const at100 = draftOrder(draft, 100, 2);
    expect(at100.type).toBe('market');
    expect(at100.entry).toBe(100);
    // The price moved on before the trade was opened: the entry follows it.
    expect(draftOrder(draft, 100.5, 2).entry).toBe(100.5);
  });

  it('keeps the targets at their R when the stop moves', () => {
    expect(draftOrder(long(), 100, 2).targets).toEqual([{ price: 106, fraction: 1, toEntry: true, r: 3 }]);
    const after = draftOrder(moveDraft(long(), 'stop', 99, 100, 2), 100, 2);
    expect(after.targets[0].price).toBe(103);
  });

  it('turns a dragged entry into a breakout or a limit order, and back into a market order', () => {
    const up = moveDraft(long(), 'entry', 101, 100, 2);
    expect(draftOrder(up, 100, 2).type).toBe('stop');
    expect(draftOrder(moveDraft(long(), 'entry', 99, 100, 2), 100, 2).type).toBe('limit');
    expect(moveDraft(up, 'entry', 100, 100, 2).entry).toBeNull();
  });

  it('reads a dragged target as R and never lets it pass the entry', () => {
    expect(moveDraft(long(), 'target:0', 105, 100, 2).targets).toEqual([{ r: 2.5, percent: 100 }]);
    expect(moveDraft(long(), 'target:0', 90, 100, 2).targets[0].r).toBe(0.1);
    const short = { ...long({ targets: twoTargets }), direction: 'short', stop: 102 };
    expect(moveDraft(short, 'target:1', 90, 100, 2).targets).toEqual([twoTargets[0], { r: 5, percent: 60 }]);
  });

  it('ignores a line dragged to nowhere', () => {
    const draft = long();
    expect(moveDraft(draft, 'stop', NaN, 100, 2)).toBe(draft);
    expect(moveDraft(draft, 'stop', -4, 100, 2)).toBe(draft);
  });

  it('can be placed only when every line is on its side', () => {
    const check = (draft) => ticketError(draftOrder(draft, 100, 2));
    expect(check(long())).toBeNull();
    // Without a target the trade is closed by the stop or by hand.
    expect(check(long({ targets: [] }))).toBeNull();
    expect(check(long({ stop: 101 }))).toContain('מתחת לכניסה');
    expect(check(long({ targets: [{ r: 2, percent: 60 }, { r: 3, percent: 60 }] }))).toContain('100%');
  });
});

describe('the exit plan', () => {
  it('shows a typed R as it was typed, also when the price had to be rounded', () => {
    // The risk is 0.7, so 3R is 102.1. With no decimals the price becomes 102.
    const order = draftOrder(long({ stop: 99.3 }), 100, 0);
    expect(order.targets[0].price).toBe(102);
    expect(exitRows(order)).toEqual([{ price: 102, r: 3, percent: 100 }]);
    // Saving the untouched row again changes nothing.
    expect(draftTargets(order, exitRows(order))).toEqual([{ r: 3, percent: 100 }]);
  });

  it('turns a typed price into R, and leaves a price on the wrong side for the check to refuse', () => {
    const order = draftOrder(long(), 100, 2);
    expect(draftTargets(order, [{ price: 109, percent: 100 }])).toEqual([{ r: 4.5, percent: 100 }]);
    const wrong = long({ targets: draftTargets(order, [{ price: 99, percent: 100 }]) });
    expect(ticketError(draftOrder(wrong, 100, 2))).toContain('מעל הכניסה');
  });

  it('gives a new target what no other one closes, or half of the last one', () => {
    expect(addRow([])).toEqual([{ r: 3, percent: 100 }]);
    expect(addRow([{ r: 3, percent: 100 }])).toEqual([{ r: 3, percent: 50 }, { r: 6, percent: 50 }]);
    expect(addRow([{ r: 2, percent: 30 }])).toEqual([{ r: 2, percent: 30 }, { r: 4, percent: 70 }]);
    // Half the trade is closed and the price already stands at 4.2R.
    expect(addRow([], { left: 50, now: 4.2 })).toEqual([{ r: 6, percent: 50 }]);
    // Nothing left to split.
    expect(addRow([{ r: 2, percent: 99 }, { r: 3, percent: 1 }])).toHaveLength(2);
  });

  it('sums the plan in R', () => {
    expect(plannedR(twoTargets)).toBe(2.6);
    expect(plannedR([])).toBe(0);
  });

  it('changes the targets of an open trade by price or by R, from its first risk', () => {
    const position = { direction: 'short', entry: 100, risk: 2, stop: 100, targets: [{ price: 95.123, fraction: 0.5, toEntry: true }, { price: 90, fraction: 0.5, toEntry: false }] };
    const rows = exitRows(position);
    expect(rows).toEqual([{ price: 95.123, r: 2.44, percent: 50 }, { price: 90, r: 5, percent: 50 }]);
    const next = placedTargets(position, changeAt(rows, 1, { r: 6, price: undefined }), 2);
    // The row that was not touched keeps its price.
    expect(next).toEqual([{ price: 95.123, fraction: 0.5, toEntry: true }, { price: 88, fraction: 0.5, toEntry: true }]);
  });
});

describe('tradeView', () => {
  const base = { price: 100, clock: 5000, decimals: 2 };

  it('shows nothing without a trade', () => {
    expect(tradeView(base)).toEqual({ lines: [], box: null });
  });

  it('names each line of a draft so the drag can find its way back', () => {
    const { lines, box } = tradeView({ ...base, draft: long({ targets: twoTargets }) });
    expect(lines.map((l) => l.id)).toEqual(['entry', 'stop', 'target:0', 'target:1']);
    expect(lines.map((l) => targetIndex(l.id))).toEqual([null, null, 0, 1]);
    expect(lines.every((l) => l.draggable)).toBe(true);
    // Apart, so a browser has nothing to put in the wrong order.
    expect(lines.map((l) => [l.words, l.number])).toEqual([['כניסה עכשיו', ''], ['סטופ', '-1R'], ['TP1', '40% +2R'], ['TP2', '60% +3R']]);
    expect(box).toEqual({ at: 5000, entry: 100, stop: 98, target: 106 });
  });

  it('locks the entry of an open trade and measures R from its first stop', () => {
    const position = { direction: 'long', entry: 100, entryAt: 1000, risk: 2, stop: 101, targets: [{ price: 106, fraction: 1 }] };
    const { lines, box } = tradeView({ ...base, position });
    expect(lines[0].draggable).toBe(false);
    expect(lines.map((l) => [l.words, l.number])).toEqual([['כניסה', ''], ['סטופ', '+0.5R'], ['יעד', '+3R']]);
    expect(lines[2].id).toBe('target:0');
    expect(box.at).toBe(1000);
  });
});

it('shows a dragged line where the pointer is, before it is let go', () => {
  const trade = { entry: 100, stop: 98, targets: [{ price: 104, fraction: 0.5 }, { price: 106, fraction: 0.5 }] };
  expect(withDrag(trade, null)).toBe(trade);
  expect(withDrag(null, { id: 'stop', price: 99 })).toBeNull();
  expect(withDrag(trade, { id: 'stop', price: 99 })).toEqual({ ...trade, stop: 99 });
  expect(withDrag(trade, { id: 'target:1', price: 110 }).targets.map((t) => t.price)).toEqual([104, 110]);
});

it('marks a saved trade on the chart with its result', () => {
  const saved = { replayId: 'x', date: '2026-11-20T10:00:00.000Z', exitDate: '2026-11-20T12:00:00.000Z', entryPrice: 100, exitPrice: 104, direction: 'long', rResult: 2 };
  expect(finishedTrade(saved)).toEqual({
    id: 'x', entryAt: Date.UTC(2026, 10, 20, 10), entry: 100, exitAt: Date.UTC(2026, 10, 20, 12), exit: 104, long: true, text: '+2R', tone: 'profit',
  });
  expect(finishedTrade({ ...saved, rResult: -1 }).tone).toBe('loss');
  expect(finishedTrade({ ...saved, rResult: 0 }).tone).toBe('flat');
});

it('writes R short', () => {
  expect(shortR(2.4)).toBe('+2.4R');
  expect(shortR(-1)).toBe('-1R');
  expect(shortR(0.001)).toBe('0R');
  expect(shortR(12.345)).toBe('+12.3R');
});
