// What the replay adds to KLineChart: dd/mm dates, indicators with
// TradingView's numbers, and the lines of a trade.

import { getFigureClass, registerFigure, registerIndicator, registerOverlay, utils } from 'klinecharts';
import { newsMarks } from '../../../utils/newsMarks';
import { atr, bollinger, ema, higherEma, macd, rsi, sma, stochastic, vwap } from '../../../utils/replayIndicators';
import { tradingDate } from '../../../utils/replayMarket';
import { AXIS_OVERLAYS, axisTag, priceTags, textWidth } from './chartAxes';
import { registerDrawings } from './chartDrawings';
import { legendEnd } from './chartLegend';
import { FONT, INK, NARROW, alpha, ink, priceText } from './chartTheme';

const two = (n) => String(n).padStart(2, '0');

/** When a candle opens, as the crosshair tells it. A daily candle is named by its trading day. */
export function chartDate(timestamp, tf, kind) {
  const daily = tf === '1D' || tf === '1W';
  const d = daily ? tradingDate(timestamp, kind) : new Date(timestamp);
  return daily
    ? `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
    : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const toCandle = (k) => ({ t: k.timestamp, o: k.open, h: k.high, l: k.low, c: k.close, v: k.volume });
const closes = (list) => list.map((k) => k.close);
const line = (key, title = '') => ({ key, title, type: 'line' });

// A dashed line at each level of an oscillator, behind its own lines.
const bands = (levels) => ({ ctx, bounding, yAxis }) => {
  ctx.save();
  ctx.strokeStyle = 'rgba(142, 142, 147, 0.45)';
  ctx.setLineDash([4, 4]);
  for (const level of levels) {
    const y = Math.round(yAxis.convertToPixel(level)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(bounding.width, y);
    ctx.stroke();
  }
  ctx.restore();
  return false;
};

const PILL = 16; // px, the height of a news mark
const NEWS_ROW = PILL + 4;
/** How much of the bottom of a chart its news marks take. */
const newsRow = (chart) => (chart.getOverlays({ groupId: 'news' }).length ? NEWS_ROW : 0);

// A line above or below what the pane shows: its name and price at the edge,
// with an arrow, so it does not look as if it was never added. A narrow chart
// has room for the arrow alone.
const offScreen = ({ ctx, chart, indicator, bounding, yAxis }) => {
  const { width, height } = bounding;
  const end = Math.floor(chart.getVisibleRange().realTo);
  const valueOf = ({ result }) => result[Math.min(end, result.length) - 1]?.value;
  // -1 above the chart, 1 below it, 0 on it or not known.
  const sideOf = (x) => {
    const y = yAxis.convertToPixel(valueOf(x));
    return y < 0 ? -1 : y > height ? 1 : 0;
  };
  const side = sideOf(indicator);
  if (!side) return false;
  const all = chart.getIndicators({ paneId: 'candle_pane' });
  const place = all.findIndex((x) => x.id === indicator.id);
  const before = all.slice(0, place).filter((x) => x.draw === offScreen && sideOf(x) === side).length;
  const text = [side < 0 ? '▲' : '▼', ...(width < NARROW ? [] : [indicator.shortName, priceText(valueOf(indicator), chart.getSymbol()?.pricePrecision)])].join(' ');
  const ceiling = legendEnd(chart, width - 12 - textWidth(text, 10, 500));
  ctx.save();
  ctx.font = `500 10px ${FONT}`;
  ctx.fillStyle = indicator.styles?.lines?.[0]?.color || '#8e8e93';
  ctx.textAlign = 'right';
  ctx.textBaseline = side < 0 ? 'top' : 'bottom';
  ctx.fillText(text, width - 6, side < 0 ? ceiling + 4 + before * 14 : height - 4 - newsRow(chart) - before * 14);
  ctx.restore();
  return false;
};

// Volume along the bottom of the candles, on a scale of its own: the highest bar
// in sight takes a fifth of the chart.
const volumeBars = ({ ctx, chart, indicator: { result }, bounding, xAxis }) => {
  const { from, to } = chart.getVisibleRange();
  const { gapBar, halfGapBar } = chart.getBarSpace();
  const { bars: [{ upColor, downColor }] } = chart.getStyles().indicator;
  const seen = result.slice(from, to);
  const most = seen.reduce((max, { volume }) => Math.max(max, volume), 0);
  if (!most) return true;
  ctx.save();
  seen.forEach(({ volume, up }, i) => {
    const height = Math.round((volume / most) * bounding.height * 0.2);
    ctx.fillStyle = up ? upColor : downColor;
    ctx.fillRect(xAxis.convertToPixel(from + i) - halfGapBar, bounding.height - height, gapBar, height);
  });
  ctx.restore();
  return true;
};

const barColor = (up) => ({ data, defaultStyles }) => {
  const bars = defaultStyles.bars[0];
  return { color: up(data) ? bars.upColor : bars.downColor };
};

const TEMPLATES = [
  {
    name: 'replay_ema', shortName: 'EMA', series: 'price', figures: [line('value')], draw: offScreen,
    calc: (list, { calcParams: [n] }) => ema(closes(list), n).map((value) => ({ value })),
  },
  {
    name: 'replay_sma', shortName: 'SMA', series: 'price', figures: [line('value')], draw: offScreen,
    calc: (list, { calcParams: [n] }) => sma(closes(list), n).map((value) => ({ value })),
  },
  {
    // extendData: { tf, kind, higher() } where higher() gives that timeframe's candles.
    name: 'replay_hema', shortName: 'EMA', series: 'price', figures: [line('value')], draw: offScreen,
    calc: (list, { calcParams: [n], extendData }) => (extendData
      ? higherEma(list.map(toCandle), extendData.higher(), extendData.tf, n, extendData.kind).map((value) => ({ value }))
      : list.map(() => ({ value: null }))),
  },
  {
    name: 'replay_boll', shortName: 'BB', series: 'price', figures: [line('upper'), line('middle'), line('lower')],
    calc: (list, { calcParams: [n, width] }) => bollinger(closes(list), n, width),
  },
  {
    name: 'replay_vwap', shortName: 'VWAP', series: 'price', figures: [line('value')], draw: offScreen,
    calc: (list, { extendData }) => vwap(list.map(toCandle), extendData?.kind).map((value) => ({ value })),
  },
  {
    // No figures: the price axis must not make room for these numbers. Behind the candles.
    name: 'replay_vol', shortName: 'נפח', figures: [], draw: volumeBars, zLevel: -1,
    calc: (list) => list.map((k) => ({ volume: k.volume ?? 0, up: k.close >= k.open })),
  },
  {
    name: 'replay_rsi', shortName: 'RSI', precision: 1, minValue: 0, maxValue: 100, figures: [line('value')], draw: bands([30, 70]),
    calc: (list, { calcParams: [n] }) => rsi(closes(list), n).map((value) => ({ value })),
  },
  {
    name: 'replay_macd', shortName: 'MACD', precision: 2,
    figures: [
      { key: 'histogram', title: '', type: 'bar', baseValue: 0, styles: barColor(({ current }) => (current?.histogram ?? 0) >= 0) },
      line('macd'), line('signal'),
    ],
    calc: (list, { calcParams: [fast, slow, signal] }) => macd(closes(list), fast, slow, signal),
  },
  {
    name: 'replay_stoch', shortName: 'Stoch', precision: 1, minValue: 0, maxValue: 100, figures: [line('k'), line('d')], draw: bands([20, 80]),
    calc: (list, { calcParams: [n, k, d] }) => stochastic(list.map(toCandle), n, k, d),
  },
  {
    name: 'replay_atr', shortName: 'ATR', series: 'price', figures: [line('value')],
    calc: (list, { calcParams: [n] }) => atr(list.map(toCandle), n).map((value) => ({ value })),
  },
];

const tag = (color, size = 11) => ({
  style: 'fill', color: INK, size, family: FONT, weight: 600, backgroundColor: color,
  borderColor: color, borderSize: 0, borderRadius: 4, paddingLeft: 6, paddingRight: 6, paddingTop: 3, paddingBottom: 3,
});

// The label of a line of a trade, at the right end of the chart: a number and
// words, from left to right as in `parts`. As one text their order is up to the
// browser, and Safari puts them the wrong way around.
const LABEL = { space: 4, side: 6, height: 17 };
function labelOf(parts, chartWidth) {
  const widths = parts.map((text) => textWidth(text, 11, 600));
  const width = widths.reduce((sum, w) => sum + w + LABEL.space, LABEL.side * 2 - LABEL.space);
  const x = chartWidth - 6 - width;
  const at = widths.map((_, i) => widths.slice(0, i).reduce((sum, w) => sum + w + LABEL.space, x + LABEL.side));
  return { x, width, texts: parts.map((text, i) => ({ text, x: at[i] })) };
}
const labelBox = ({ x, width }, y) => ({ x, y: y - LABEL.height / 2, width, height: LABEL.height });
const edges = ({ x, y, width, height }) => ({ left: x, right: x + width, top: y, bottom: y + height });
/** Nothing to see: something for the pointer to hold. */
const handle = (attrs) => ({ type: 'rect', attrs, styles: { style: 'fill', color: 'rgba(0,0,0,0)', borderSize: 0 } });

/**
 * Where the name of each level goes: at the beginning of its line, on the side
 * with no candles of that day. When there is no room there, or something is
 * written there already, at the end of the line, and then on its other side.
 * @returns { [id]: { text, x, align, under } } for the levels whose name has a place
 */
function levelNames(chart, { width, height }, yAxis) {
  const names = {};
  const { lines, lineY } = priceTags(chart, (price) => yAxis.convertToPixel(price));
  const taken = lines.map(({ id, extendData: { parts } }) => edges(labelBox(labelOf(parts, width), lineY(id))));
  const floor = height - newsRow(chart);
  const free = (a) => taken.every((b) => a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom);
  for (const { id, points: [point], extendData } of chart.getOverlays({ groupId: 'levels' })) {
    const [at] = chart.convertToPixel([point], { paneId: 'candle_pane' });
    if (at.y < 0) continue;
    const from = Math.max(0, at.x);
    const text = width < NARROW ? extendData.text : `${extendData.text} · ${priceText(point.value, chart.getSymbol()?.pricePrecision)}`;
    const long = textWidth(text, 10, 500);
    const low = Boolean(extendData.low);
    // A day that has just begun has no room to its right.
    const ends = width - from > 150 ? ['left', 'right'] : ['right'];
    const place = [low, !low].flatMap((under) => ends.map((align) => {
      const left = align === 'left' ? from + 4 : width - 4 - long;
      const top = under ? at.y + 2 : at.y - 15;
      return { align, under, left, right: left + long, top, bottom: top + 13 };
    })).find((p) => p.top >= legendEnd(chart, p.left) && p.bottom < floor && free(p));
    if (!place) continue;
    taken.push(place);
    names[id] = { text, x: place[place.align], align: place.align, under: place.under };
  }
  return names;
}

const across = (y, width, from = 0) => ({ coordinates: [{ x: from, y }, { x: width, y }] });

const OVERLAYS = [
  // One price of a trade: entry, stop or target. `grab` is the reach of the
  // pointer around a line that can be dragged, by its label too.
  {
    name: 'replayLine',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, coordinates, bounding: { width }, yAxis }) => {
      const { color, parts, dashed, grab } = overlay.extendData;
      const { y } = coordinates[0];
      const { lineY } = priceTags(chart, (price) => yAxis.convertToPixel(price));
      return [
        { type: 'line', ignoreEvent: true, attrs: across(y, width), styles: { color, size: 1, style: dashed ? 'dashed' : 'solid', dashedValue: [5, 4] } },
        ...(grab ? [handle({ x: 0, y: y - grab, width, height: grab * 2 }), handle(labelBox(labelOf(parts, width), lineY(overlay.id) ?? y))] : []),
      ];
    },
    createYAxisFigures: ({ chart, overlay, bounding, yAxis }) => {
      const { lineY, shared } = priceTags(chart, (price) => yAxis.convertToPixel(price));
      const y = lineY(overlay.id);
      return y === undefined || shared === overlay.id ? [] : [axisTag({ chart, bounding, y, price: overlay.points[0].value, color: overlay.extendData.color })];
    },
  },
  // The labels of those lines. Together, and over all of them: labels that had
  // no room beside each other moved, and one may lie on the line of another.
  {
    name: 'replayLabels',
    totalStep: 2,
    createPointFigures: ({ chart, bounding: { width }, yAxis }) => {
      const { lines, lineY } = priceTags(chart, (price) => yAxis.convertToPixel(price));
      return lines.flatMap(({ id, extendData: { color, parts } }) => {
        const label = labelOf(parts, width);
        const y = lineY(id);
        return [
          { type: 'rect', ignoreEvent: true, attrs: labelBox(label, y), styles: { style: 'fill', color, borderSize: 0, borderRadius: 4 } },
          ...label.texts.map(({ text, x }) => ({
            type: 'text', ignoreEvent: true, attrs: { x, y, text, align: 'left', baseline: 'middle' },
            styles: { ...tag('rgba(0,0,0,0)'), color: ink(color), paddingLeft: 0, paddingRight: 0 },
          })),
        ];
      });
    },
  },
  // Risk and reward areas from the entry on, up to `until` when the trade is
  // over. points: [entry], extendData: { stop, target, up, down, until }
  {
    name: 'replayBox',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, coordinates, bounding, yAxis }) => {
      const { stop, target, up, down, until } = overlay.extendData;
      const { x, y } = coordinates[0];
      // In and out in one candle is still an area to see.
      const end = until ? Math.max(x + chart.getBarSpace().bar, chart.convertToPixel({ timestamp: until }, { paneId: 'candle_pane' }).x) : bounding.width;
      const area = (price, color) => {
        const other = yAxis.convertToPixel(price);
        return { type: 'rect', ignoreEvent: true, attrs: { x, y: Math.min(y, other), width: Math.max(0, end - x), height: Math.abs(other - y) }, styles: { style: 'fill', color, borderSize: 0 } };
      };
      return [
        ...(Number.isFinite(stop) ? [area(stop, down)] : []),
        ...(Number.isFinite(target) ? [area(target, up)] : []),
      ];
    },
  },
  // Yesterday's high, today's range: thin, named, never in the way of the pointer.
  {
    name: 'replayLevel',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, coordinates, bounding, yAxis }) => {
      const { color } = overlay.extendData;
      const { x, y } = coordinates[0];
      const name = levelNames(chart, bounding, yAxis)[overlay.id];
      return [
        { type: 'line', ignoreEvent: true, attrs: across(y, bounding.width, Math.max(0, x)), styles: { color, size: 1, style: 'dashed', dashedValue: [2, 3] } },
        ...(name ? [{
          type: 'text', ignoreEvent: true, attrs: { x: name.x, y: name.under ? y + 2 : y - 2, text: name.text, align: name.align, baseline: name.under ? 'top' : 'bottom' },
          styles: { ...tag('rgba(0,0,0,0)', 10), color, weight: 500, paddingLeft: 0, paddingBottom: 1 },
        }] : []),
      ];
    },
  },
  // A finished trade: arrow in, dot out, and its result.
  {
    name: 'replayTrade',
    totalStep: 3,
    createPointFigures: ({ overlay, coordinates }) => {
      const { color, text, long } = overlay.extendData;
      const [a, b] = coordinates;
      const s = long ? 1 : -1;
      const tip = a.y + 3 * s;
      return [
        { type: 'line', ignoreEvent: true, attrs: { coordinates: [a, b] }, styles: { color, size: 1, style: 'dashed', dashedValue: [3, 3] } },
        { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [{ x: a.x, y: tip }, { x: a.x - 5, y: tip + 8 * s }, { x: a.x + 5, y: tip + 8 * s }] }, styles: { style: 'fill', color } },
        { type: 'circle', ignoreEvent: true, attrs: { x: b.x, y: b.y, r: 3 }, styles: { style: 'fill', color } },
        { type: 'text', ignoreEvent: true, attrs: { x: b.x + 7, y: b.y, text, align: 'left', baseline: 'middle' }, styles: tag(color, 10) },
      ];
    },
  },
  // Where a trade of the journal went in: an arrow at the price, with an edge
  // that keeps it readable on a candle. extendData: { color, edge, long }
  {
    name: 'tradeEntry',
    totalStep: 2,
    createPointFigures: ({ overlay: { extendData: { color, edge, long } }, coordinates: [{ x, y }] }) => {
      const s = long ? 1 : -1;
      return [{
        type: 'polygon',
        ignoreEvent: true,
        attrs: { coordinates: [{ x, y: y + s }, { x: x - 6, y: y + 11 * s }, { x: x + 6, y: y + 11 * s }] },
        styles: { style: 'stroke_fill', color, borderColor: edge, borderSize: 1.5 },
      }];
    },
  },
  // Where it went out, with a line from the way in. points: [in, out], extendData: { color, edge }
  {
    name: 'tradeExit',
    totalStep: 3,
    createPointFigures: ({ overlay: { extendData: { color, edge } }, coordinates: [from, to] }) => [
      { type: 'line', ignoreEvent: true, attrs: { coordinates: [from, to] }, styles: { color, size: 1.5, style: 'dashed', dashedValue: [4, 3] } },
      { type: 'circle', ignoreEvent: true, attrs: { x: to.x, y: to.y, r: 4.5 }, styles: { style: 'stroke_fill', color, borderColor: edge, borderSize: 1.5 } },
    ],
  },
  // Economic news: a pill at the bottom, under the candle it came in, and a line
  // up from the ones that move the market. A full dot is out, a ring is still
  // ahead. extendData.view() → { events, clock, tf, kind, opens, open, reach, colors }
  {
    name: 'replayNews',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, bounding, xAxis }) => {
      const { events, clock, tf, kind, opens, open, reach, colors } = overlay.extendData.view();
      const { width, height } = bounding;
      const { realFrom, realTo } = chart.getVisibleRange();
      const marks = newsMarks({
        events, clock, tf, kind, opens, width,
        from: Math.floor(realFrom),
        to: Math.ceil(realTo),
        x: (i) => xAxis.convertToPixel(i),
        measure: (text) => Math.ceil(textWidth(text, 10, 600)) + 21,
      });
      const top = height - NEWS_ROW;
      return marks.flatMap((m) => {
        const color = m.high ? colors.high : colors.medium;
        const left = Math.round(m.middle - m.width / 2);
        const opened = m.key === open;
        return [
          ...(m.high || opened ? [{
            type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: m.x, y: legendEnd(chart, m.x) }, { x: m.x, y: top }] },
            styles: { color: alpha(color, opened ? 0.9 : 0.4), size: 1, style: 'dashed', dashedValue: [2, 3] },
          }] : []),
          { type: 'rect', ignoreEvent: true, attrs: { x: left, y: top, width: m.width, height: PILL }, styles: { style: 'stroke_fill', color: colors.pill, borderColor: opened ? color : colors.edge, borderSize: 1, borderRadius: PILL / 2 } },
          { type: 'circle', ignoreEvent: true, attrs: { x: left + 8.5, y: top + PILL / 2, r: m.out ? 3 : 2.5 }, styles: { style: m.out ? 'fill' : 'stroke', color, borderColor: color, borderSize: 1.5 } },
          { type: 'text', ignoreEvent: true, attrs: { x: left + 14, y: top + PILL / 2, text: m.text, align: 'left', baseline: 'middle' }, styles: { ...tag('rgba(0,0,0,0)', 10), color: colors.text, paddingLeft: 0, paddingRight: 0 } },
          { type: 'rect', mark: { ...m, top, height: PILL }, attrs: { x: m.middle - Math.max(24, m.width) / 2 - 1, y: top - reach, width: Math.max(24, m.width) + 2, height: NEWS_ROW + reach }, styles: { style: 'fill', color: 'rgba(0,0,0,0)', borderSize: 0 } },
        ];
      });
    },
  },
];

let registered = false;

/** Safe to call for every chart: it registers once. */
export function registerReplayParts() {
  if (registered) return;
  registered = true;
  // Two things the text of KLineChart cannot do. A color that follows the tag it
  // is on: the user picks the colors of the candles, and white ones need dark
  // numbers. And a tag as wide as the axis it is on, for the crosshair.
  const Text = getFigureClass('text');
  registerFigure({
    name: 'text',
    checkEventOn: utils.checkCoordinateOnText,
    draw: (ctx, attrs, styles) => new Text({
      name: 'text',
      attrs: styles.wide ? { ...attrs, width: ctx.canvas.width / ctx.getTransform().a } : attrs,
      styles: styles.color === INK ? { ...styles, color: ink(styles.backgroundColor) } : styles,
    }).draw(ctx),
  });
  TEMPLATES.forEach(registerIndicator);
  registerDrawings();
  for (const overlay of [...OVERLAYS, ...AXIS_OVERLAYS]) {
    registerOverlay({ needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, ...overlay });
  }
}
