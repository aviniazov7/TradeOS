// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lib = vi.hoisted(() => ({ chart: null, disposed: 0 }));
vi.mock('klinecharts', () => ({
  registerOverlay: () => {}, registerIndicator: () => {}, registerLocale: () => {}, registerFigure: () => {}, getFigureClass: () => {}, utils: {},
  init: () => lib.chart, dispose: () => { lib.disposed += 1; },
}));

import { createReplayChart, indicatorOnPane } from './replayChart';

const FIVE = 300000;
const candle = (i) => ({ t: i * FIVE, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 2 });
const LOOK = { up: null, down: null, background: null, grid: true, candles: 'candle_solid' };

/** The parts of KLineChart that the pane uses, kept in plain lists. */
function fakeChart() {
  const overlays = [];
  const chart = {
    data: [], overlays, calls: [],
    setDataLoader(loader) { this.loader = loader; this.resetData(); },
    resetData() {
      this.loader.getBars({ type: 'init', callback: (bars, more) => { this.data = [...bars]; this.more = more; } });
      this.loader.subscribeBar({ callback: (bar) => { if (this.data.at(-1)?.timestamp === bar.timestamp) this.data.pop(); this.data.push(bar); this.calls.push(['push', bar.timestamp]); } });
    },
    getDataList() { return this.data; },
    getOverlays: ({ id, groupId } = {}) => overlays.filter((o) => (id ? o.id === id : o.groupId === groupId)),
    createOverlay(o) { overlays.push(o); this.calls.push(['create', o.id]); },
    overrideOverlay(o) { Object.assign(overlays.find((x) => x.id === o.id), o); this.calls.push(['override', o.id]); },
    removeOverlay({ id }) { overlays.splice(overlays.findIndex((o) => o.id === id), 1); this.calls.push(['remove', id]); },
    getIndicators: () => [], getVisibleRange: () => ({ from: 0, to: 0 }), getSymbol: () => ({ pricePrecision: 2 }),
    createIndicator: vi.fn(), overrideIndicator: vi.fn(), removeIndicator: vi.fn(),
  };
  for (const name of ['setSymbol', 'setPeriod', 'setOffsetRightDistance', 'setBarSpace', 'overrideYAxis', 'setStyles', 'subscribeAction', 'setPaneOptions', 'executeAction', 'scrollToRealTime']) chart[name] = vi.fn();
  return chart;
}

function open(on = {}) {
  const all = Array.from({ length: 30 }, (_, i) => candle(i));
  let shown = 20;
  const replay = {
    market: { kind: 'crypto', symbol: 'BTCUSDT' },
    state: () => ({ decimals: 2, clock: shown * FIVE }),
    candles: (_tf, from = 0) => all.slice(10, shown).filter((c) => c.t >= from),
    loadOlder: vi.fn(async (_tf, before) => ({ candles: all.slice(0, 10).filter((c) => c.t < before), more: false })),
  };
  const dom = document.createElement('div');
  Object.defineProperty(dom, 'clientWidth', { value: 900 });
  const pane = createReplayChart(dom, { replay, timeframe: '5m', look: LOOK, on });
  return { pane, replay, forward: (n = 1) => { shown += n; } };
}

describe('one chart of the simulator', () => {
  beforeEach(() => { lib.chart = fakeChart(); lib.disposed = 0; });
  afterEach(() => vi.useRealTimers());

  it('shows candles up to the clock, and adds only the new ones when it moves', () => {
    const { pane, forward } = open();
    expect(lib.chart.data).toHaveLength(10);
    lib.chart.calls = [];
    forward(2);
    pane.tick();
    expect(lib.chart.data.map((b) => b.timestamp / FIVE)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    // The last known candle comes again, because it may still have been open.
    expect(lib.chart.calls.map(([, t]) => t / FIVE)).toEqual([19, 20, 21]);
  });

  it('writes no number of the price axis under the tag of a price', () => {
    const { pane, forward } = open(); // the last price is 119.5
    const { createTicks } = lib.chart.overrideYAxis.mock.calls.map(([options]) => options).find((options) => options.createTicks);
    // 100 to 130 over 300 px: ten pixels each.
    const range = { realFrom: 100, realTo: 130, realRange: 30 };
    const shown = () => createTicks({ range, bounding: { height: 300 }, defaultTicks: [102, 105, 108, 111, 114, 117, 119, 122].map((value) => ({ value, coord: (130 - value) * 10 })) }).map((t) => t.value);
    expect(shown()).toEqual([102, 105, 108, 111, 114, 117, 122]);
    pane.setTrade({ lines: [{ id: 'stop', price: 105.2, tone: 'stop', text: 'SL' }], box: null });
    expect(shown()).toEqual([102, 108, 111, 114, 117, 122]);
    // A new candle can move the tag and leave the range as it was, so the numbers are asked for again.
    lib.chart.overrideYAxis.mockClear();
    forward(1);
    pane.tick();
    expect(lib.chart.overrideYAxis).toHaveBeenCalledWith({ paneId: 'candle_pane' });
    expect(shown()).toEqual([102, 108, 111, 114, 117, 119, 122]);
  });

  it('loads older candles when the user scrolls back, and never later ones', async () => {
    const { replay } = open();
    const got = vi.fn();
    lib.chart.loader.getBars({ type: 'forward', timestamp: 10 * FIVE, callback: got });
    await vi.waitFor(() => expect(got).toHaveBeenCalled());
    expect(got.mock.calls[0][0].map((b) => b.timestamp / FIVE)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const later = vi.fn();
    lib.chart.loader.getBars({ type: 'backward', timestamp: 19 * FIVE, callback: later });
    expect(later).toHaveBeenCalledWith([], false);
    expect(replay.loadOlder).toHaveBeenCalledTimes(1);
  });

  it('drops older candles that arrive after the chart started over', async () => {
    const { pane, replay } = open();
    let answer;
    replay.loadOlder.mockReturnValue(new Promise((done) => { answer = done; }));
    const got = vi.fn();
    lib.chart.loader.getBars({ type: 'forward', timestamp: 10 * FIVE, callback: got });
    pane.reload();
    answer({ candles: [candle(1)], more: true });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(got).not.toHaveBeenCalled();
  });

  it('moves a line of the trade without replacing it under the pointer', () => {
    const moved = [];
    const { pane } = open({ line: (...args) => moved.push(args) });
    const view = (price) => ({ box: { at: 0, entry: 100, stop: price, target: 130 }, lines: [{ id: 'stop', tone: 'stop', price, text: 'סטופ', draggable: true }] });
    pane.setTrade(view(95));
    const line = lib.chart.overlays.find((o) => o.id === 'trade:stop');
    lib.chart.calls = [];
    line.onPressedMoving({ overlay: { points: [{ value: 96 }] } });
    pane.setTrade(view(96));
    line.onPressedMoveEnd({ overlay: { points: [{ value: 97 }] } });
    expect(moved).toEqual([['stop', 96, false], ['stop', 97, true]]);
    expect(lib.chart.calls).toEqual([['override', 'trade:box'], ['override', 'trade:stop']]);
    pane.setTrade({ box: null, lines: [] });
    expect(lib.chart.overlays).toHaveLength(0);
  });

  it('leaves its own high and low marks out while the levels of the day say the same', () => {
    const { pane } = open();
    const marks = () => lib.chart.setStyles.mock.lastCall[0].candle.priceMark;
    const level = { id: 'previous:high', tone: 'previous', price: 120, from: 0, text: 'גבוה אתמול' };
    pane.setLevels([level]);
    expect([marks().high.show, marks().low.show]).toEqual([false, false]);
    lib.chart.setStyles.mockClear();
    pane.setLevels([{ ...level, price: 121 }]);
    expect(lib.chart.setStyles).not.toHaveBeenCalled();
    pane.setLevels([]);
    expect([marks().high.show, marks().low.show]).toEqual([true, true]);
  });

  describe('with economic news', () => {
    const event = (kind, i) => ({ id: `${kind}@${i}`, kind, at: i * FIVE, values: [], previous: [] });
    const NEWS = [event('claims', 12), event('cpi', 25)];
    const drawn = () => lib.chart.overlays.find((o) => o.id === 'news');
    const view = () => drawn().extendData.view();
    const gap = () => lib.chart.overrideYAxis.mock.calls.map(([options]) => options.gap).filter(Boolean).at(-1);

    it('leaves them room at the bottom, and takes it back when there are none', () => {
      const { pane } = open();
      pane.setIndicators([]);
      expect(gap()).toEqual({ top: 46, bottom: 22 });
      pane.setNews(NEWS);
      expect(view().events.map((e) => e.kind)).toEqual(['claims', 'cpi']);
      expect(gap()).toEqual({ top: 46, bottom: 38 });
      pane.setNews([]);
      expect(drawn()).toBeUndefined();
      expect(gap()).toEqual({ top: 46, bottom: 22 });
    });

    it('shows only the ones that matter on its timeframe', () => {
      const { pane } = open();
      pane.setNews(NEWS);
      pane.setTimeframe('1D');
      expect(view()).toMatchObject({ tf: '1D' });
      expect(view().events.map((e) => e.kind)).toEqual(['cpi']);
      pane.setTimeframe('1W');
      expect(drawn()).toBeUndefined();
    });

    it('knows what is still ahead every time it is drawn, without being told again', () => {
      const { pane, forward } = open(); // the last candle is number 19
      pane.setNews(NEWS);
      expect([view().clock, view().ahead[0]].map((t) => t / FIVE)).toEqual([20, 20]);
      lib.chart.calls = [];
      forward(2);
      pane.tick();
      expect([view().clock, view().ahead[0]].map((t) => t / FIVE)).toEqual([22, 22]);
      expect(lib.chart.calls.some(([, id]) => id === 'news')).toBe(false);
    });

    it('tells which mark the pointer is on, once, with its place in the window', () => {
      const news = vi.fn();
      const { pane } = open({ news });
      pane.setNews(NEWS);
      lib.chart.setStyles.mockClear();
      const mark = { key: 'cpi@25', events: [NEWS[1]], x: 300, top: 280, height: 16, width: 40 };
      drawn().onMouseMove({ figure: { mark } });
      drawn().onMouseMove({ figure: { mark } });
      expect(news.mock.calls).toEqual([[{ key: 'cpi@25', events: [NEWS[1]], x: 300, top: 280, bottom: 296 }, false]]);
      // The crosshair does not run over the name of the mark.
      expect(lib.chart.setStyles.mock.calls).toEqual([[{ crosshair: { show: false } }]]);
      drawn().onMouseLeave();
      expect(news).toHaveBeenLastCalledWith(null, false);
      expect(lib.chart.setStyles).toHaveBeenLastCalledWith({ crosshair: { show: true } });
      drawn().onClick({ figure: { mark } });
      expect(news).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'cpi@25' }), true);
    });

    it('lets go of a mark when the pointer jumps out of the chart', () => {
      const news = vi.fn();
      const { pane } = open({ news });
      pane.setNews(NEWS);
      pane.leave();
      expect(news).not.toHaveBeenCalled();
      drawn().onMouseMove({ figure: { mark: { key: 'cpi@25', events: [], x: 1, top: 1, height: 16 } } });
      pane.leave();
      expect(news).toHaveBeenLastCalledWith(null, false);
      expect(lib.chart.setStyles).toHaveBeenLastCalledWith({ crosshair: { show: true } });
    });

    it('marks the one that is open', () => {
      const { pane } = open();
      pane.setNews(NEWS, 'cpi@25');
      expect(view().open).toBe('cpi@25');
      pane.setNews(NEWS);
      expect(view().open).toBeNull();
    });
  });

  it('hands a finished drawing over to all the charts', async () => {
    const drawn = vi.fn();
    const { pane } = open({ drawn });
    pane.startDrawing({ id: 'd1', name: 'drawTrend', color: '#fff', magnet: true });
    const waiting = lib.chart.overlays.find((o) => o.id === 'd1');
    expect(waiting.mode).toBe('weak_magnet');
    waiting.onDrawEnd({ overlay: { id: 'd1', points: [{ timestamp: 1, value: 100.123456 }, { timestamp: 2, value: 101 }] } });
    await Promise.resolve();
    expect(drawn).toHaveBeenCalledWith({ id: 'd1', name: 'drawTrend', color: '#fff', points: [{ t: 1, v: 100.12 }, { t: 2, v: 101 }] });
    expect(lib.chart.overlays).toHaveLength(0);
  });

  it('cleans up after itself', () => {
    const { pane } = open();
    pane.dispose();
    expect(lib.disposed).toBe(1);
  });
});

describe('an average of a higher timeframe', () => {
  const item = { key: 'a', id: 'hema', tf: '4H', params: [50], color: '#fff' };

  it('is shown on lower charts, plain on its own, and not on higher ones', () => {
    expect(indicatorOnPane(item, '5m')).toMatchObject({ name: 'replay_hema', title: 'EMA 4H ' });
    expect(indicatorOnPane(item, '4H')).toMatchObject({ name: 'replay_ema' });
    expect(indicatorOnPane(item, '1D')).toBeNull();
    expect(indicatorOnPane({ ...item, id: 'unknown' }, '5m')).toBeNull();
  });
});
