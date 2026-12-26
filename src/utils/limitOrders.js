// A trade that was written as a limit order may still wait for its price. The
// journal finds out from the prices since it was written (useLimitOrders).

import { isClosedTrade } from './calculations';

/**
 * An open trade that may not be a position yet. What came from an exchange or
 * from a report is one, and so is a trade that was partly closed.
 */
export function mayWait(trade) {
  return trade?.orderType === 'limit' && trade.limitTriggered !== true && (trade.source || 'manual') === 'manual'
    && trade.status !== 'partial' && !isClosedTrade(trade) && !(parseFloat(trade.exitPrice) > 0) && !trade.exits?.length;
}

/** Its price did not come yet, as far as useLimitOrders knows. A trade that nobody looked at is a position. */
export const isWaiting = (trade) => trade?.limitTriggered === false && mayWait(trade);

/**
 * Whether a candle, or anything with a low and a high, fills the order. A price
 * that jumps over the entry fills it too.
 * @param near how far the entry may be from it, as a part of the price
 */
export function fillsOrder(trade, { l, h }, near = 0) {
  const entry = parseFloat(trade.entryPrice);
  return trade.direction === 'short' ? h >= entry * (1 - near) : l <= entry * (1 + near);
}

/** The same for one price. */
export const isFilledAt = (trade, price) => price > 0 && fillsOrder(trade, { l: price, h: price });
