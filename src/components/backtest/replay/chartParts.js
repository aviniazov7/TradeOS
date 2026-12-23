// What the replay adds to KLineChart: Hebrew words, dd/mm dates, indicators
// with TradingView's numbers, and the lines of a trade.

import { getFigureClass, registerFigure, registerIndicator, registerLocale, registerOverlay, utils } from 'klinecharts';
import { spreadLabels } from '../../../utils/chartScale';
import { newsMarks } from '../../../utils/newsMarks';
import { atr, bollinger, ema, higherEma, macd, rsi, sma, stochastic, vwap } from '../../../utils/replayIndicators';
import { tradingDate } from '../../../utils/replayMarket';
import { registerDrawings } from './chartDrawings';
import { FONT, INK, NARROW, alpha, ink, priceText } from './chartTheme';

const two = (n) => String(n).padStart(2, '0');

/** dd/mm/yyyy on the axes. A daily candle is named by its trading day. */
export function chartDate(timestamp, template, tf, kind) {
  const daily = tf === '1D' || tf === '1W';
  const d = daily ? tradingDate(timestamp, kind) : new Date(timestamp);
  const [day, month, year] = daily
    ? [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()]
    : [d.getDate(), d.getMonth() + 1, d.getFullYear()];
  switch (template) {
    case 'YYYY': return String(year);
    case 'YYYY-MM': return `${two(month)}/${year}`;
    case 'MM-DD': return `${two(day)}/${two(month)}`;
    case 'HH:mm': return `${two(d.getHours())}:${two(d.getMinutes())}`;
    case 'YYYY-MM-DD': return `${two(day)}/${two(month)}/${year}`;
    default: return `${two(day)}/${two(month)}/${year} ${two(d.getHours())}:${two(d.getMinutes())}`;
  }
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

const ROW = 19; // px of a row of numbers at the top of a chart

/** The height in px of the candle's own numbers. On a small chart they break into more rows, 17px each. */
function candleRows(chart, width) {
  const list = chart.getDataList();
  const candle = list[list.length - 1];
  if (width >= NARROW || !candle) return ROW;
  let rows = 1;
  let x = 0;
  for (const [letter, price] of [['O', candle.open], ['H', candle.high], ['L', candle.low], ['C', candle.close]]) {
    const size = 6 + utils.calcTextWidth(`${letter} ${priceText(price, chart.getSymbol()?.pricePrecision)}`, 11, 'normal', FONT);
    if (x + size > width - 8) { rows += 1; x = 0; }
    x += size;
  }
  return ROW + (rows - 1) * 17;
}

const PILL = 16; // px, the height of a news mark
const NEWS_ROW = PILL + 4;
/** How much of the bottom of a chart its news marks take. */
const newsRow = (chart) => (chart.getOverlays({ groupId: 'news' }).length ? NEWS_ROW : 0);

// A line above or below what the pane shows: its name and price at the edge,
// with an arrow, so it does not look as if it was never added. A narrow chart
// has room for the arrow alone, next to the row with the name.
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
  const narrow = width < NARROW;
  const arrow = side < 0 ? '▲' : '▼';
  const name = `${indicator.shortName.trim()} ${indicator.calcParams[0] ?? ''}`.trim();
  const floor = height - 4 - newsRow(chart);
  ctx.save();
  ctx.font = `500 10px ${FONT}`;
  ctx.fillStyle = indicator.styles?.lines?.[0]?.color || '#8e8e93';
  ctx.textAlign = 'right';
  ctx.textBaseline = side < 0 ? 'top' : 'bottom';
  if (narrow) ctx.fillText(arrow, width - 6 - (side < 0 ? 0 : before * 12), side < 0 ? 8 + candleRows(chart, width) + place * ROW : floor);
  else ctx.fillText(`${arrow} ${name}  ${priceText(valueOf(indicator), chart.getSymbol()?.pricePrecision)}`, width - 6, side < 0 ? 4 + before * 14 : floor - before * 14);
  ctx.restore();
  return false;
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
    name: 'replay_vol', shortName: 'נפח', series: 'volume', shouldFormatBigNumber: true, precision: 0, minValue: 0,
    figures: [{ key: 'volume', title: '', type: 'bar', baseValue: 0, styles: barColor(({ current }) => current?.up) }],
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

// Where the label of one trade line goes, next to those of the others.
function labelY(chart, overlay, yAxis) {
  const lines = chart.getOverlays({ groupId: overlay.groupId }).filter((o) => o.name === overlay.name);
  const ys = spreadLabels(lines.map((o) => yAxis.convertToPixel(o.points[0].value)));
  return ys[lines.findIndex((o) => o.id === overlay.id)];
}

// The candle's numbers, and a row for each indicator, are written in the top
// left corner. Where they end (px), for something that begins at `x`.
const numbersEnd = (chart, x, width) => (x < 300 ? candleRows(chart, width) + ROW * chart.getIndicators({ paneId: 'candle_pane' }).length : 0);

/**
 * Where the name of each level goes: at the beginning of its line, on the side
 * with no candles of that day. When there is no room there, or another name is
 * there already, at the end of the line, and then on its other side.
 * @returns { [id]: { text, x, align, under } } for the levels whose name has a place
 */
function levelNames(chart, { width, height }) {
  const names = {};
  const taken = [];
  const floor = height - newsRow(chart);
  const free = (a) => taken.every((b) => a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom);
  for (const { id, points: [point], extendData } of chart.getOverlays({ groupId: 'levels' })) {
    const [at] = chart.convertToPixel([point], { paneId: 'candle_pane' });
    const from = Math.max(0, at.x);
    const ceiling = numbersEnd(chart, from, width);
    if (at.y < ceiling) continue;
    const text = width < NARROW ? extendData.text : `${extendData.text} · ${priceText(point.value, chart.getSymbol()?.pricePrecision)}`;
    const long = utils.calcTextWidth(text, 10, 500, FONT);
    const low = Boolean(extendData.low);
    // A day that has just begun has no room to its right.
    const ends = width - from > 150 ? ['left', 'right'] : ['right'];
    const place = [low, !low].flatMap((under) => ends.map((align) => {
      const left = align === 'left' ? from + 4 : width - 4 - long;
      const top = under ? at.y + 2 : at.y - 15;
      return { align, under, left, right: left + long, top, bottom: top + 13 };
    })).find((p) => p.top >= ceiling && p.bottom < floor && free(p));
    if (!place) continue;
    taken.push(place);
    names[id] = { text, x: place[place.align], align: place.align, under: place.under };
  }
  return names;
}

const across = (y, width, from = 0) => ({ coordinates: [{ x: from, y }, { x: width, y }] });

const OVERLAYS = [
  // One price of a trade: entry, stop or target. `grab` is the reach of the
  // pointer around a line that can be dragged.
  {
    name: 'replayLine',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, coordinates, bounding, yAxis }) => {
      const { color, text, dashed, grab } = overlay.extendData;
      const { y } = coordinates[0];
      return [
        { type: 'line', ignoreEvent: true, attrs: across(y, bounding.width), styles: { color, size: 1, style: dashed ? 'dashed' : 'solid', dashedValue: [5, 4] } },
        ...(grab ? [{ type: 'rect', attrs: { x: 0, y: y - grab, width: bounding.width, height: grab * 2 }, styles: { style: 'fill', color: 'rgba(0,0,0,0)', borderSize: 0 } }] : []),
        { type: 'text', ignoreEvent: !grab, attrs: { x: bounding.width - 6, y: labelY(chart, overlay, yAxis) ?? y, text, align: 'right', baseline: 'middle' }, styles: tag(color) },
      ];
    },
    createYAxisFigures: ({ chart, overlay, coordinates, yAxis }) => {
      const price = overlay.points[0]?.value;
      if (!Number.isFinite(price)) return [];
      return [{
        type: 'text',
        ignoreEvent: true,
        attrs: { x: 0, y: labelY(chart, overlay, yAxis) ?? coordinates[0].y, text: priceText(price, chart.getSymbol()?.pricePrecision), align: 'left', baseline: 'middle' },
        styles: { ...tag(overlay.extendData.color), borderRadius: 2, paddingLeft: 4, paddingRight: 4 },
      }];
    },
  },
  // Risk and reward areas from the entry on. points: [entry], extendData: { stop, target, up, down }
  {
    name: 'replayBox',
    totalStep: 2,
    createPointFigures: ({ overlay, coordinates, bounding, yAxis }) => {
      const { stop, target, up, down } = overlay.extendData;
      const { x, y } = coordinates[0];
      const area = (price, color) => {
        const other = yAxis.convertToPixel(price);
        return { type: 'rect', ignoreEvent: true, attrs: { x, y: Math.min(y, other), width: Math.max(0, bounding.width - x), height: Math.abs(other - y) }, styles: { style: 'fill', color, borderSize: 0 } };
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
    createPointFigures: ({ chart, overlay, coordinates, bounding }) => {
      const { color } = overlay.extendData;
      const { x, y } = coordinates[0];
      const name = levelNames(chart, bounding)[overlay.id];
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
  // Economic news: a pill at the bottom, under the candle it came in, and a line
  // up from the ones that move the market. A full dot is out, a ring is still
  // ahead. extendData.view() → { events, clock, tf, kind, ahead, open, reach, colors }
  {
    name: 'replayNews',
    totalStep: 2,
    createPointFigures: ({ chart, overlay, bounding, xAxis }) => {
      const { events, clock, tf, kind, ahead, open, reach, colors } = overlay.extendData.view();
      const { width, height } = bounding;
      const list = chart.getDataList();
      const { realFrom, realTo } = chart.getVisibleRange();
      const pad = Math.ceil(160 / chart.getBarSpace().bar); // a pill may begin outside of the chart
      const marks = newsMarks({
        events, clock, tf, kind,
        opens: { count: list.length + ahead.length, at: (i) => (i < list.length ? list[i].timestamp : ahead[i - list.length]) },
        from: Math.floor(realFrom) - pad,
        to: Math.ceil(realTo) + pad,
        x: (i) => xAxis.convertToPixel(i),
        measure: (text) => Math.ceil(utils.calcTextWidth(text, 10, 600, FONT)) + 21,
      });
      const top = height - NEWS_ROW;
      return marks.filter((m) => Math.abs(m.x - width / 2) < (width + m.width) / 2).flatMap((m) => {
        const color = m.high ? colors.high : colors.medium;
        const left = Math.round(m.x - m.width / 2);
        const opened = m.key === open;
        return [
          ...(m.high || opened ? [{
            type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: m.x, y: numbersEnd(chart, m.x, width) }, { x: m.x, y: top }] },
            styles: { color: alpha(color, opened ? 0.9 : 0.4), size: 1, style: 'dashed', dashedValue: [2, 3] },
          }] : []),
          { type: 'rect', ignoreEvent: true, attrs: { x: left, y: top, width: m.width, height: PILL }, styles: { style: 'stroke_fill', color: colors.pill, borderColor: opened ? color : colors.edge, borderSize: 1, borderRadius: PILL / 2 } },
          { type: 'circle', ignoreEvent: true, attrs: { x: left + 8.5, y: top + PILL / 2, r: m.out ? 3 : 2.5 }, styles: { style: m.out ? 'fill' : 'stroke', color, borderColor: color, borderSize: 1.5 } },
          { type: 'text', ignoreEvent: true, attrs: { x: left + 14, y: top + PILL / 2, text: m.text, align: 'left', baseline: 'middle' }, styles: { ...tag('rgba(0,0,0,0)', 10), color: colors.text, paddingLeft: 0, paddingRight: 0 } },
          { type: 'rect', mark: { ...m, top, height: PILL }, attrs: { x: m.x - Math.max(24, m.width) / 2 - 1, y: top - reach, width: Math.max(24, m.width) + 2, height: NEWS_ROW + reach }, styles: { style: 'fill', color: 'rgba(0,0,0,0)', borderSize: 0 } },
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
  registerLocale('he', {
    time: '', open: 'O ', high: 'H ', low: 'L ', close: 'C ', volume: 'V ', change: '', turnover: '',
    second: 'שנייה', minute: 'דקות', hour: 'שעות', day: 'יום', week: 'שבוע', month: 'חודש', year: 'שנה',
  });
  // KLineChart writes the last price in one color, whatever the candle's. This
  // adds a color that follows the tag the text is on.
  const Text = getFigureClass('text');
  registerFigure({
    name: 'text',
    checkEventOn: utils.checkCoordinateOnText,
    draw: (ctx, attrs, styles) => new Text({ name: 'text', attrs, styles: styles.color === INK ? { ...styles, color: ink(styles.backgroundColor) } : styles }).draw(ctx),
  });
  TEMPLATES.forEach(registerIndicator);
  registerDrawings();
  for (const overlay of OVERLAYS) {
    registerOverlay({ needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, ...overlay });
  }
}
