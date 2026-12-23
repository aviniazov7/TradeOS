import { describe, expect, it, vi } from 'vitest';

vi.mock('klinecharts', () => ({ utils: { calcTextWidth: (text) => text.length * 6 } }));

import { AXIS_OVERLAYS, priceTags } from './chartAxes';

const overlays = Object.fromEntries(AXIS_OVERLAYS.map((o) => [o.name, o]));
const bounding = { width: 80, height: 300 };
/** A chart where a price is where it is in pixels, with these lines of a trade and this last candle. */
const chartWith = ({ lines = [], last } = {}) => ({
  getOverlays: () => lines.map(([id, value]) => ({ id, name: 'replayLine', points: [{ value }] })),
  getDataList: () => (last ? [{ open: last[0], close: last[1] }] : []),
  getSymbol: () => ({ pricePrecision: 2 }),
});
const tags = (chart) => priceTags(chart, (price) => price);

describe('the tags of the price axis', () => {
  it('stand at their prices: one for each line of the trade, and one for the last price', () => {
    const { ys, lineY, shared, last } = tags(chartWith({ lines: [['stop', 50], ['entry', 120]], last: [205, 200] }));
    expect(ys).toEqual([50, 120, 200]);
    expect([lineY('stop'), lineY('entry'), lineY('gone')]).toEqual([50, 120, undefined]);
    expect(shared).toBeNull();
    expect(last).toEqual({ y: 200, price: 200, side: -1 });
  });

  it('move apart when they would lie on one another', () => {
    const { ys, lineY, last } = tags(chartWith({ lines: [['stop', 100], ['entry', 104]], last: [100, 102] }));
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(16);
    expect(lineY('stop')).toBeLessThan(last.y);
    expect(last.y).toBeLessThan(lineY('entry'));
  });

  it('are one tag for an entry at the price on the screen', () => {
    const { ys, shared, last, lineY } = tags(chartWith({ lines: [['stop', 50], ['entry', 120.001]], last: [110, 120] }));
    expect(ys).toHaveLength(2);
    expect(shared).toBe('entry');
    expect(last.y).toBe(lineY('entry'));
  });

  it('are none on an empty chart', () => {
    expect(tags(chartWith())).toMatchObject({ ys: [], shared: null, last: null });
  });
});

describe('the last price', () => {
  const params = (chart) => ({ chart, bounding, yAxis: { convertToPixel: (v) => v }, overlay: { extendData: { up: '#00aa00', down: '#aa0000', flat: '#888888' } } });
  const draw = (chart) => overlays.replayLast.createYAxisFigures(params(chart));

  it('is written on the color of its candle, from side to side of the axis', () => {
    const [tag] = draw(chartWith({ last: [100, 120] }));
    expect(tag.attrs).toMatchObject({ x: 0, y: 120, width: 80, text: '120.00' });
    expect(tag.styles.backgroundColor).toBe('#00aa00');
    expect(draw(chartWith({ last: [120, 100] }))[0].styles.backgroundColor).toBe('#aa0000');
    expect(draw(chartWith({ last: [120, 120] }))[0].styles.backgroundColor).toBe('#888888');
    expect(draw(chartWith())).toEqual([]);
  });

  it('has a line in the same color, only where the price really is', () => {
    const line = (last) => overlays.replayLast.createPointFigures(params(chartWith(last && { last }))).map(({ attrs, styles }) => [attrs.coordinates[0].y, attrs.coordinates[1].x, styles.color]);
    expect(line([100, 120])).toEqual([[120, bounding.width, '#00aa00']]);
    expect(line([120, 3])).toEqual([[3, bounding.width, '#aa0000']]); // at the very top, and not a little under it
    // Pulled out of sight, or far from the candles of another day.
    expect(line([100, -20])).toEqual([]);
    expect(line([100, bounding.height + 1])).toEqual([]);
    expect(line()).toEqual([]);
  });
});

it('writes round prices and new days in bold, in the place of the numbers around them', () => {
  const overlay = { extendData: { color: '#c8cdd6', marks: () => ({ prices: [{ coord: 40, text: '49,000.00' }], times: [{ coord: 200, text: '23/11' }] }) } };
  const [price] = overlays.replayBold.createYAxisFigures({ overlay });
  const [day] = overlays.replayBold.createXAxisFigures({ overlay });
  expect(price.attrs).toMatchObject({ x: 6, y: 40, text: '49,000.00', align: 'left', baseline: 'middle' });
  expect(day.attrs).toMatchObject({ x: 200, y: 8, text: '23/11', align: 'center', baseline: 'top' });
  // Without a word about it, the library puts the text in a box and pushes it aside.
  for (const { styles } of [price, day]) expect(styles).toMatchObject({ weight: 700, color: '#c8cdd6', paddingLeft: 0, paddingTop: 0, borderSize: 0, backgroundColor: 'rgba(0,0,0,0)' });
});

it('tells when the chart is painted, and draws nothing for it', () => {
  const painted = vi.fn();
  expect(overlays.replayPaint.createPointFigures({ overlay: { extendData: { painted } } })).toEqual([]);
  expect(painted).toHaveBeenCalledTimes(1);
});

describe('the crosshair of another chart', () => {
  const size = { width: 600, height: 300 };
  const draw = ({ index = 30, price = 120, time = '10/12/2026 14:25', main = true } = {}) => {
    const all = {
      overlay: { extendData: { main, line: '#888888', tag: '#3a3a3c', spot: () => ({ index, price, time }) } },
      chart: chartWith(), xAxis: { convertToPixel: (i) => i * 10 }, yAxis: { convertToPixel: (v) => v },
    };
    return {
      lines: overlays.replayCross.createPointFigures({ ...all, bounding: size }).map((f) => f.attrs.coordinates),
      price: overlays.replayCross.createYAxisFigures({ ...all, bounding: { ...size, width: 80 } }).map((f) => f.attrs),
      time: overlays.replayCross.createXAxisFigures({ ...all, bounding: { ...size, height: 26 } }).map((f) => f.attrs),
    };
  };

  it('is on its candle and its price, with both on the axes', () => {
    const { lines, price, time } = draw();
    expect(lines).toEqual([[{ x: 300, y: 0 }, { x: 300, y: 300 }], [{ x: 0, y: 120 }, { x: 600, y: 120 }]]);
    expect(price).toMatchObject([{ y: 120, text: '120.00', width: 80 }]);
    expect(time).toMatchObject([{ x: 300, text: '10/12/2026 14:25' }]);
  });

  it('is only what is in sight', () => {
    expect(draw({ index: 90, price: 500 })).toEqual({ lines: [], price: [], time: [] });
    expect(draw({ index: null })).toMatchObject({ lines: [[{ y: 120 }, { y: 120 }]], time: [] });
    // The pointer is on a strip of the other chart, so it has a time and no price.
    expect(draw({ price: null })).toMatchObject({ lines: [[{ x: 300 }, { x: 300 }]], price: [] });
  });

  it('goes through the strips as a line in time', () => {
    expect(draw({ main: false })).toEqual({ lines: [[{ x: 300, y: 0 }, { x: 300, y: 300 }]], price: [], time: [] });
  });

  it('has its whole date next to an edge too', () => {
    // 16 letters of 6px, and 6px on each side.
    expect(draw({ index: 1 }).time[0].x).toBe(54);
    expect(draw({ index: 59 }).time[0].x).toBe(546);
  });
});
