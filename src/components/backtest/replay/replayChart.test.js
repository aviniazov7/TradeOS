// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lib = vi.hoisted(() => ({ chart: null, disposed: 0 }));
vi.mock('klinecharts', () => ({
  registerOverlay: () => {}, registerIndicator: () => {}, registerFigure: () => {}, getFigureClass: () => {}, utils: { calcTextWidth: (text) => text.length * 6 },
  init: () => lib.chart, dispose: () => { lib.disposed += 1; },
}));

import { createReplayChart, indicatorOnPane } from './replayChart';

const FIVE = 300000;
const candle = (i) => ({ t: i * FIVE, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 2 });
const LOOK = { up: '#00aa00', down: '#aa0000', background: null, grid: true, candles: 'candle_solid', mark: true };

/** The parts of KLineChart that the pane uses, kept in plain lists. A candle is 8px wide, and a price is where it is in pixels. */
function fakeChart() {
  const overlays = [];
  const panes = {};
  const chart = {
    data: [], overlays, calls: [], cross: {}, size: { width: 900, height: 600 }, range: null,
    // `pulled`: the price scale was moved by hand. `scale` is what it shows.
    pulled: false, scale: { realFrom: 100, realTo: 140 }, getYAxes() { return [{ getAutoCalcTickFlag: () => !this.pulled, getRange: () => this.scale }]; },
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
    results: {}, getIndicators({ id } = {}) { return this.results[id] ? [{ result: this.results[id] }] : []; },
    getVisibleRange() { return this.range || { from: 0, to: this.data.length, realFrom: 0, realTo: this.data.length }; },
    getSymbol: () => ({ pricePrecision: 2 }), getBarSpace: () => ({ bar: 8 }), getSize() { return this.size; },
    getDom(id) { panes[id] ??= document.body.appendChild(document.createElement('div')); return panes[id]; }, panes,
    getChartStore() { return { getCrosshair: () => this.cross }; },
    convertToPixel: ({ dataIndex }) => ({ x: dataIndex * 8 + 4 }),
    convertFromPixel: ({ x, y }) => (x === undefined ? { value: y } : { dataIndex: Math.floor(x / 8) }),
    createIndicator: vi.fn(), overrideIndicator: vi.fn(), removeIndicator: vi.fn(),
  };
  for (const name of ['setSymbol', 'setPeriod', 'setOffsetRightDistance', 'setBarSpace', 'overrideYAxis', 'overrideXAxis', 'setStyles', 'setPaneOptions', 'executeAction', 'scrollToRealTime', 'scrollToDataIndex']) chart[name] = vi.fn();
  // Whatever it is told, the price axis of the library follows the candles again after it.
  chart.overrideYAxis = vi.fn(() => { chart.pulled = false; });
  return chart;
}

function open(on = {}, { timeframe = '5m', width = 900 } = {}) {
  const all = Array.from({ length: 30 }, (_, i) => candle(i));
  let shown = 20;
  const replay = {
    market: { kind: 'crypto', symbol: 'BTCUSDT' },
    source: { label: 'Bybit' },
    state: () => ({ decimals: 2, clock: shown * FIVE, price: all[shown - 1].c }),
    candles: (_tf, from = 0) => all.slice(10, shown).filter((c) => c.t >= from),
    loadOlder: vi.fn(async (_tf, before) => ({ candles: all.slice(0, 10).filter((c) => c.t < before), more: false })),
  };
  const dom = document.createElement('div');
  Object.defineProperty(dom, 'clientWidth', { value: width });
  const pane = createReplayChart(dom, { replay, timeframe, look: LOOK, on });
  return { pane, replay, dom, forward: (n = 1) => { shown += n; } };
}
const overlay = (id) => lib.chart.overlays.find((o) => o.id === id);
const inGroup = (groupId) => lib.chart.overlays.filter((o) => o.groupId === groupId);
/** The library painted the chart again. */
const paint = () => overlay('axes:paint').extendData.painted();
/** The words over a pane, line by line. */
const words = (id = 'candle_pane') => [...lib.chart.panes[id].querySelectorAll('div')].filter((el) => el.querySelector(':scope > span')).map((el) => [...el.children].map((s) => (s.dataset.label || '') + s.textContent).join(' '));
const press = (label, id = 'candle_pane') => lib.chart.panes[id].querySelector(`button[aria-label="${label}"]`);

describe('one chart of the simulator', () => {
  beforeEach(() => { lib.chart = fakeChart(); lib.disposed = 0; });
  afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers(); });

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

  describe('its price axis', () => {
    const axis = () => lib.chart.overrideYAxis.mock.calls.map(([options]) => options).find((options) => options.createTicks);
    // 100 to 130 over 300 px: ten pixels each.
    const ticks = (prices, range = { realFrom: 100, realTo: 130, realRange: 30 }) => axis().createTicks({
      range, bounding: { height: 300 }, defaultTicks: prices.map((value) => ({ value, coord: ((range.realTo - value) / range.realRange) * 300, text: String(value) })),
    });

    it('has no number under the tag of a price', () => {
      const { pane, forward } = open(); // the last price is 119.5
      const shown = () => ticks([102, 105, 108, 111, 114, 117, 119, 122]).map((t) => t.value);
      expect(shown()).toEqual([102, 105, 108, 111, 114, 117, 122]);
      pane.setTrade({ lines: [{ id: 'stop', price: 105.2, tone: 'stop', words: 'סטופ', number: '-1R' }], box: null });
      expect(shown()).toEqual([102, 108, 111, 114, 117, 122]);
      // A new candle can move the tag and leave the range as it was, so the numbers are asked for again.
      lib.chart.overrideXAxis.mockClear();
      forward(1);
      pane.tick();
      expect(lib.chart.overrideXAxis).toHaveBeenCalledWith({});
    });

    it('stays where it was pulled to by hand, until a double click on it', () => {
      const { pane, forward } = open();
      pane.setIndicators([]);
      paint();
      lib.chart.pulled = true;
      lib.chart.overrideYAxis.mockClear();
      forward(1);
      pane.tick();
      pane.setTrade({ lines: [{ id: 'stop', price: 105.2, tone: 'stop', words: 'סטופ', number: '-1R' }], box: null });
      pane.setNews([{ id: 'cpi@25', kind: 'cpi', at: 25 * FIVE, values: [], previous: [] }]);
      lib.chart.cross = { x: 20, y: 114, paneId: 'candle_pane' }; // other numbers in the corner
      paint();
      lib.chart.size = { width: 600, height: 400 }; // a panel opened beside the chart
      paint();
      pane.reload(); // a step back
      expect(lib.chart.pulled).toBe(true);
      expect(lib.chart.overrideYAxis).not.toHaveBeenCalled();
      // The double click. The room for the news waited for it.
      lib.chart.pulled = false;
      paint();
      expect(lib.chart.overrideYAxis.mock.calls).toEqual([[{ paneId: 'candle_pane', gap: { top: 30, bottom: 38 } }]]);
    });

    it('follows the candles again when the clock jumps to a price that is not on it', () => {
      const { pane } = open(); // the last price is 119.5
      lib.chart.pulled = true;
      lib.chart.scale = { realFrom: 80, realTo: 110 };
      pane.reload();
      expect(lib.chart.pulled).toBe(false);
    });

    it('leaves the round numbers for the ones that are written in bold', () => {
      open();
      const range = { realFrom: 480, realTo: 510, realRange: 30 };
      const written = ticks([485, 490, 495, 500, 505], range);
      expect(written.map((t) => t.text)).toEqual(['485', '490', '495', '', '505']);
      expect(overlay('axes:bold').extendData.marks().prices).toMatchObject([{ value: 500, coord: 100, text: '500' }]);
    });
  });

  describe('its time axis', () => {
    const two = (n) => String(n).padStart(2, '0');
    const ticks = (width) => lib.chart.overrideXAxis.mock.calls[0][0].createTicks({ bounding: { width } });
    // The candles, and the 120 that are still ahead.
    const all = 130;

    it('writes a label only where all of it is in sight', () => {
      open();
      lib.chart.range = { from: 0, to: 10, realFrom: 0, realTo: all };
      const shown = ticks(all * 8);
      expect(shown.length).toBeGreaterThan(5);
      for (const { coord, text, value } of shown) {
        expect(value).toBe((10 + (coord - 4) / 8) * FIVE);
        expect(text).toBe(`${two(new Date(value).getHours())}:${two(new Date(value).getMinutes())}`);
      }
      // Half a label at the edge would be another hour.
      const last = shown.at(-1).coord;
      expect(ticks(last + 20).map((t) => t.coord)).toContain(last);
      expect(ticks(last + 10).map((t) => t.coord)).not.toContain(last);
    });

    it('leaves the new days for the ones that are written in bold', () => {
      const { pane } = open();
      pane.setTimeframe('1H');
      lib.chart.range = { from: 0, to: 10, realFrom: 0, realTo: all };
      const days = ticks(all * 8).filter((t) => t.text === '').map((t) => t.coord);
      expect(days.length).toBeGreaterThanOrEqual(4); // five days of hours
      const { times } = overlay('axes:bold').extendData.marks();
      expect(times.map((t) => t.coord)).toEqual(days);
      for (const { text, value } of times) expect(text).toBe(`${two(new Date(value).getDate())}/${two(new Date(value).getMonth() + 1)}`);
    });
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
    const view = (price) => ({ box: { at: 0, entry: 100, stop: price, target: 130 }, lines: [{ id: 'stop', tone: 'stop', price, words: 'סטופ', number: '-1R', draggable: true }] });
    pane.setTrade(view(95));
    const line = overlay('trade:stop');
    lib.chart.calls = [];
    line.onPressedMoving({ overlay: { points: [{ value: 96 }] } });
    pane.setTrade(view(96));
    line.onPressedMoveEnd({ overlay: { points: [{ value: 97 }] } });
    expect(moved).toEqual([['stop', 96, false], ['stop', 97, true]]);
    expect(lib.chart.calls).toEqual([['override', 'trade:box'], ['override', 'trade:stop'], ['override', 'trade:labels']]);
    pane.setTrade({ box: null, lines: [] });
    expect(inGroup('trade')).toHaveLength(0);
  });

  it('keeps the labels of a trade over all of its lines, also over the one the pointer is on', () => {
    const { pane } = open();
    const line = (id, price, more) => ({ id, tone: id, price, words: 'סטופ', number: '-1R', draggable: true, ...more });
    pane.setTrade({ box: null, lines: [line('entry', 100, { words: 'כניסה עכשיו', number: '' }), line('stop', 98)] });
    const lines = inGroup('trade').filter((o) => o.name === 'replayLine');
    expect(lines.map((o) => o.extendData.parts)).toEqual([['כניסה עכשיו'], ['-1R', 'סטופ']]);
    expect(lines.every((o) => o.fixedZLevel && o.zLevel < overlay('trade:labels').zLevel)).toBe(true);
    expect(lines.every((o) => o.zLevel > overlay('axes:last').zLevel)).toBe(true);
  });

  describe('with economic news', () => {
    const event = (kind, i) => ({ id: `${kind}@${i}`, kind, at: i * FIVE, values: [], previous: [] });
    const NEWS = [event('claims', 12), event('cpi', 25)];
    const view = () => overlay('news').extendData.view();
    const gap = () => lib.chart.overrideYAxis.mock.calls.map(([options]) => options.gap).filter(Boolean).at(-1);

    it('leaves them room at the bottom, and takes it back when there are none', () => {
      const { pane } = open();
      pane.setIndicators([]);
      expect(gap()).toEqual({ top: 30, bottom: 22 });
      pane.setNews(NEWS);
      expect(view().events.map((e) => e.kind)).toEqual(['claims', 'cpi']);
      expect(gap()).toEqual({ top: 30, bottom: 38 });
      pane.setNews([]);
      expect(overlay('news')).toBeUndefined();
      expect(gap()).toEqual({ top: 30, bottom: 22 });
    });

    it('shows only the ones that matter on its timeframe', () => {
      const { pane } = open();
      pane.setNews(NEWS);
      pane.setTimeframe('1D');
      expect(view()).toMatchObject({ tf: '1D' });
      expect(view().events.map((e) => e.kind)).toEqual(['cpi']);
      pane.setTimeframe('1W');
      expect(overlay('news')).toBeUndefined();
    });

    it('knows what is still ahead every time it is drawn, without being told again', () => {
      const { pane, forward } = open(); // the last candle is number 19
      pane.setNews(NEWS);
      const next = () => { const { clock, opens } = view(); return [clock, opens.at(lib.chart.data.length)].map((t) => t / FIVE); };
      expect(next()).toEqual([20, 20]);
      expect(view().opens.count).toBe(130);
      lib.chart.calls = [];
      forward(2);
      pane.tick();
      expect(next()).toEqual([22, 22]);
      expect(lib.chart.calls.some(([, id]) => id === 'news')).toBe(false);
    });

    it('tells which mark the pointer is on, once, with its place in the window', () => {
      const news = vi.fn();
      const { pane } = open({ news });
      pane.setNews(NEWS);
      lib.chart.setStyles.mockClear();
      const mark = { key: 'cpi@25', events: [NEWS[1]], x: 296, middle: 300, top: 280, height: 16, width: 40 };
      overlay('news').onMouseMove({ figure: { mark } });
      overlay('news').onMouseMove({ figure: { mark } });
      expect(news.mock.calls).toEqual([[{ key: 'cpi@25', events: [NEWS[1]], x: 300, top: 280, bottom: 296 }, false]]);
      // The crosshair does not run over the name of the mark.
      expect(lib.chart.setStyles.mock.calls).toEqual([[{ crosshair: { show: false } }]]);
      overlay('news').onMouseLeave();
      expect(news).toHaveBeenLastCalledWith(null, false);
      expect(lib.chart.setStyles).toHaveBeenLastCalledWith({ crosshair: { show: true } });
      overlay('news').onClick({ figure: { mark } });
      expect(news).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'cpi@25' }), true);
    });

    it('lets go of a mark when the pointer jumps out of the chart', () => {
      const news = vi.fn();
      const { pane } = open({ news });
      pane.setNews(NEWS);
      pane.leave();
      expect(news).not.toHaveBeenCalled();
      overlay('news').onMouseMove({ figure: { mark: { key: 'cpi@25', events: [], x: 1, middle: 1, top: 1, height: 16 } } });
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

  describe('the words over it', () => {
    const LAST = 'O119.00 H120.00 L118.00 C119.50';

    it('are the last candle, or the one the pointer is on here or on another chart', () => {
      const { pane } = open();
      paint();
      expect(words()).toEqual([`BTCUSDT · 5m · Bybit ${LAST} +1.00 (+0.84%)`]);
      lib.chart.cross = { x: 20, y: 114.2, paneId: 'candle_pane' }; // the third candle
      paint();
      expect(words()[0]).toContain('O112.00 H113.00 L111.00 C112.50');
      lib.chart.cross = {};
      pane.showHover({ at: 15 * FIVE + 60000, price: 101 });
      paint();
      expect(words()[0]).toContain('O115.00');
      // Before the first candle there is nothing to tell, so it is the last one.
      pane.showHover({ at: 0, price: 101 });
      paint();
      expect(words()[0]).toContain(LAST);
      pane.showHover(null);
      paint();
      expect(words()[0]).toContain(LAST);
    });

    it('go to lines of their own in a narrow window, and never leave a number alone', () => {
      open();
      lib.chart.size = { width: 420, height: 400 };
      paint();
      expect(words()).toEqual(['BTCUSDT · 5m +1.00 (+0.84%)', LAST]);
      lib.chart.size = { width: 200, height: 400 };
      paint();
      expect(words()).toEqual(['BTCUSDT · 5m +1.00 (+0.84%)', 'O119.00 H120.00', 'L118.00 C119.50']);
    });

    it('have a row for each indicator, with a way to change it and to remove it', () => {
      const asked = [];
      const { pane } = open({ indicator: (...args) => asked.push(args) });
      lib.chart.results = { a: Array.from({ length: 10 }, (_, i) => ({ value: 110 + i })), r: Array.from({ length: 10 }, () => ({ value: 55.61 })) };
      pane.setIndicators([{ key: 'a', id: 'ema', params: [50], color: '#f59e0b' }, { key: 'r', id: 'rsi', params: [14], color: '#a78bfa' }]);
      paint();
      expect(words()).toEqual([expect.stringContaining('BTCUSDT'), 'EMA 50 119.00']);
      // A strip has its own words.
      expect(words('strip:r')).toEqual(['RSI 14 55.6']);
      press('הגדרות EMA 50').click();
      press('הסרת RSI 14', 'strip:r').click();
      expect(asked).toEqual([['a', 'edit'], ['r', 'remove']]);
    });

    it('have the name once more behind the candles, unless the user turned that off', () => {
      const { pane } = open();
      const mark = () => lib.chart.panes.candle_pane.querySelector('[aria-hidden="true"].absolute').textContent;
      expect(mark()).toBe('BTCUSDT, 5m');
      pane.setTimeframe('4H');
      expect(mark()).toBe('BTCUSDT, 4H');
      pane.setLook({ ...LOOK, mark: false });
      expect(mark()).toBe('');
    });

    it('have a handle when the window can be moved, and a way back to the last candle when it is out of sight', () => {
      const { pane } = open();
      pane.setMovable(true);
      expect(lib.chart.panes.candle_pane.querySelectorAll('[data-grip]')).toHaveLength(1);
      pane.setMovable(false);
      expect(lib.chart.panes.candle_pane.querySelectorAll('[data-grip]')).toHaveLength(0);
      paint();
      expect(press('לנר האחרון').hidden).toBe(true);
      lib.chart.range = { from: 0, to: 6, realFrom: 0, realTo: 6 };
      paint();
      expect(press('לנר האחרון').hidden).toBe(false);
      press('לנר האחרון').click();
      expect(lib.chart.scrollToRealTime).toHaveBeenCalledTimes(1);
    });

    it('have the same way back when the chart was pulled up or down, out of sight', () => {
      open();
      lib.chart.pulled = true;
      for (const [scale, hidden] of [[{ realFrom: 100, realTo: 140 }, true], [{ realFrom: 60, realTo: 110 }, false], [{ realFrom: 150, realTo: 190 }, false]]) {
        lib.chart.scale = scale;
        paint();
        expect(press('לנר האחרון').hidden).toBe(hidden);
      }
      press('לנר האחרון').click();
      expect(lib.chart.pulled).toBe(false);
      expect(lib.chart.scrollToRealTime).toHaveBeenCalledTimes(1);
    });
  });

  it('puts the volume along the bottom of the candles, and lifts them over it', () => {
    const { pane } = open();
    const gap = () => lib.chart.overrideYAxis.mock.calls.map(([options]) => options.gap).filter(Boolean).at(-1);
    pane.setIndicators([{ key: 'v', id: 'vol', params: [] }]);
    expect(lib.chart.createIndicator).toHaveBeenCalledWith(expect.objectContaining({ id: 'v', name: 'replay_vol', paneId: 'candle_pane' }), true);
    expect(lib.chart.setPaneOptions).not.toHaveBeenCalled(); // no strip of its own
    expect(gap()).toEqual({ top: 30, bottom: 22 + 48 });
    // A source that reports none has nothing to show.
    pane.setIndicators([{ key: 'v', id: 'vol', params: [] }], false);
    expect(lib.chart.removeIndicator).toHaveBeenCalledWith({ id: 'v' });
    expect(gap()).toEqual({ top: 30, bottom: 22 });
  });

  describe('the crosshair', () => {
    it('tells the other charts which candle and which price it is on, once', () => {
      const hover = vi.fn();
      const { pane } = open({ hover });
      pane.setIndicators([{ key: 'r', id: 'rsi', params: [14], color: '#a78bfa' }]);
      paint();
      expect(hover).not.toHaveBeenCalled();
      lib.chart.cross = { x: 20, y: 114.237, paneId: 'candle_pane' };
      paint();
      paint();
      expect(hover.mock.calls).toEqual([[{ at: 12 * FIVE, price: 114.24 }]]);
      // On a strip there is no price to tell.
      lib.chart.cross = { x: 20, y: 50, paneId: 'strip:r' };
      paint();
      expect(hover).toHaveBeenLastCalledWith({ at: 12 * FIVE, price: null });
      // The library does not say that it is gone. The next paint finds out.
      lib.chart.cross = {};
      paint();
      expect(hover).toHaveBeenLastCalledWith(null);
      expect(hover).toHaveBeenCalledTimes(3);
    });

    it('goes on telling the right candle when the chart moves under it', () => {
      const hover = vi.fn();
      open({ hover });
      lib.chart.cross = { x: 20, y: 114, paneId: 'candle_pane' };
      paint();
      lib.chart.convertFromPixel = ({ x, y }) => (x === undefined ? { value: y } : { dataIndex: Math.floor(x / 8) + 3 });
      paint();
      expect(hover.mock.calls.map(([p]) => p.at / FIVE)).toEqual([12, 15]);
    });

    it('of another chart is on the candle of that moment, over the strips too', () => {
      const { pane } = open();
      pane.setIndicators([{ key: 'r', id: 'rsi', params: [14], color: '#a78bfa' }, { key: 'a', id: 'ema', params: [50], color: '#f59e0b' }]);
      expect(inGroup('cross')).toEqual([]);
      pane.showHover({ at: 14 * FIVE + 120000, price: 101.5 }); // in the middle of a candle: its own are longer
      expect(inGroup('cross').map((o) => [o.paneId, o.extendData.main])).toEqual([['candle_pane', true], ['strip:r', false]]);
      const { spot } = inGroup('cross')[0].extendData;
      expect(spot()).toMatchObject({ index: 4, price: 101.5 });
      expect(spot().time).toMatch(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
      // Between here and the end of the day there are candles to come. They have a place too.
      pane.showHover({ at: 25 * FIVE, price: null });
      expect(spot()).toMatchObject({ index: 15, price: null });
      pane.showHover(null);
      expect(inGroup('cross')).toEqual([]);
    });

    it('that a finger left here goes away when another chart is touched', () => {
      const { pane } = open();
      pane.showHover({ at: 12 * FIVE, price: 100 });
      expect(lib.chart.executeAction).not.toHaveBeenCalled();
      lib.chart.cross = { x: 20, y: 114, paneId: 'candle_pane' };
      pane.showHover({ at: 12 * FIVE, price: 100 });
      expect(lib.chart.executeAction).toHaveBeenCalledWith('onCrosshairChange', undefined);
    });
  });

  it('hands a finished drawing over to all the charts', async () => {
    const drawn = vi.fn();
    const { pane } = open({ drawn });
    pane.startDrawing({ id: 'd1', name: 'drawTrend', color: '#fff', magnet: true });
    const waiting = overlay('d1');
    expect(waiting.mode).toBe('weak_magnet');
    waiting.onDrawEnd({ overlay: { id: 'd1', points: [{ timestamp: 1, value: 100.123456 }, { timestamp: 2, value: 101 }] } });
    await Promise.resolve();
    expect(drawn).toHaveBeenCalledWith({ id: 'd1', name: 'drawTrend', color: '#fff', points: [{ t: 1, v: 100.12 }, { t: 2, v: 101 }] });
    expect(overlay('d1')).toBeUndefined();
  });

  it('cleans up after itself', () => {
    const { pane } = open();
    pane.dispose();
    expect(lib.disposed).toBe(1);
  });
});

describe('the chart of one trade of the journal', () => {
  beforeEach(() => { lib.chart = fakeChart(); lib.disposed = 0; });
  afterEach(() => { document.body.innerHTML = ''; });

  /** Two hundred candles, from 50 to 250, and more on both sides. */
  function trade({ over = true, brief = true, width = 900 } = {}) {
    lib.chart.size = { width: width - 60, height: 300 };
    const feed = {
      market: { kind: 'crypto', symbol: 'BTCUSDT' },
      source: { label: 'Bybit' },
      state: () => ({ decimals: 2, clock: 250 * FIVE, price: 349.5 }),
      candles: (_tf, from = 0) => Array.from({ length: 200 }, (_, i) => candle(50 + i)).filter((c) => c.t >= from),
      loadOlder: vi.fn(async (_tf, before) => ({ candles: [candle(48), candle(49)].filter((c) => c.t < before), more: false })),
      loadNewer: vi.fn(async (_tf, after) => ({ candles: [candle(250), candle(251)].filter((c) => c.t > after), more: true })),
    };
    const dom = document.createElement('div');
    Object.defineProperty(dom, 'clientWidth', { value: width });
    return { pane: createReplayChart(dom, { replay: feed, timeframe: '5m', look: LOOK, over, brief }), feed };
  }
  const shown = () => ({ space: lib.chart.setBarSpace.mock.calls.at(-1)[0], last: lib.chart.scrollToDataIndex.mock.calls.at(-1)[0] });

  it('loads newer candles too', async () => {
    const { feed } = trade();
    expect(lib.chart.more).toEqual({ forward: true, backward: true });
    const got = vi.fn();
    lib.chart.loader.getBars({ type: 'backward', timestamp: 249 * FIVE, callback: got });
    await vi.waitFor(() => expect(got).toHaveBeenCalled());
    expect(feed.loadNewer).toHaveBeenCalledWith('5m', 249 * FIVE);
    expect(got.mock.calls[0][0].map((b) => b.timestamp / FIVE)).toEqual([250, 251]);
    expect(got.mock.calls[0][1]).toEqual({ forward: false, backward: true });
    // The simulator never does: later candles are the future.
    open();
    expect(lib.chart.more).toEqual({ forward: true, backward: false });
  });

  it('shows the whole trade as large as the screen allows', () => {
    const { pane } = trade();
    // 40 candles with 10 before and 6 after them, beside 110 px for the labels.
    pane.show({ from: 100 * FIVE + 60000, to: 139 * FIVE });
    expect(shown()).toEqual({ space: 9, last: 89 + 6 + Math.round(110 / 9) });
    pane.show({ from: 60 * FIVE, to: 219 * FIVE });
    expect(shown().space).toBeCloseTo(730 / (40 + 160 + 23));
    // The same trade on a phone.
    lib.chart = fakeChart();
    const phone = trade({ width: 340 }).pane;
    phone.show({ from: 100 * FIVE, to: 139 * FIVE });
    expect(shown().space).toBeCloseTo((280 - 88) / (40 + 10 + 6));
    // Too long for it: from the way in on.
    phone.show({ from: 60 * FIVE, to: 240 * FIVE });
    expect(shown()).toEqual({ space: 6, last: 10 + Math.round((192 / 6) * 0.7) + Math.round(88 / 6) });
  });

  it('shows an open one up to the last candle', () => {
    const { pane } = trade({ over: false });
    pane.show({ from: 230 * FIVE, to: null });
    expect(shown()).toEqual({ space: 9, last: 199 + Math.round(110 / 9) });
  });

  it('has a way back only when the trade is out of sight', () => {
    const { pane } = trade();
    pane.show({ from: 100 * FIVE, to: 139 * FIVE });
    const back = press('חזרה לעסקה');
    lib.chart.range = { from: 40, to: 110, realFrom: 40, realTo: 110 };
    paint();
    expect(back.hidden).toBe(true);
    // Only its end is still there.
    lib.chart.range = { from: 80, to: 180, realFrom: 80, realTo: 180 };
    paint();
    expect(back.hidden).toBe(true);
    lib.chart.range = { from: 95, to: 199, realFrom: 95, realTo: 199 };
    paint();
    expect(back.hidden).toBe(false);
    lib.chart.scrollToDataIndex.mockClear();
    back.click();
    expect(lib.chart.scrollToDataIndex).toHaveBeenCalledTimes(1);
    expect(lib.chart.scrollToRealTime).not.toHaveBeenCalled();
  });

  it('fits the trade to a box of another size, unless the user went elsewhere', async () => {
    const { pane } = trade();
    lib.chart.range = { from: 40, to: 110, realFrom: 40, realTo: 110 };
    pane.show({ from: 100 * FIVE, to: 139 * FIVE });
    paint();
    lib.chart.scrollToDataIndex.mockClear();
    lib.chart.size = { width: 1300, height: 700 };
    paint();
    await Promise.resolve();
    expect(lib.chart.scrollToDataIndex).toHaveBeenCalledTimes(1);
    lib.chart.range = { from: 0, to: 70, realFrom: 0, realTo: 70 }; // dragged
    lib.chart.size = { width: 840, height: 300 };
    paint();
    await Promise.resolve();
    expect(lib.chart.scrollToDataIndex).toHaveBeenCalledTimes(1);
  });

  it('has no price of now when the trade is over', () => {
    trade();
    expect(overlay('axes:last')).toBeUndefined();
    lib.chart = fakeChart();
    trade({ over: false });
    expect(overlay('axes:last')).toBeDefined();
  });

  it('keeps its corner for the candle under the pointer', () => {
    const { pane } = trade();
    pane.setIndicators([]);
    paint();
    expect(words()).toEqual(['BTCUSDT · 5m · Bybit']);
    lib.chart.cross = { x: 20, y: 114, paneId: 'candle_pane' };
    paint();
    expect(words()[0]).toContain('O152.00');
    lib.chart.cross = {};
    pane.setBrief(false);
    paint();
    expect(words()[0]).toContain('C349.50');
  });

  it('marks every way in and out, with a line between them', () => {
    const { pane } = trade();
    pane.setFills({ long: false, entries: [{ at: 100 * FIVE, price: 150 }, { at: 110 * FIVE, price: 158 }], exits: [{ at: 139 * FIVE, price: 140, tone: 'profit' }] });
    expect(inGroup('fills').map((o) => [o.id, o.name, ...o.points.map((p) => `${p.timestamp / FIVE} ${p.value}`)])).toEqual([
      ['fill:out:0', 'tradeExit', '100 150', '139 140'], ['fill:in:0', 'tradeEntry', '100 150'], ['fill:in:1', 'tradeEntry', '110 158'],
    ]);
    expect(overlay('fill:in:0').extendData.long).toBe(false);
    pane.setFills({ long: true, entries: [], exits: [] });
    expect(inGroup('fills')).toEqual([]);
  });
});

describe('an average of a higher timeframe', () => {
  const item = { key: 'a', id: 'hema', tf: '4H', params: [50], color: '#fff' };

  it('is shown on lower charts, plain on its own, and not on higher ones', () => {
    expect(indicatorOnPane(item, '5m')).toMatchObject({ name: 'replay_hema', label: 'EMA 4H 50' });
    expect(indicatorOnPane(item, '4H')).toMatchObject({ name: 'replay_ema', label: 'EMA 50' });
    expect(indicatorOnPane(item, '1D')).toBeNull();
    expect(indicatorOnPane({ ...item, id: 'unknown' }, '5m')).toBeNull();
  });
});
