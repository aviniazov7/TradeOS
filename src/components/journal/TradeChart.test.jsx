// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const made = vi.hoisted(() => ({ charts: [], open: null, follow: null, stopped: 0 }));
vi.mock('../backtest/replay/replayChart', () => ({
  createReplayChart: (dom, options) => {
    const chart = { dom, options, disposed: false, dispose() { this.disposed = true; } };
    for (const name of ['show', 'setTrade', 'setFills', 'setTimeframe', 'setBrief', 'tick']) chart[name] = vi.fn();
    made.charts.push(chart);
    return chart;
  },
}));
vi.mock('../../services/openTradeChart', () => ({
  openTradeChart: (...args) => made.open(...args),
  chartRange: ({ tf }) => ({ range: tf }),
}));
vi.mock('../../services/liveCandles', () => ({ followCandles: (options) => { made.follow = options; return () => { made.stopped += 1; }; } }));

import TradeChart from './TradeChart';
import { tradeMarket, tradeTimes } from '../../utils/tradeChart';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const trade = (over = {}) => ({
  id: 't1', pair: 'BTCUSDT', assetClass: 'crypto', direction: 'long', status: 'closed', entryPrice: 100, stopLoss: 95, originalStopLoss: 95, exitPrice: 110, quantity: 2,
  entryDate: new Date('2026-12-20T10:07:00Z'), exitDate: new Date('2026-12-20T15:30:00Z'), ...over,
});
const running = (over = {}) => trade({ status: 'open', exitPrice: 0, exitDate: null, ...over });

let feed;
function session(t, over = {}) {
  let tell = () => {};
  feed = {
    source: tradeMarket(t).sources[0], price: 104,
    open: vi.fn(async () => {}), refresh: vi.fn(async () => {}), push: vi.fn(),
    following: () => '15m', state: () => ({ price: feed.price }), candles: () => feed.last || [],
    onChange: (listener) => { tell = listener; return () => { tell = () => {}; }; },
    tells: () => tell({ type: 'tick' }),
  };
  return { feed, timeframes: ['5m', '15m', '1H'], tf: '15m', fit: 'ok', waits: false, ...over };
}

let view;
async function mount(t, onPrice = vi.fn()) {
  const el = document.body.appendChild(document.createElement('div'));
  const root = createRoot(el);
  const props = { trade: t, market: tradeMarket(t), times: tradeTimes(t), onPrice };
  await act(async () => { root.render(<TradeChart {...props} />); });
  view = { el, onPrice, unmount: async () => { await act(async () => { root.unmount(); }); el.remove(); } };
  return view;
}
const get = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label);
const click = (label) => act(async () => { button(label).click(); });

describe('the chart in the details of a trade', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    Object.assign(made, { charts: [], follow: null, stopped: 0 });
  });
  afterEach(async () => { await view?.unmount(); view = null; vi.useRealTimers(); });

  it('draws a closed trade, and shows all of it', async () => {
    made.open = vi.fn(async () => session(trade()));
    await mount(trade());
    const [chart] = made.charts;
    expect(chart.options).toMatchObject({ timeframe: '15m', over: true, brief: true });
    expect(chart.show).toHaveBeenCalledWith({ from: Date.parse('2026-12-20T10:07:00Z'), to: Date.parse('2026-12-20T15:30:00Z') });
    expect(chart.setTrade.mock.calls[0][0].lines.map((l) => l.words)).toEqual(['כניסה', 'סטופ', 'יציאה']);
    expect(chart.setFills.mock.calls[0][0]).toMatchObject({ long: true, entries: [{ price: 100 }], exits: [{ price: 110, tone: 'profit' }] });
    // Nothing to follow, and nothing to say.
    expect(made.follow).toBeNull();
    expect(view.onPrice).not.toHaveBeenCalled();
    expect(get('trade-chart').textContent).toBe('5m15m1H');
  });

  it('goes to another timeframe on the same chart', async () => {
    made.open = async () => session(trade());
    await mount(trade());
    expect(button('15m').getAttribute('aria-pressed')).toBe('true');
    await click('1H');
    expect(feed.open).toHaveBeenCalledWith('1H', { range: '1H' });
    expect(made.charts).toHaveLength(1);
    expect(made.charts[0].setTimeframe).toHaveBeenCalledWith('1H');
    expect(made.charts[0].show).toHaveBeenCalledTimes(2);
    expect(button('1H').getAttribute('aria-pressed')).toBe('true');
    // The one that does not come leaves the chart as it is, and says so.
    feed.open.mockRejectedValueOnce(new Error('down'));
    await click('5m');
    expect(button('1H').getAttribute('aria-pressed')).toBe('true');
    expect(get('trade-chart').textContent).toContain('טווח הזמן הזה לא נטען');
    await click('5m');
    expect(get('trade-chart').textContent).not.toContain('לא נטען');
  });

  it('follows the price of an open trade', async () => {
    made.open = async () => session(running());
    await mount(running());
    expect(made.charts[0].options.over).toBe(false);
    expect(made.charts[0].show).toHaveBeenCalledWith({ from: Date.parse('2026-12-20T10:07:00Z'), to: null });
    expect(view.onPrice.mock.calls).toEqual([[{ price: 104, waits: false }]]);
    expect(made.follow).toMatchObject({ tf: '15m', source: { symbol: 'BTCUSDT' } });
    expect(get('trade-chart').textContent).not.toContain('חי');

    await act(async () => { made.follow.onLive(true); });
    expect(get('trade-chart').textContent).toContain('חי');
    made.follow.onCandle({ t: 1, c: 106 });
    expect(feed.push).toHaveBeenCalledWith({ t: 1, c: 106 }, '15m');
    await act(async () => { feed.price = 106; feed.tells(); });
    expect(made.charts[0].tick).toHaveBeenCalledTimes(1);
    expect(view.onPrice).toHaveBeenLastCalledWith({ price: 106, waits: false });
    made.follow.onMissed();
    expect(feed.refresh).toHaveBeenCalled();
    // Candles of another length: followed anew.
    await click('1H');
    expect(made.stopped).toBe(1);
  });

  it('knows an order that was not filled yet, until it is', async () => {
    const waiting = running({ orderType: 'limit', entryPrice: 90, stopLoss: 85, originalStopLoss: 85 });
    made.open = async () => session(waiting, { waits: true });
    await mount(waiting);
    expect(view.onPrice).toHaveBeenLastCalledWith({ price: 104, waits: true });
    expect(made.charts[0].setTrade.mock.calls.at(-1)[0].lines[0].words).toBe('כניסה בלימיט');
    feed.last = [{ t: NOW, o: 91, h: 92, l: 89, c: 91 }];
    feed.price = 91;
    await act(async () => { feed.tells(); });
    expect(made.charts[0].setTrade.mock.calls.at(-1)[0].lines[0].words).toBe('כניסה');
    expect(view.onPrice).toHaveBeenLastCalledWith({ price: 91, waits: false });
  });

  it('covers the screen with the same chart, and comes back with Escape', async () => {
    made.open = async () => session(trade());
    await mount(trade());
    const box = get('trade-chart-box');
    expect(view.el.contains(box)).toBe(true);
    await click('הגדלה לכל המסך');
    // Moved, and not made again. Out of the window, whose glass would hold it inside.
    expect(get('trade-chart-box')).toBe(box);
    expect(get('trade-chart-full').contains(box)).toBe(true);
    expect(view.el.contains(box)).toBe(false);
    // The window under it does not take this Escape. See Modal.
    expect(document.querySelector('[data-popover]')).toBe(get('trade-chart-full'));
    // Over the header, the bottom bar and the bar that asks to allow notifications (z-[90]).
    expect(Number(get('trade-chart-full').className.match(/z-\[(\d+)\]/)[1])).toBeGreaterThan(90);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(get('trade-chart-full')).toBeNull();
    expect(view.el.contains(box)).toBe(true);
    expect(made.charts).toHaveLength(1);
    expect(made.charts[0].disposed).toBe(false);
  });

  it('offers to try again when the prices did not come', async () => {
    made.open = vi.fn().mockRejectedValueOnce(Object.assign(new Error('המחירים לא נטענו'), { again: true })).mockResolvedValueOnce(session(trade()));
    await mount(trade());
    expect(get('trade-chart').textContent).toContain('המחירים לא נטענו');
    await click('נסה שוב');
    expect(made.open).toHaveBeenCalledTimes(2);
    expect(made.charts).toHaveLength(1);
  });

  it('is one line when there is nothing to show', async () => {
    made.open = async () => { throw Object.assign(new Error('אין מחירים לתאריך של העסקה'), { again: false }); };
    await mount(trade());
    expect(get('trade-chart')).toBeNull();
    expect(get('trade-chart-none').textContent).toBe('אין מחירים לתאריך של העסקה');
  });

  it('says when the time of the entry cannot be right', async () => {
    made.open = async () => session(trade(), { fit: 'off' });
    await mount(trade());
    expect(get('trade-chart').textContent).toContain('מחיר הכניסה לא מתאים לשעה שנרשמה');
  });

  it('gives a finger that goes up or down, and the wheel, to the window', async () => {
    made.open = async () => session(trade());
    await mount(trade());
    const box = get('trade-chart-box');
    const heard = [];
    for (const type of ['touchstart', 'touchmove', 'wheel']) box.parentElement.addEventListener(type, () => heard.push(type));
    const touch = (type, x, y) => box.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: [{ clientX: x, clientY: y }] }));
    const roll = (over) => box.dispatchEvent(Object.assign(new Event('wheel', { bubbles: true }), { deltaX: 0, deltaY: 0, ctrlKey: false, metaKey: false, ...over }));
    touch('touchstart', 100, 100);
    touch('touchmove', 101, 80);
    touch('touchmove', 140, 60);
    expect(heard).toEqual([]);
    touch('touchstart', 100, 100);
    touch('touchmove', 120, 103);
    expect(heard).toEqual(['touchmove']);
    roll({ deltaY: 100 });
    expect(heard).toEqual(['touchmove']);
    roll({ deltaY: 100, ctrlKey: true });
    roll({ deltaX: 100 });
    expect(heard).toEqual(['touchmove', 'wheel', 'wheel']);
    // Over the whole screen there is no window to scroll.
    await click('הגדלה לכל המסך');
    touch('touchstart', 100, 100);
    touch('touchmove', 101, 80);
    roll({ deltaY: 100 });
    expect(heard).toEqual(['touchmove', 'wheel', 'wheel', 'touchmove', 'wheel']);
  });

  it('lets go of everything when the window closes', async () => {
    made.open = async () => session(running());
    await mount(running());
    await view.unmount();
    view = null;
    expect(made.charts[0].disposed).toBe(true);
    expect(made.stopped).toBe(1);
  });
});
