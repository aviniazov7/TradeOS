// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { refreshData } from '../utils/pageRefresh';
import { useLimitOrders } from './useLimitOrders';

const market = vi.hoisted(() => ({ wasFilled: null }));
vi.mock('../services/limitFills', () => ({ wasFilled: (...args) => market.wasFilled(...args) }));

const order = (id, over) => ({ id, orderType: 'limit', status: 'open', direction: 'long', entryPrice: 100, entryDate: '2026-12-16T09:00:00.000Z', source: 'manual', ...over });
const none = () => null;

let view = null;
let last = null;
let renders = 0;
function Probe({ trades, priceOf, onList }) {
  onList(useLimitOrders(trades, priceOf));
  return null;
}
const seen = (list) => { last = list; renders += 1; };
const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); await new Promise((r) => { setTimeout(r, 0); }); });
async function mount(trades, priceOf = none) {
  const root = createRoot(document.createElement('div'));
  view = {
    show: (nextTrades, nextPrice = priceOf) => act(async () => { root.render(<Probe trades={nextTrades} priceOf={nextPrice} onList={seen} />); }),
    leave: () => act(async () => { root.unmount(); }),
  };
  await view.show(trades);
}
const state = () => Object.fromEntries(last.map((t) => [t.id, t.limitTriggered]));

describe('limit orders on the journal page', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    localStorage.clear();
    renders = 0;
    market.wasFilled = vi.fn(async () => null);
  });
  afterEach(async () => {
    await view?.leave();
    view = null;
    vi.useRealTimers();
  });

  it('finds out which orders were filled, and leaves the trades themselves alone', async () => {
    const trades = [order('a'), order('b', { entryPrice: 90 }), order('m', { orderType: 'market' }), order('x', { source: 'bybit' }), order('c', { status: 'closed', exitPrice: 120 })];
    market.wasFilled = vi.fn(async (t) => t.id === 'a');
    await mount(trades);
    await settle();
    expect(state()).toEqual({ a: true, b: false, m: undefined, x: undefined, c: undefined });
    expect(market.wasFilled.mock.calls.map(([t]) => t.id)).toEqual(['a', 'b']);
    expect(trades.some((t) => 'limitTriggered' in t)).toBe(false);
    // The others are the very same objects, so nothing about them is drawn again.
    expect(last[2]).toBe(trades[2]);
  });

  it('without such orders gives back the same list, and asks nobody', async () => {
    const trades = [order('m', { orderType: 'market' })];
    await mount(trades);
    await settle();
    expect(last).toBe(trades);
    expect(market.wasFilled).not.toHaveBeenCalled();
    expect(renders).toBe(1);
  });

  it('says that an order waits only when something says so', async () => {
    // No price and no answer: a trade in a journal is a position.
    await mount([order('a')]);
    await settle();
    expect(state()).toEqual({ a: true });
    await view.leave();
    // The price is above a buy order, and nobody can tell what was before.
    await mount([order('b')], () => 105);
    await settle();
    expect(state()).toEqual({ b: false });
  });

  it('is filled by the price that comes while the page is open, and stays so', async () => {
    market.wasFilled = vi.fn(async () => false);
    const trades = [order('a')];
    await mount(trades, () => 105);
    await settle();
    expect(state()).toEqual({ a: false });
    await view.show(trades, () => 99.8);
    expect(state()).toEqual({ a: true });
    await view.show(trades, () => 108);
    await settle();
    expect(state()).toEqual({ a: true });
  });

  it('keeps the list the same between two prices that change nothing', async () => {
    market.wasFilled = vi.fn(async () => false);
    const trades = [order('a')];
    await mount(trades, () => 105);
    await settle();
    const before = last;
    await view.show(trades, () => 106);
    await view.show(trades, () => 104);
    expect(last).toBe(before);
  });

  it('remembers for the next visit, and asks again only about orders that wait', async () => {
    const trades = [order('a'), order('b', { entryPrice: 90 })];
    market.wasFilled = vi.fn(async (t) => t.id === 'a');
    await mount(trades);
    await settle();
    await view.leave();
    market.wasFilled = vi.fn(() => new Promise(() => {}));
    await mount(trades);
    // Before any answer.
    expect(state()).toEqual({ a: true, b: false });
    await settle();
    expect(market.wasFilled.mock.calls.map(([t]) => t.id)).toEqual(['b']);
  });

  it('an order that was changed is asked about anew', async () => {
    market.wasFilled = vi.fn(async (t) => t.entryPrice === 100);
    await mount([order('a')]);
    await settle();
    expect(state()).toEqual({ a: true });
    await view.show([order('a', { entryPrice: 80 })]);
    await settle();
    expect(state()).toEqual({ a: false });
    expect(market.wasFilled).toHaveBeenCalledTimes(2);
  });

  it('asks once about an order, however often the trades arrive', async () => {
    market.wasFilled = vi.fn(async () => false);
    await mount([order('a')]);
    await settle();
    await view.show([order('a')]);
    await view.show([order('a')]);
    await settle();
    expect(market.wasFilled).toHaveBeenCalledTimes(1);
  });

  it('asks again every five minutes, and when the page is refreshed', async () => {
    vi.useFakeTimers();
    market.wasFilled = vi.fn(async () => false);
    await mount([order('a')]);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(market.wasFilled).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000); });
    expect(market.wasFilled).toHaveBeenCalledTimes(2);
    market.wasFilled.mockResolvedValue(true);
    await act(async () => { refreshData(); await vi.advanceTimersByTimeAsync(10); });
    expect(market.wasFilled).toHaveBeenCalledTimes(3);
    expect(state()).toEqual({ a: true });
    // Filled: there is nothing more to ask.
    await act(async () => { await vi.advanceTimersByTimeAsync(20 * 60 * 1000); });
    expect(market.wasFilled).toHaveBeenCalledTimes(3);
  });

  it('a check that breaks leaves the page as it was', async () => {
    market.wasFilled = vi.fn(async () => { throw new Error('down'); });
    localStorage.setItem('tj_limit_orders', '{broken');
    await mount([order('a')], () => 105);
    await settle();
    expect(state()).toEqual({ a: false });
  });
});
