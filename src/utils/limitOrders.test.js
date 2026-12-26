import { describe, expect, it } from 'vitest';
import { fillsOrder, isFilledAt, isWaiting, mayWait } from './limitOrders';

const order = (over) => ({ id: 'o1', orderType: 'limit', status: 'open', direction: 'long', entryPrice: 100, exitPrice: null, exits: null, source: 'manual', ...over });

describe('limit orders of the journal', () => {
  it('may wait only when somebody wrote them, and nothing of them was closed', () => {
    expect(mayWait(order())).toBe(true);
    expect(mayWait(order({ source: undefined }))).toBe(true);
    for (const over of [
      { orderType: 'market' }, { orderType: undefined }, { status: 'closed', exitPrice: 110 }, { limitTriggered: true },
      // A position of an exchange, whose first order was a limit order.
      { source: 'bybit' }, { source: 'mt_import' }, { source: 'csv_import' },
      { status: 'partial', exits: [{ price: 105, percent: 50 }] }, { exits: [{ price: 105, percent: 50 }] },
    ]) expect(mayWait(order(over)), JSON.stringify(over)).toBe(false);
    expect(mayWait(null)).toBe(false);
  });

  it('waits only when it is known to', () => {
    expect(isWaiting(order({ limitTriggered: false }))).toBe(true);
    expect(isWaiting(order())).toBe(false);
    expect(isWaiting(order({ limitTriggered: true }))).toBe(false);
    // Left on a trade that was closed since.
    expect(isWaiting(order({ limitTriggered: false, status: 'closed', exitPrice: 110 }))).toBe(false);
    expect(isWaiting(undefined)).toBe(false);
  });

  it('is filled by a price on the other side of its entry', () => {
    const short = order({ direction: 'short' });
    expect([99, 100, 101].map((p) => isFilledAt(order(), p))).toEqual([true, true, false]);
    expect([99, 100, 101].map((p) => isFilledAt(short, p))).toEqual([false, true, true]);
    expect([0, null, undefined, NaN].map((p) => isFilledAt(order(), p))).toEqual([false, false, false, false]);
    // The market opened far past the entry.
    expect(fillsOrder(order(), { l: 90, h: 95 })).toBe(true);
    expect(fillsOrder(short, { l: 105, h: 110 })).toBe(true);
    expect(fillsOrder(order(), { l: 100.04, h: 110 })).toBe(false);
    expect(fillsOrder(order(), { l: 100.04, h: 110 }, 0.0005)).toBe(true);
    expect(fillsOrder(short, { l: 90, h: 99.96 }, 0.0005)).toBe(true);
  });
});
