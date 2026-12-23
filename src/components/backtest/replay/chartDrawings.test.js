import { beforeAll, describe, expect, it, vi } from 'vitest';

const shapes = vi.hoisted(() => ({}));
vi.mock('klinecharts', () => ({ registerOverlay: (shape) => { shapes[shape.name] = shape; } }));

import { DRAWINGS, band, cleanDrawings, labelled, rayEnd, registerDrawings } from './chartDrawings';

const pane = { width: 400, height: 200 };
const chart = { getSymbol: () => ({ pricePrecision: 1 }) };
const draw = (name, coordinates, points = []) => shapes[name].createPointFigures({ chart, bounding: pane, coordinates, overlay: { name, points, extendData: { color: '#ff0000', reach: 7 } } });
const lines = (figures) => figures.filter((f) => f.type === 'line').map((f) => f.attrs.coordinates);

describe('drawing tools', () => {
  beforeAll(() => registerDrawings());

  it('offers every tool to the chart, with its number of clicks', () => {
    expect(Object.keys(shapes)).toEqual(DRAWINGS.map((d) => d.name));
    for (const { name, points } of DRAWINGS) expect(shapes[name].totalStep).toBe(points + 1);
  });

  it('continues a ray to the edge of the chart', () => {
    expect(rayEnd({ x: 100, y: 100 }, { x: 200, y: 50 }, pane)).toEqual({ x: 400, y: -50 });
    expect(rayEnd({ x: 200, y: 50 }, { x: 100, y: 100 }, pane)).toEqual({ x: 0, y: 150 });
    expect(rayEnd({ x: 50, y: 20 }, { x: 50, y: 10 }, pane)).toEqual({ x: 50, y: 0 });
    expect(lines(draw('drawRay', [{ x: 100, y: 100 }, { x: 200, y: 50 }]))).toEqual([[{ x: 100, y: 100 }, { x: 400, y: -50 }]]);
  });

  it('gives a line a band that a finger can hold', () => {
    const corners = band({ x: 0, y: 50 }, { x: 100, y: 50 }, 7);
    expect(corners.map((c) => c.y)).toEqual([57, 57, 43, 43]);
    const [grab] = draw('drawTrend', [{ x: 0, y: 50 }, { x: 100, y: 50 }]).filter((f) => f.type === 'polygon');
    expect(grab.ignoreEvent).toBeUndefined();
    expect(grab.attrs.coordinates).toEqual(corners);
  });

  it('draws the second line of a channel through the third point', () => {
    const [first, second] = lines(draw('drawChannel', [{ x: 0, y: 100 }, { x: 200, y: 0 }, { x: 100, y: 80 }]));
    expect(first).toEqual([{ x: 0, y: 100 }, { x: 200, y: 0 }]);
    expect(second).toEqual([{ x: 0, y: 130 }, { x: 200, y: 30 }]);
  });

  it('counts Fibonacci from the end of the move, with its prices', () => {
    const figures = draw('drawFib', [{ x: 50, y: 180 }, { x: 150, y: 20 }], [{ value: 100 }, { value: 200 }]);
    const texts = figures.filter((f) => f.type === 'text').map((f) => f.attrs.text);
    expect(texts[0]).toBe('0  200.0');
    expect(texts).toContain('0.618  138.2');
    expect(texts.at(-1)).toBe('1  100.0');
  });

  it('writes the price of a horizontal line on its color, across the axis', () => {
    const tag = (value) => shapes.drawHorizontal.createYAxisFigures({
      chart, bounding: { width: 72, height: 200 }, coordinates: [{ x: 0, y: 40 }], overlay: { points: [{ value }], extendData: { color: '#ff9f0a' } },
    });
    expect(tag(48402.79)).toMatchObject([{ attrs: { x: 0, y: 40, width: 72, text: '48,402.8' }, styles: { backgroundColor: '#ff9f0a' } }]);
    expect(tag(undefined)).toEqual([]);
  });

  it('drops a label that would cover the one before it', () => {
    expect(labelled([{ y: 0 }, { y: 5 }, { y: 12 }, { y: 20 }, { y: 40 }]).map((r) => r.y)).toEqual([0, 12, 40]);
  });

  it('puts back only drawings it knows and can place', () => {
    const line = { id: 'a', name: 'drawTrend', color: '#fff', points: [{ t: 1, v: 2 }, { t: 3, v: 4 }] };
    expect(cleanDrawings([
      line,
      { ...line, id: 'b', points: [{ t: 1, v: 2 }] },
      { ...line, id: 'c', name: 'script' },
      { ...line, id: 'd', points: [{ t: 1, v: NaN }, { t: 3, v: 4 }] },
      { ...line, id: 5 },
      null,
    ])).toEqual([line]);
    expect(cleanDrawings('nothing')).toEqual([]);
    expect(cleanDrawings(Array.from({ length: 80 }, (_, i) => ({ ...line, id: String(i) })))).toHaveLength(60);
  });
});
