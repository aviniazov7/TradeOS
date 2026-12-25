// What the simulator writes on the axes of a chart itself: the tags of the
// prices, the round numbers and the new days in bold, and the crosshair of
// another chart.

import { utils } from 'klinecharts';
import { spreadLabels } from '../../../utils/chartScale';
import { AXIS, FONT, INK, TAG, priceText } from './chartTheme';

export const textWidth = (text, size = 11, weight = 'normal') => utils.calcTextWidth(text, size, weight, FONT);

const digitsOf = (chart) => chart.getSymbol()?.pricePrecision;

const past = new WeakSet();
/** A chart of a trade that is over: its last candle is only where the loading stopped, and not a price of now. */
export const hideLastPrice = (chart) => { past.add(chart); };

/** A price on its own color, from side to side of the axis. */
export const axisTag = ({ chart, bounding, y, price, color }) => ({
  type: 'text',
  ignoreEvent: true,
  attrs: { x: 0, y, width: bounding.width, text: priceText(price, digitsOf(chart)), align: 'left', baseline: 'middle' },
  styles: { ...TAG, color: INK, backgroundColor: color },
});

/**
 * Where the tags of a price axis stand, none over another: one for each line of
 * the trade and one for the last price.
 * @param pixel (price) → its height on the chart
 * @returns { lines, ys, lineY(id), shared, last: { y, price, side } | null }. `shared` is the line at the
 *   price on screen: an entry "now" and the last price are one number, so it is written once.
 */
export function priceTags(chart, pixel) {
  const lines = chart.getOverlays({ groupId: 'trade' }).filter((o) => o.name === 'replayLine' && Number.isFinite(o.points[0]?.value));
  const candle = past.has(chart) ? null : chart.getDataList().slice(-1)[0];
  const text = (price) => priceText(price, digitsOf(chart));
  const prices = lines.map((o) => o.points[0].value);
  const same = candle ? prices.findIndex((price) => text(price) === text(candle.close)) : -1;
  const ys = spreadLabels([...prices, ...(candle && same < 0 ? [candle.close] : [])].map(pixel));
  return {
    lines,
    ys,
    lineY: (id) => ys[lines.findIndex((o) => o.id === id)],
    shared: same < 0 ? null : lines[same].id,
    last: candle ? { y: ys[same < 0 ? ys.length - 1 : same], price: candle.close, side: Math.sign(candle.close - candle.open) } : null,
  };
}

// Where nothing is said, KLineChart gives a text of an overlay a box of its own.
const BARE = { style: 'fill', backgroundColor: 'rgba(0,0,0,0)', borderSize: 0, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0 };
const bold = (color, attrs) => ({ type: 'text', ignoreEvent: true, attrs, styles: { ...BARE, color, size: 11, family: FONT, weight: 700 } });

const dashed = (color, from, to, dashedValue = [4, 2]) => ({ type: 'line', ignoreEvent: true, attrs: { coordinates: [from, to] }, styles: { color, size: 1, style: 'dashed', dashedValue } });
const lastColor = ({ side }, { up, down, flat }) => (side > 0 ? up : side < 0 ? down : flat);

export const AXIS_OVERLAYS = [
  // Draws nothing: it tells that the chart is being painted. extendData: { painted }
  {
    name: 'replayPaint',
    totalStep: 2,
    createPointFigures: ({ overlay }) => { overlay.extendData.painted(); return []; },
  },
  // extendData: { color, marks() → { prices, times } } with the labels the axis itself leaves out.
  {
    name: 'replayBold',
    totalStep: 2,
    createYAxisFigures: ({ overlay: { extendData: { color, marks } } }) => marks().prices.map(({ coord, text }) => bold(color, { x: AXIS.pad, y: coord, text, align: 'left', baseline: 'middle' })),
    createXAxisFigures: ({ overlay: { extendData: { color, marks } } }) => marks().times.map(({ coord, text }) => bold(color, { x: coord, y: AXIS.top, text, align: 'center', baseline: 'top' })),
  },
  // The price on screen, in the color of its candle: a line, and its tag. The
  // line of the library stays at the edge of the chart when the price is out of
  // sight, as if it were there. extendData: { up, down, flat }
  {
    name: 'replayLast',
    totalStep: 2,
    createPointFigures: ({ chart, overlay: { extendData }, bounding: { width, height }, yAxis }) => {
      const { last } = priceTags(chart, (price) => yAxis.convertToPixel(price));
      const y = last && yAxis.convertToPixel(last.price);
      return last && y >= 0 && y <= height ? [dashed(lastColor(last, extendData), { x: 0, y }, { x: width, y }, [1, 3])] : [];
    },
    createYAxisFigures: ({ chart, overlay: { extendData }, bounding, yAxis }) => {
      const { last } = priceTags(chart, (price) => yAxis.convertToPixel(price));
      return last ? [axisTag({ chart, bounding, ...last, color: lastColor(last, extendData) })] : [];
    },
  },
  // Where the pointer is on another chart. It is looked up again on every
  // redraw, so it stays on its candle while this chart moves under it.
  // extendData: { main, line, tag, spot() → { index, price, time } }, and `main` is the pane with the candles.
  {
    name: 'replayCross',
    totalStep: 2,
    createPointFigures: ({ overlay: { extendData: { main, line, spot } }, bounding: { width, height }, xAxis, yAxis }) => {
      const { index, price } = spot();
      const x = index === null ? null : xAxis.convertToPixel(index);
      const y = main && price !== null ? yAxis.convertToPixel(price) : null;
      return [
        ...(x !== null && x >= 0 && x <= width ? [dashed(line, { x, y: 0 }, { x, y: height })] : []),
        ...(y !== null && y >= 0 && y <= height ? [dashed(line, { x: 0, y }, { x: width, y })] : []),
      ];
    },
    createYAxisFigures: ({ chart, overlay: { extendData: { main, tag, spot } }, bounding, yAxis }) => {
      const { price } = spot();
      if (!main || price === null) return [];
      const y = yAxis.convertToPixel(price);
      return y >= 0 && y <= bounding.height ? [axisTag({ chart, bounding, y, price, color: tag })] : [];
    },
    createXAxisFigures: ({ overlay: { extendData: { main, tag, spot } }, bounding, xAxis }) => {
      const { index, time } = spot();
      if (!main || index === null) return [];
      const x = xAxis.convertToPixel(index);
      if (x < 0 || x > bounding.width) return [];
      const half = textWidth(time) / 2 + TAG.paddingLeft;
      // Whole, like the one of the library, also next to an edge.
      const middle = Math.max(half, Math.min(bounding.width - half, x));
      return [{ type: 'text', ignoreEvent: true, attrs: { x: middle, y: AXIS.top - TAG.paddingTop, text: time, align: 'center', baseline: 'top' }, styles: { ...TAG, color: INK, backgroundColor: tag } }];
    },
  },
];
