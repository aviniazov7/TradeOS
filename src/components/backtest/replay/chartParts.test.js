// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

const parts = vi.hoisted(() => ({ overlays: {}, indicators: {}, figures: {} }));
vi.mock('klinecharts', async (original) => {
  const real = await original();
  return {
    ...real,
    registerFigure: (x) => { parts.figures[x.name] = x; },
    registerOverlay: (x) => { parts.overlays[x.name] = x; },
    registerIndicator: (x) => { parts.indicators[x.name] = x; },
    utils: { ...real.utils, calcTextWidth: (text) => text.length * 6 },
  };
});

import { setLegendSize } from './chartLegend';
import { chartDate, registerReplayParts } from './chartParts';

beforeAll(() => { registerReplayParts(); registerReplayParts(); });

const bounding = { width: 600, height: 300 };
/** A chart with these words in its corner: { width, height } */
const chartWith = (legend, more) => {
  const chart = { getDataList: () => [], getOverlays: () => [], getSymbol: () => ({ pricePrecision: 2 }), ...more };
  if (legend) setLegendSize(chart, legend);
  return chart;
};
/** The overlays of each group. A chart with news keeps its bottom 20px for them. */
const groups = ({ levels = [], trade = [], news = false }) => ({ groupId }) => ({ levels, trade, news: news ? [{ id: 'news' }] : [] }[groupId] || []);

describe('dates on the chart', () => {
  it('are written the way they are read here', () => {
    expect(chartDate(new Date(2026, 10, 9, 15, 5).getTime(), '5m', 'crypto')).toBe('09/11/2026 15:05');
  });

  it('name a daily gold candle by its trading day', () => {
    // Monday's gold day opens on Sunday at 18:00 in New York.
    expect(chartDate(Date.parse('2026-11-08T23:00:00Z'), '1D', 'metal')).toBe('09/11/2026');
  });
});

describe('a level on the chart', () => {
  // A level is where its price is in pixels, so 150 is in the middle.
  const level = ({ id = 'a', x = 0, y, low, text = 'גבוה אתמול' }) => ({ id, points: [{ timestamp: x, value: y }], extendData: { color: '#fff', text, low } });
  /** All the levels of a chart: the line of each, and its name when it has one. */
  const drawAll = (list, { legend, width = bounding.width, news = false, trade } = {}) => {
    const levels = list.map(level);
    const chart = chartWith(legend, { getOverlays: groups({ levels, trade, news }), convertToPixel: (points) => points.map((p) => ({ x: p.timestamp, y: p.value })) });
    return levels.map((overlay) => parts.overlays.replayLevel.createPointFigures({ chart, overlay, bounding: { ...bounding, width }, yAxis: { convertToPixel: (v) => v }, coordinates: overlay.points.map((p) => ({ x: p.timestamp, y: p.value })) }));
  };
  const draw = (y, { x, low, ...more } = {}) => drawAll([{ y, x, low }], more)[0];

  it('has its name and price above the line', () => {
    const [line, name] = draw(150);
    expect(line.type).toBe('line');
    expect(name.attrs).toMatchObject({ text: 'גבוה אתמול · 150.00', x: 4, y: 148, align: 'left', baseline: 'bottom' });
    // A phone has room for the name only.
    expect(draw(150, { width: 340 })[1].attrs.text).toBe('גבוה אתמול');
  });

  it('has the name of a low under the line, away from the candles', () => {
    expect(draw(150, { low: true })[1].attrs).toMatchObject({ y: 152, baseline: 'top' });
    expect(draw(290, { low: true })[1].attrs).toMatchObject({ y: 288, baseline: 'bottom' });
  });

  it('keeps its name inside the chart when the day has just begun', () => {
    expect(draw(150, { x: 480 })[1].attrs).toMatchObject({ x: 596, align: 'right' });
  });

  it('never writes its name over the words in the corner', () => {
    const legend = { width: 300, height: 37 };
    expect(draw(60, { legend })[1].attrs).toMatchObject({ x: 4, y: 58, align: 'left', baseline: 'bottom' });
    // A line that begins behind them has its name at its other end.
    expect(draw(20, { legend })[1].attrs).toMatchObject({ x: 596, y: 18, align: 'right', baseline: 'bottom' });
    expect(draw(6, { legend })[1].attrs).toMatchObject({ x: 596, y: 8, align: 'right', baseline: 'top' });
    // They go from side to side: only below them there is room.
    const wide = { width: 590, height: 37 };
    expect(draw(15, { legend: wide })).toHaveLength(1);
    expect(draw(45, { legend: wide })[1].attrs).toMatchObject({ x: 4, y: 47, baseline: 'top' });
    // It begins to the right of them.
    expect(draw(25, { legend, x: 400 })[1].attrs).toMatchObject({ x: 404, y: 23, align: 'left', baseline: 'bottom' });
  });

  it('never writes its name under the label of a trade, at the right end', () => {
    const trade = [{ id: 'stop', name: 'replayLine', points: [{ value: 140 }], extendData: { color: '#ff453a', parts: ['-1R', 'סטופ'] } }];
    // A day that has just begun has room at that end only.
    expect(draw(150, { x: 480 })[1].attrs).toMatchObject({ y: 148, baseline: 'bottom' });
    expect(draw(150, { x: 480, trade })[1].attrs).toMatchObject({ y: 152, baseline: 'top' });
    expect(draw(150, { trade })[1].attrs).toMatchObject({ x: 4, y: 148 }); // the beginning of the line is free
  });

  it('has no name when its line is out of the chart', () => {
    expect(draw(305)).toHaveLength(1);
    expect(draw(305, { low: true })).toHaveLength(1);
  });

  it('leaves the bottom of the chart to the news', () => {
    expect(draw(270, { low: true })[1].attrs).toMatchObject({ y: 272, baseline: 'top' });
    expect(draw(270, { low: true, news: true })[1].attrs).toMatchObject({ y: 268, baseline: 'bottom' });
    expect(draw(290, { low: true, news: true })).toHaveLength(1);
  });

  it('is never named over the name of another level', () => {
    const names = (list, more) => drawAll(list.map((l, i) => ({ id: `l${i}`, ...l })), more).map(([, name]) => (name ? [name.attrs.align, name.attrs.baseline, name.attrs.y] : null));
    // Today went 5px over the high of yesterday: the second name is at the other end of its line.
    expect(names([{ y: 150 }, { y: 145 }])).toEqual([['left', 'bottom', 148], ['right', 'bottom', 143]]);
    // Far enough from one another, or on the two sides of the chart, each begins with its line.
    expect(names([{ y: 150 }, { y: 130 }])).toEqual([['left', 'bottom', 148], ['left', 'bottom', 128]]);
    expect(names([{ y: 150 }, { y: 145, x: 200 }])).toEqual([['left', 'bottom', 148], ['left', 'bottom', 143]]);
    // Two lows right above the news: there is no room under the lower one, and over it is the name of the other.
    expect(names([{ y: 250, low: true }, { y: 272, low: true }], { news: true })).toEqual([['left', 'top', 252], ['right', 'bottom', 270]]);
    // Four in one place: the last ones go to the other side, and the fifth stays without a name.
    expect(names([{ y: 150 }, { y: 151 }, { y: 152 }, { y: 153 }, { y: 154 }])).toEqual([
      ['left', 'bottom', 148], ['right', 'bottom', 149], ['left', 'top', 154], ['right', 'top', 155], null,
    ]);
  });
});

describe('the news on the chart', () => {
  const FIVE = 300000;
  const START = Date.parse('2026-12-10T13:00Z');
  const event = (kind, minutes) => ({ id: `${kind}@${minutes}`, kind, at: START + minutes * 60000, values: [], previous: [] });
  const colors = { high: '#ff0000', medium: '#ff9f0a', text: '#ffffff', pill: '#000000', edge: '#333333' };
  /** Candles of five minutes, 20px each, with the ones that are still ahead. */
  const draw = (events, { clock = Infinity, open = null, reach = 7, width = 600, legend } = {}) => {
    const view = { events, clock, tf: '5m', kind: 'crypto', open, reach, colors, opens: { count: 42, at: (i) => START + i * FIVE } };
    return parts.overlays.replayNews.createPointFigures({
      chart: chartWith(legend, { getVisibleRange: () => ({ realFrom: 0, realTo: 30 }) }),
      overlay: { extendData: { view: () => view } }, bounding: { width, height: 300 }, xAxis: { convertToPixel: (i) => i * 20 + 10 },
    });
  };
  const of = (figures, type) => figures.filter((f) => f.type === type);

  it('are a pill at the bottom, under their candle, with a line up from the strong ones', () => {
    const figures = draw([event('cpi', 30), event('claims', 50)]);
    const [cpi, claims] = of(figures, 'text');
    expect([cpi.attrs, claims.attrs]).toMatchObject([{ text: 'CPI', y: 288 }, { text: 'Claims', y: 288 }]);
    const lines = of(figures, 'line');
    expect(lines).toHaveLength(1);
    // Down to the pill, in the middle of the seventh candle. It begins under the words in the corner.
    expect(lines[0].attrs.coordinates).toEqual([{ x: 130, y: 0 }, { x: 130, y: 280 }]);
    expect(of(draw([event('cpi', 30)], { legend: { width: 300, height: 57 } }), 'line')[0].attrs.coordinates[0].y).toBe(57);
    expect(of(figures, 'circle').map((f) => f.styles.color)).toEqual(['#ff0000', '#ff9f0a']);
  });

  it('are a ring while they are still ahead, also under candles that have not come yet', () => {
    const figures = draw([event('claims', 10), event('cpi', 90)], { clock: START + 60 * 60000 });
    expect(of(figures, 'circle').map((f) => f.styles.style)).toEqual(['stroke', 'fill']);
    expect(of(figures, 'line')[0].attrs.coordinates[0].x).toBe(18 * 20 + 10);
  });

  it('can be pointed at, with a finger too, and say which news they are', () => {
    const events = [event('claims', 30), event('cpi', 30)];
    const touchable = (reach) => draw(events, { reach }).filter((f) => !f.ignoreEvent);
    const [area] = touchable(7);
    expect(touchable(7)).toHaveLength(1);
    expect(area.mark).toMatchObject({ key: 'cpi@30', x: 130, top: 280, height: 16 });
    expect(area.mark.events.map((e) => e.kind)).toEqual(['cpi', 'claims']);
    expect(area.attrs.height).toBe(27);
    expect(touchable(16)[0].attrs.height).toBe(36);
    expect(area.attrs.width).toBeGreaterThanOrEqual(24);
  });

  it('show which one is open', () => {
    const edge = (open) => { const f = draw([event('claims', 30)], { open }); return [of(f, 'line').length, f.find((x) => x.type === 'rect').styles.borderColor]; };
    expect(edge(null)).toEqual([0, '#333333']);
    expect(edge('claims@30')).toEqual([1, '#ff9f0a']);
  });

  it('are whole next to the edge of the chart', () => {
    const [cpi] = draw([event('cpi', 0)]).filter((f) => f.type === 'rect');
    expect(cpi.attrs.x).toBeGreaterThanOrEqual(2); // its candle is 10px from the edge
    expect(of(draw([event('cpi', 0)]), 'line')[0].attrs.coordinates[0].x).toBe(10);
  });

  it('are not drawn when they are out of sight', () => {
    expect(draw([event('cpi', 100)], { width: 120 })).toEqual([]);
    expect(draw([])).toEqual([]);
  });
});

describe('the lines of the trade', () => {
  const line = (id, value, more) => ({ id, name: 'replayLine', points: [{ value }], extendData: { color: '#ff453a', parts: ['-1R', 'סטופ'], grab: 7, ...more } });
  /** A price is where it is in pixels. */
  const all = (lines) => ({ chart: chartWith(null, { getOverlays: groups({ trade: lines }) }), bounding, yAxis: { convertToPixel: (v) => v } });
  const drawLine = (lines, i = 0) => parts.overlays.replayLine.createPointFigures({ ...all(lines), overlay: lines[i], coordinates: [{ x: 0, y: lines[i].points[0].value }] });
  const drawLabels = (lines) => parts.overlays.replayLabels.createPointFigures(all(lines));
  const held = (figures) => figures.filter((f) => !f.ignoreEvent).map((f) => f.attrs);
  const boxes = (figures) => figures.filter((f) => f.type === 'rect').map((f) => f.attrs);

  it('can be held by the line and by its label, only when they can be dragged', () => {
    const lines = [line('stop', 100)];
    const [along, label] = held(drawLine(lines));
    expect(along).toMatchObject({ x: 0, y: 93, width: 600, height: 14 });
    expect(label).toEqual(boxes(drawLabels(lines))[0]);
    expect(held(drawLine([line('entry', 100, { grab: 0 })]))).toEqual([]);
  });

  it('have the number to the left of its words, each a text of its own', () => {
    // One text with both of them comes out in another order in Safari.
    const [box, number, words] = drawLabels([line('stop', 100)]);
    expect([number.attrs.text, words.attrs.text]).toEqual(['-1R', 'סטופ']);
    expect(box.attrs.x + box.attrs.width).toBe(594);
    expect(number.attrs.x).toBeGreaterThan(box.attrs.x);
    expect(words.attrs.x).toBeGreaterThan(number.attrs.x + 3 * 6);
    expect(words.attrs.x + 4 * 6).toBeLessThan(594);
    expect(drawLabels([line('entry', 100, { parts: ['כניסה'] })]).filter((f) => f.type === 'text')).toHaveLength(1);
  });

  it('have labels that never cover one another, and are held where they are', () => {
    const lines = [line('stop', 100), line('entry', 103), line('target:0', 106)];
    const labels = boxes(drawLabels(lines));
    labels.slice(1).forEach((b, i) => expect(b.y).toBeGreaterThanOrEqual(labels[i].y + labels[i].height));
    lines.forEach((_, i) => expect(held(drawLine(lines, i))[1]).toEqual(labels[i]));
  });
});

describe('a trade of the journal', () => {
  const pixels = { convertToPixel: (v) => v };

  it('has its areas only from the way in to the way out', () => {
    const chart = { getBarSpace: () => ({ bar: 8 }), convertToPixel: ({ timestamp }) => ({ x: timestamp }) };
    const areas = (extendData) => parts.overlays.replayBox.createPointFigures({ chart, overlay: { extendData: { up: 'green', down: 'red', ...extendData } }, coordinates: [{ x: 100, y: 150 }], bounding, yAxis: pixels })
      .map(({ attrs, styles }) => [styles.color, attrs.x, attrs.y, attrs.width, attrs.height]);
    expect(areas({ stop: 190, target: 90, until: 260 })).toEqual([['red', 100, 150, 160, 40], ['green', 100, 90, 160, 60]]);
    // An open one goes on to the edge, and one that closed in its first candle is still seen.
    expect(areas({ stop: 190 })).toEqual([['red', 100, 150, 500, 40]]);
    expect(areas({ target: 90, until: 100 })).toEqual([['green', 100, 90, 8, 60]]);
  });

  it('has an arrow from below into a long, and from above into a short', () => {
    const arrow = (long) => parts.overlays.tradeEntry.createPointFigures({ overlay: { extendData: { color: 'blue', edge: 'black', long } }, coordinates: [{ x: 50, y: 100 }] })[0].attrs.coordinates.map((p) => p.y - 100);
    expect(arrow(true)).toEqual([1, 11, 11]);
    expect(arrow(false)).toEqual([-1, -11, -11]);
    const [line, dot] = parts.overlays.tradeExit.createPointFigures({ overlay: { extendData: { color: 'green', edge: 'black' } }, coordinates: [{ x: 50, y: 100 }, { x: 90, y: 70 }] });
    expect(line.attrs.coordinates).toEqual([{ x: 50, y: 100 }, { x: 90, y: 70 }]);
    expect(dot.attrs).toMatchObject({ x: 90, y: 70 });
  });
});

describe('a price on its tag', () => {
  // KLineChart's own text on a pretend canvas, which keeps the colors it was painted with.
  function painted(styles) {
    const seen = {};
    const ctx = new Proxy({}, {
      get: (state, key) => {
        if (key === 'fillText') return () => { seen.text = state.fillStyle; };
        if (key === 'fill' || key === 'fillRect') return () => { seen.tag = state.fillStyle; };
        return () => {};
      },
    });
    parts.figures.text.draw(ctx, { x: 0, y: 0, width: 60, height: 16, text: '61,328.67' }, styles);
    return seen;
  }
  const tagOf = (name, { lines = [], candle, ...overlay }) => parts.overlays[name].createYAxisFigures({
    chart: chartWith(null, { getOverlays: groups({ trade: lines }), getDataList: () => (candle ? [candle] : []) }), bounding, yAxis: { convertToPixel: (v) => v }, overlay,
  })[0];
  const lastPrice = (up) => painted(tagOf('replayLast', { candle: { open: 100, close: 120 }, extendData: { up, down: '#ffffff', flat: '#8e8e93' } }).styles);

  it('is dark on white and grey candles, and white on strong colors', () => {
    expect(lastPrice('#ffffff')).toEqual({ tag: '#ffffff', text: '#0b0b0c' });
    expect(lastPrice('#d7dbe3')).toEqual({ tag: '#d7dbe3', text: '#0b0b0c' });
    expect(lastPrice('#30d158').text).toBe('#0b0b0c');
    for (const color of ['#ff453a', '#089981', '#2962ff', '#5c6675', '#000000']) expect(lastPrice(color).text, color).toBe('#ffffff');
  });

  it('is written the same way on a line of the trade', () => {
    const line = { id: 'a', name: 'replayLine', points: [{ value: 100 }], extendData: { color: '#f5c518', parts: ['כניסה'] } };
    const tag = tagOf('replayLine', { lines: [line], ...line });
    expect(tag.attrs).toMatchObject({ y: 100, text: '100.00', width: 600 });
    expect(painted(tag.styles)).toEqual({ tag: '#f5c518', text: '#0b0b0c' });
    // An entry at the last price is the tag of the last price.
    expect(tagOf('replayLine', { lines: [line], candle: { open: 90, close: 100 }, ...line })).toBeUndefined();
  });

  it('keeps the color of a text that has one', () => {
    expect(painted({ style: 'fill', color: '#c8cdd6', backgroundColor: '#ffffff' }).text).toBe('#c8cdd6');
  });

  it('is as wide as the axis for the crosshair, on a sharp screen too', () => {
    const wide = [];
    const ctx = new Proxy({ canvas: { width: 160 }, getTransform: () => ({ a: 2 }) }, {
      get: (state, key) => state[key] ?? ((...args) => { if (key === 'fillRect' || key === 'roundRect') wide.push(args[2]); }),
    });
    const draw = (styles) => { wide.length = 0; parts.figures.text.draw(ctx, { x: 0, y: 0, width: 30, height: 16, text: '1' }, { style: 'fill', color: '#ffffff', backgroundColor: '#3a3a3c', ...styles }); return wide[0]; };
    expect(draw({ wide: true })).toBe(80);
    expect(draw({})).toBe(30);
  });
});

describe('an average that is not on the screen', () => {
  // 0 to 300 on the chart: a value is where it is in pixels, so -50 is above it.
  function written(values, { width = 600, news, legend } = {}) {
    const all = values.map((value, i) => ({ id: `i${i}`, shortName: `EMA ${50 * (i + 1)}`, result: [{ value }], styles: { lines: [{ color: `c${i}` }] }, draw: parts.indicators.replay_ema.draw }));
    const out = [];
    const ctx = { save() {}, restore() {}, fillText(text, x, y) { out.push({ text, x, y, color: this.fillStyle }); } };
    const chart = chartWith(legend, { getIndicators: () => all, getVisibleRange: () => ({ realTo: 1 }), getSymbol: () => ({ pricePrecision: 1 }), getOverlays: groups({ news }) });
    for (const indicator of all) indicator.draw({ ctx, chart, indicator, bounding: { width, height: 300 }, yAxis: { convertToPixel: (v) => v } });
    return out;
  }

  it('is named at the edge it is behind, each on a line of its own', () => {
    expect(written([-50, 120, -80, 400])).toEqual([
      { text: '▲ EMA 50 -50.0', x: 594, y: 4, color: 'c0' },
      { text: '▲ EMA 150 -80.0', x: 594, y: 18, color: 'c2' },
      { text: '▼ EMA 200 400.0', x: 594, y: 296, color: 'c3' },
    ]);
  });

  it('is named above the news, and under the words in the corner when they reach it', () => {
    expect(written([400, 500], { news: true }).map((x) => x.y)).toEqual([276, 262]);
    expect(written([-50], { legend: { width: 300, height: 57 } })[0].y).toBe(4);
    expect(written([-50], { legend: { width: 580, height: 57 } })[0].y).toBe(61);
  });

  it('is only an arrow on a narrow chart, where the name would cover candles', () => {
    expect(written([-50, 120, -80, 400, 500], { width: 330 }).map(({ text, x, y }) => [text, x, y])).toEqual([
      ['▲', 324, 4], ['▲', 324, 18], ['▼', 324, 296], ['▼', 324, 282],
    ]);
  });
});

describe('the volume', () => {
  const bar = (volume, up) => ({ volume, up });
  function painted(result, range = { from: 0, to: result.length }) {
    const out = [];
    const ctx = { save() {}, restore() {}, fillRect(x, y, width, height) { out.push([this.fillStyle, x, y, width, height]); } };
    const done = parts.indicators.replay_vol.draw({
      ctx, indicator: { result }, bounding, xAxis: { convertToPixel: (i) => i * 10 + 5 },
      chart: { getVisibleRange: () => range, getBarSpace: () => ({ gapBar: 6, halfGapBar: 3 }), getStyles: () => ({ indicator: { bars: [{ upColor: 'up', downColor: 'down' }] } }) },
    });
    expect(done).toBe(true); // the library has nothing to add
    return out;
  }

  it('stands along the bottom of the candles, the highest bar in sight a fifth of the chart', () => {
    expect(painted([bar(50, true), bar(100, false)])).toEqual([['up', 2, 270, 6, 30], ['down', 12, 240, 6, 60]]);
    // A higher one out of sight does not make these smaller.
    expect(painted([bar(900, true), bar(100, false)], { from: 1, to: 2 })).toEqual([['down', 12, 240, 6, 60]]);
    expect(painted([bar(0, true)])).toEqual([]);
  });

  it('takes no room on the axis of the prices, and is behind the candles', () => {
    expect(parts.indicators.replay_vol.figures).toEqual([]);
    expect(parts.indicators.replay_vol.zLevel).toBeLessThan(0);
    const [up, down] = parts.indicators.replay_vol.calc([{ open: 1, close: 2, volume: 7 }, { open: 2, close: 1 }]);
    expect([up, down]).toEqual([{ volume: 7, up: true }, { volume: 0, up: false }]);
  });
});

describe('indicators', () => {
  const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i * 60000, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 5 }));

  it('give the chart one value a candle', () => {
    for (const [name, params] of [['replay_ema', [20]], ['replay_sma', [20]], ['replay_boll', [20, 2]], ['replay_rsi', [14]], ['replay_macd', [12, 26, 9]], ['replay_stoch', [14, 3, 3]], ['replay_atr', [14]], ['replay_vol', []], ['replay_vwap', []]]) {
      const { calc, figures } = parts.indicators[name];
      const out = calc(bars, { calcParams: params, extendData: { kind: 'crypto' } });
      expect(out, name).toHaveLength(60);
      for (const { key } of figures) expect(Number.isFinite(out.at(-1)[key]), `${name}.${key}`).toBe(true);
    }
  });

  it('show the average of a higher timeframe on a lower one', () => {
    const higher = Array.from({ length: 80 }, (_, i) => ({ t: (i - 79) * 3600000, o: 50, h: 51, l: 49, c: 50 }));
    const out = parts.indicators.replay_hema.calc(bars, { calcParams: [50], extendData: { tf: '1H', kind: 'crypto', higher: () => higher } });
    expect(out).toHaveLength(60);
    expect(parts.indicators.replay_hema.calc(bars, { calcParams: [50] }).every((x) => x.value === null)).toBe(true);
  });
});
