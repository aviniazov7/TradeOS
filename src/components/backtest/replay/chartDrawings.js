// The user's own drawings. KLineChart ships most of these, but its lines can
// only be grabbed within two pixels, which is hard with a mouse and impossible
// with a finger. These are the same shapes with a wider reach.

import { registerOverlay } from 'klinecharts';
import { FONT, alpha, priceText } from './chartTheme';

export const DRAWINGS = [
  { name: 'drawHorizontal', label: 'קו אופקי', points: 1 },
  { name: 'drawTrend', label: 'קו מגמה', points: 2 },
  { name: 'drawRay', label: 'קרן', points: 2 },
  { name: 'drawChannel', label: 'ערוץ', points: 3 },
  { name: 'drawFib', label: "פיבונאצ'י", points: 2 },
  { name: 'drawZone', label: 'אזור', points: 2 },
];
export const DRAWING_COLORS = ['#2997ff', '#ff9f0a', '#f5c518', '#30d158', '#ff453a', '#bf5af2', '#8e8e93'];
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const LABEL_HEIGHT = 11;
const CLEAR = 'rgba(0,0,0,0)';

/** Where the ray from `a` through `b` leaves the pane. */
export function rayEnd(a, b, { width, height }) {
  if (a.x === b.x) return { x: a.x, y: b.y >= a.y ? height : 0 };
  const x = b.x > a.x ? width : 0;
  return { x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) };
}

/** A see-through band around a line, for the pointer to hold. */
export function band(a, b, reach) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const x = (-dy / length) * reach;
  const y = (dx / length) * reach;
  return [{ x: a.x + x, y: a.y + y }, { x: b.x + x, y: b.y + y }, { x: b.x - x, y: b.y - y }, { x: a.x - x, y: a.y - y }];
}

/** The rows with room for their label. One that would cover the row before it goes without. */
export function labelled(rows) {
  const kept = [];
  for (const row of rows) if (!kept.length || Math.abs(row.y - kept[kept.length - 1].y) >= LABEL_HEIGHT) kept.push(row);
  return kept;
}

// Each shape returns { lines: [[from, to]], fill?: [corners], labels?: [{ x, y, text }] }.
const SHAPES = {
  drawHorizontal: ({ coordinates: [a], bounding }) => ({ lines: [[{ x: 0, y: a.y }, { x: bounding.width, y: a.y }]] }),
  drawTrend: ({ coordinates: [a, b] }) => ({ lines: b ? [[a, b]] : [] }),
  drawRay: ({ coordinates: [a, b], bounding }) => ({ lines: b ? [[a, rayEnd(a, b, bounding)]] : [] }),
  drawChannel: ({ coordinates: [a, b, c] }) => {
    if (!b) return { lines: [] };
    if (!c) return { lines: [[a, b]] };
    // The third point sets how far the parallel line is, straight up or down.
    const onLine = a.x === b.x ? a.y : a.y + ((b.y - a.y) * (c.x - a.x)) / (b.x - a.x);
    const shift = c.y - onLine;
    const [a2, b2] = [{ x: a.x, y: a.y + shift }, { x: b.x, y: b.y + shift }];
    return { lines: [[a, b], [a2, b2]], fill: [a, b, b2, a2] };
  },
  drawFib: ({ coordinates: [a, b], overlay, bounding, chart }) => {
    if (!b) return { lines: [] };
    const [from, to] = overlay.points.map((p) => p.value);
    const digits = chart.getSymbol()?.pricePrecision ?? 2;
    const x = Math.min(a.x, b.x);
    // 0 is where the move ended, 1 where it started.
    const rows = FIB.map((level) => ({ level, y: b.y + (a.y - b.y) * level, price: to + (from - to) * level }));
    return {
      lines: [[a, b], ...rows.map(({ y }) => [{ x, y }, { x: bounding.width, y }])],
      labels: labelled(rows).map(({ level, y, price }) => ({ x: x + 4, y: y - 2, text: `${level}  ${priceText(price, digits)}` })),
    };
  },
  drawZone: ({ coordinates: [a, b] }) => {
    if (!b) return { lines: [] };
    const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
    return { lines: corners.map((c, i) => [c, corners[(i + 1) % 4]]), fill: corners };
  },
};

function figures(params) {
  const { color = DRAWING_COLORS[0], reach = 6 } = params.overlay.extendData || {};
  const { lines, fill, labels = [] } = SHAPES[params.overlay.name](params);
  return [
    ...(fill ? [{ type: 'polygon', ignoreEvent: true, attrs: { coordinates: fill }, styles: { style: 'fill', color: alpha(color, 0.12) } }] : []),
    ...lines.map((ends) => ({ type: 'line', ignoreEvent: true, attrs: { coordinates: ends }, styles: { color, size: 1.5, style: 'solid' } })),
    ...labels.map((attrs) => ({
      type: 'text', ignoreEvent: true, attrs: { ...attrs, align: 'left', baseline: 'bottom' },
      styles: { style: 'fill', color, size: 10, family: FONT, weight: 500, backgroundColor: CLEAR, borderSize: 0, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 1 },
    })),
    ...lines.map(([a, b]) => ({ type: 'polygon', attrs: { coordinates: band(a, b, reach) }, styles: { style: 'fill', color: CLEAR } })),
  ];
}

const priceTag = ({ chart, overlay, coordinates }) => {
  const price = overlay.points[0]?.value;
  if (!Number.isFinite(price)) return [];
  const color = overlay.extendData?.color || DRAWING_COLORS[0];
  return [{
    type: 'text', ignoreEvent: true,
    attrs: { x: 0, y: coordinates[0].y, text: priceText(price, chart.getSymbol()?.pricePrecision), align: 'left', baseline: 'middle' },
    styles: { style: 'fill', color: '#ffffff', size: 11, family: FONT, backgroundColor: color, borderSize: 0, borderRadius: 2, paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3 },
  }];
};

export function registerDrawings() {
  for (const { name, points } of DRAWINGS) {
    registerOverlay({
      name,
      totalStep: points + 1,
      needDefaultPointFigure: true,
      needDefaultXAxisFigure: false,
      needDefaultYAxisFigure: false,
      createPointFigures: figures,
      ...(name === 'drawHorizontal' ? { createYAxisFigures: priceTag } : {}),
    });
  }
}

const isDrawing = (name) => DRAWINGS.some((d) => d.name === name);

/** Saved drawings that can be put on a chart. Drops anything else. */
export function cleanDrawings(list) {
  return (Array.isArray(list) ? list : []).filter((d) => d && typeof d.id === 'string' && isDrawing(d.name)
    && Array.isArray(d.points) && d.points.length === DRAWINGS.find((x) => x.name === d.name).points
    && d.points.every((p) => Number.isFinite(p?.t) && Number.isFinite(p?.v))).slice(-60);
}
