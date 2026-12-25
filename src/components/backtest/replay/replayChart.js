// One chart pane of the replay, with no React in it: candles up to the
// replay's clock, indicators, the lines of the trade, levels, news and drawings.

import { dispose, init } from 'klinecharts';
import { priceRange, roundPrices } from '../../../utils/chartScale';
import { newsOnTimeframe } from '../../../utils/econNews';
import { firstOpen } from '../../../utils/newsMarks';
import { TF_MS, nextCandles } from '../../../utils/replayMarket';
import { indicatorType } from '../../../utils/replayPrefs';
import { timeTicks } from '../../../utils/timeTicks';
import { hideLastPrice, priceTags, textWidth } from './chartAxes';
import { createEndButton, createLegend, createWatermark, setLegendSize } from './chartLegend';
import { chartDate, registerReplayParts } from './chartParts';
import { alpha, chartStyles, priceText, readChartColors } from './chartTheme';

const CANDLES = 'candle_pane';
const PERIOD = {
  '1m': { type: 'minute', span: 1 }, '5m': { type: 'minute', span: 5 }, '15m': { type: 'minute', span: 15 }, '30m': { type: 'minute', span: 30 },
  '1H': { type: 'hour', span: 1 }, '2H': { type: 'hour', span: 2 }, '4H': { type: 'hour', span: 4 },
  '1D': { type: 'day', span: 1 }, '1W': { type: 'week', span: 1 },
};
const SECOND_LINE = '#f59e0b';
const AHEAD = 120; // candles after the last one that have a place on the chart: for dates, and news that are still ahead
const TAG_REACH = 16; // closer to the middle of a price tag than this (px), a number of the axis is partly under it

const stripOf = (key) => `strip:${key}`;
const toBar = (c) => ({ timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c, ...(c.v == null ? {} : { volume: c.v }) });

/** What an indicator looks like on a pane of `tf`, or null when it has nothing to show there. */
export function indicatorOnPane(item, tf) {
  const type = indicatorType(item.id);
  // A lower timeframe has no meaning on this pane.
  if (!type || TF_MS[item.tf] < TF_MS[tf]) return null;
  const higher = item.id === 'hema' && item.tf !== tf;
  return {
    ...item,
    main: Boolean(type.main),
    // On its own timeframe it is a plain EMA.
    name: `replay_${item.id === 'hema' && !higher ? 'ema' : item.id}`,
    label: item.id === 'vol' ? 'נפח' : [type.name, ...(higher ? [item.tf] : []), ...item.params].join(' '),
  };
}

function indicatorLines({ id, color }) {
  const solid = (c, size = 1.5) => ({ style: 'solid', smooth: false, size, dashedValue: [2, 2], color: c });
  if (id === 'boll') return [solid(color, 1), solid(alpha(color, 0.6), 1), solid(color, 1)];
  if (id === 'macd' || id === 'stoch') return [solid(color), solid(SECOND_LINE, 1)];
  return [solid(color || SECOND_LINE)];
}

// The numbers of an indicator that are written in the corner, in the order of its lines.
const NUMBERS = { boll: ['upper', 'middle', 'lower'], macd: ['macd', 'signal'], stoch: ['k', 'd'], vol: ['volume'] };
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
function numberText(id, value, digits) {
  if (id === 'vol') return compact.format(value);
  if (id === 'rsi' || id === 'stoch') return value.toFixed(1);
  return priceText(value, id === 'macd' ? Math.max(2, digits) : digits);
}

/**
 * @param replay   from createReplay, already prepared, or the prices of a journal trade from createTradeFeed
 * @param over     the chart is about a trade that is over: no price of now, and a way back to the trade
 * @param brief    for a small chart: its corner has numbers only for the candle under the pointer
 * @param reach    how close the pointer must be to a line to drag it (px)
 * @param on       { line(id, price, final), drawn(drawing), moved(drawing), select(id | null), remove(id),
 *                   hover({ at, price } | null) the candle the pointer is on, and its price unless it is on a strip,
 *                   indicator(key, 'edit' | 'remove') a button beside its numbers,
 *                   news({ key, events, x, top, bottom } | null, pressed) with the place of the mark in the window }
 */
export function createReplayChart(dom, { replay, timeframe, look, reach = 7, on = {}, over = false, brief = false }) {
  registerReplayParts();
  const { kind, symbol } = replay.market;
  const digits = replay.state().decimals ?? 2;
  let tf = timeframe;
  let choice = look;
  let quiet = brief;
  let colors = readChartColors(look);
  let push = null;
  let generation = 0;
  let disposed = false;
  let progress = null;
  const shown = new Map(); // indicator key → its last settings
  const layers = { trade: { lines: [], box: null }, levels: [], trades: [], news: [] };
  let drawings = [];
  let room = {};

  // KLineChart counts the time of what is still ahead by the clock alone, over
  // nights and weekends too. `opens` knows when each candle really opens.
  function openAt(timestamp) {
    const list = chart.getDataList();
    const last = list[list.length - 1]?.timestamp;
    return timestamp > last ? opens().at(list.length - 1 + Math.round((timestamp - last) / TF_MS[tf])) ?? timestamp : timestamp;
  }
  const chart = init(dom, {
    hotkey: { enabled: false },
    styles: chartStyles(colors, choice),
    // 0.0000123 stays as it is. The default folds the zeros.
    decimalFold: { threshold: 30 },
    formatter: { formatDate: ({ timestamp }) => chartDate(openAt(timestamp), tf, kind) },
  });
  dom.style.background = colors.background;

  chart.setSymbol({ ticker: symbol, pricePrecision: digits, volumePrecision: 0 });
  chart.setPeriod(PERIOD[tf]);
  // Room beside the last candle for the labels of a trade.
  const labels = dom.clientWidth < 500 ? 88 : 110;
  chart.setOffsetRightDistance(labels);
  if (over) hideLastPrice(chart);
  chart.setBarSpace(dom.clientWidth < 500 ? 6 : 8);

  /** When every candle opens, with the next ones after the last. */
  let ahead = {};
  function opens() {
    const list = chart.getDataList();
    const last = list[list.length - 1]?.timestamp;
    if (ahead.last !== last || ahead.tf !== tf) ahead = { last, tf, list: last === undefined ? [] : nextCandles(last, tf, kind, AHEAD) };
    return { count: list.length + ahead.list.length, at: (i) => (i < list.length ? list[i]?.timestamp : ahead.list[i - list.length]) };
  }

  // ── The axes ────────────────────────────────────────────────────────────

  // Round prices and new days are bold, so replayBold writes them. The axis
  // itself knows one weight for all.
  const bold = { prices: [], times: [] };

  // The price axis follows the candles. See priceRange.
  let fit = [];
  let dragging = false;
  chart.overrideYAxis({
    paneId: CANDLES,
    createRange: ({ defaultRange }) => {
      const { from, to } = chart.getVisibleRange();
      const values = [];
      for (const { figures, result } of chart.getIndicators({ paneId: CANDLES })) {
        for (let i = from; i < to; i += 1) {
          for (const { key } of figures) if (Number.isFinite(result[i]?.[key])) values.push(result[i][key]);
        }
      }
      const candles = chart.getDataList().slice(from, to).map((k) => ({ h: k.high, l: k.low }));
      const range = priceRange(candles, { lines: fit, values });
      if (!range) return defaultRange;
      const size = range.to - range.from;
      return { ...range, range: size, realFrom: range.from, realTo: range.to, realRange: size, displayFrom: range.from, displayTo: range.to, displayRange: size };
    },
    // The numbers of the axis make way for the tags of the last price and of
    // the trade. Half a number next to a tag cannot be read.
    createTicks: ({ range, bounding, defaultTicks }) => {
      const { ys } = priceTags(chart, (price) => (1 - (price - range.realFrom) / range.realRange) * bounding.height);
      const round = roundPrices(defaultTicks.map((t) => Number(t.value)));
      const free = defaultTicks.filter(({ coord }) => ys.every((y) => Math.abs(coord - y) >= TAG_REACH));
      bold.prices = free.filter((t) => round.includes(Number(t.value)));
      return free.map((t) => (bold.prices.includes(t) ? { ...t, text: '' } : t));
    },
  });
  // KLineChart makes the numbers again when the range changes. A new price does
  // not always change it. Asked through the time axis: a word to the price axis
  // itself would undo a scale that was pulled by hand.
  const refreshAxis = () => chart.overrideXAxis({});
  // Pulled by hand, the scale stays so until a double click on it.
  const scale = () => chart.getYAxes({ paneId: CANDLES })[0];
  const fitScale = () => chart.overrideYAxis({ paneId: CANDLES });
  /** The price of now is above or below what the chart shows. */
  function offScale() {
    const { realFrom, realTo } = scale().getRange();
    const { price } = replay.state();
    return price !== null && (price < realFrom || price > realTo);
  }

  let times = {};
  chart.overrideXAxis({
    createTicks: ({ bounding: { width } }) => {
      const all = opens();
      const barSpace = chart.getBarSpace().bar;
      const key = [tf, barSpace, all.count, all.at(0), ahead.last].join();
      if (key !== times.key) times = { key, ticks: timeTicks({ opens: all, tf, kind, barSpace }) };
      const { realFrom, realTo } = chart.getVisibleRange();
      const ticks = [];
      for (const { index, text, strong } of times.ticks) {
        if (index < realFrom || index > realTo) continue;
        const coord = chart.convertToPixel({ dataIndex: index }).x;
        const half = textWidth(text, 11, strong ? 700 : 'normal') / 2 + 2;
        // A date that is cut at the edge of the chart is another date.
        if (coord >= half && coord <= width - half) ticks.push({ coord, value: all.at(index), text, strong });
      }
      bold.times = ticks.filter((t) => t.strong);
      return ticks.map((t) => (t.strong ? { ...t, text: '' } : t));
    },
  });

  chart.setDataLoader({
    getBars({ type, timestamp, callback }) {
      if (type === 'init') {
        generation += 1;
        const bars = replay.candles(tf).map(toBar);
        callback(bars, { forward: bars.length > 0, backward: bars.length > 0 && Boolean(replay.loadNewer) });
        return;
      }
      // KLineChart calls the older side "forward", and the newer one "backward".
      const load = { forward: replay.loadOlder, backward: replay.loadNewer }[type];
      if (!load) { callback([], false); return; }
      const mine = generation;
      load(tf, timestamp)
        .then(({ candles, more }) => ({ bars: candles.map(toBar), more }))
        // Try again the next time the user reaches the edge.
        .catch(() => ({ bars: [], more: true }))
        .then(({ bars, more }) => {
          if (!disposed && mine === generation) callback(bars, { forward: false, backward: false, [type]: more });
        });
    },
    subscribeBar({ callback }) { push = callback; },
    unsubscribeBar() { push = null; },
  });

  // ── Lines, levels, drawings ─────────────────────────────────────────────

  // Creates, updates and removes the overlays of one group, so an overlay that
  // is being dragged is never replaced under the pointer.
  function sync(groupId, wanted) {
    const ids = new Set(wanted.map((o) => o.id));
    for (const o of chart.getOverlays({ groupId })) if (!ids.has(o.id)) chart.removeOverlay({ id: o.id });
    for (const o of wanted) {
      if (chart.getOverlays({ id: o.id }).length) chart.overrideOverlay(o);
      else chart.createOverlay({ groupId, ...o });
    }
  }
  const tone = (name) => ({ entry: colors.accent, stop: colors.loss, target: colors.profit, profit: colors.profit, loss: colors.loss, flat: colors.soft, today: colors.accent, previous: colors.warning }[name] || name);
  const keep = ({ preventDefault }) => preventDefault?.();

  function drawTrade() {
    const { lines, box } = layers.trade;
    const at = box?.at;
    sync('trade', [
      ...(box ? [{
        id: 'trade:box', name: 'replayBox', lock: true, zLevel: 1, onRightClick: keep,
        points: [{ timestamp: at, value: box.entry }],
        extendData: { stop: box.stop, target: box.target, until: box.until, up: alpha(colors.profit, 0.12), down: alpha(colors.loss, 0.12) },
      }] : []),
      ...lines.map((l) => ({
        id: `trade:${l.id}`,
        name: 'replayLine',
        lock: !l.draggable,
        zLevel: 100,
        fixedZLevel: true,
        // No time: it can only move up and down.
        points: [{ value: l.price }],
        extendData: { color: tone(l.tone), parts: [l.number, l.words].filter(Boolean), dashed: l.dashed, grab: l.draggable ? reach : 0 },
        onRightClick: keep,
        onPressedMoving: ({ overlay }) => { dragging = true; on.line?.(l.id, overlay.points[0].value, false); },
        onPressedMoveEnd: ({ overlay }) => { dragging = false; on.line?.(l.id, overlay.points[0].value, true); },
      })),
      ...(lines.length ? [{ id: 'trade:labels', name: 'replayLabels', lock: true, zLevel: 101, points: [{ value: 0 }] }] : []),
    ]);
    const prices = lines.map((l) => l.price);
    if (prices.join() === fit.join()) return;
    // Make room for the lines, but never move the prices under a dragged one.
    if (!dragging) fit = prices;
    refreshAxis();
  }

  const drawLevels = () => sync('levels', layers.levels.map((l) => ({
    id: `level:${l.id}`, name: 'replayLevel', lock: true, zLevel: 2, onRightClick: keep,
    points: [{ timestamp: l.from, value: l.price }],
    extendData: { color: tone(l.tone), text: l.text, low: l.low },
  })));

  const drawTrades = () => sync('trades', layers.trades.map((t) => ({
    id: `done:${t.id}`, name: 'replayTrade', lock: true, zLevel: 3, onRightClick: keep,
    points: [{ timestamp: t.entryAt, value: t.entry }, { timestamp: t.exitAt, value: t.exit }],
    extendData: { color: tone(t.tone), text: t.text, long: t.long },
  })));

  // The ways in and out of one trade of the journal: { long, entries, exits } with { at, price, tone }.
  let fills = { entries: [], exits: [] };
  const drawFills = () => sync('fills', [
    ...fills.exits.map((e, i) => ({
      id: `fill:out:${i}`, name: 'tradeExit', lock: true, zLevel: 5, onRightClick: keep,
      points: [{ timestamp: fills.entries[0]?.at ?? e.at, value: fills.entries[0]?.price ?? e.price }, { timestamp: e.at, value: e.price }],
      extendData: { color: tone(e.tone), edge: colors.background },
    })),
    ...fills.entries.map((e, i) => ({
      id: `fill:in:${i}`, name: 'tradeEntry', lock: true, zLevel: 6, onRightClick: keep,
      points: [{ timestamp: e.at, value: e.price }],
      extendData: { color: colors.accent, edge: colors.background, long: fills.long },
    })),
  ]);

  let news = { all: [], open: null };
  let pointed = null; // the mark under the pointer
  // Read again on every redraw, so a step forward needs nothing but its candle.
  const newsView = () => ({
    events: layers.news, clock: replay.state().clock, tf, kind, opens: opens(), open: news.open, reach,
    colors: { high: colors.loss, medium: colors.medium, text: colors.text, pill: colors.background, edge: colors.edge },
  });
  function tellNews(mark, pressed) {
    if (!pressed && (mark?.key ?? null) === pointed) return;
    pointed = mark?.key ?? null;
    // The lines of the crosshair would run over the name of the mark.
    if (!pressed) chart.setStyles({ crosshair: { show: !mark } });
    const box = dom.getBoundingClientRect();
    on.news?.(mark && { key: mark.key, events: mark.events, x: box.left + mark.middle, top: box.top + mark.top, bottom: box.top + mark.top + mark.height }, pressed);
  }
  function drawNews() {
    layers.news = newsOnTimeframe(news.all, tf);
    sync('news', layers.news.length ? [{
      id: 'news', name: 'replayNews', lock: true, zLevel: 4, fixedZLevel: true, onRightClick: keep,
      points: [{ value: 0 }], // it finds its own places
      extendData: { view: newsView },
      onMouseMove: ({ figure }) => tellNews(figure?.mark, false),
      onMouseLeave: () => tellNews(null, false),
      onClick: ({ figure }) => { if (figure?.mark) tellNews(figure.mark, true); },
    }] : []);
    makeRoom();
  }

  const savedPoints = (overlay) => overlay.points.map((p) => ({ t: p.timestamp, v: Number(p.value.toFixed(replay.state().decimals ?? 2)) }));
  const handlers = (color) => ({
    extendData: { color, reach },
    onPressedMoveEnd: ({ overlay }) => on.moved?.({ id: overlay.id, name: overlay.name, color, points: savedPoints(overlay) }),
    onSelected: ({ overlay }) => on.select?.(overlay.id),
    onDeselected: () => on.select?.(null),
    onRightClick: ({ overlay, preventDefault }) => { preventDefault?.(); on.remove?.(overlay.id); },
  });

  const drawDrawings = () => sync('drawings', drawings.map((d, i) => ({
    id: d.id, name: d.name, zLevel: 10 + i,
    points: d.points.map((p) => ({ timestamp: p.t, value: p.v })),
    ...handlers(d.color),
  })));

  // ── Indicators ──────────────────────────────────────────────────────────

  function setIndicators(list, hasVolume = true) {
    const wanted = list
      .filter((item) => hasVolume || !indicatorType(item.id)?.volume)
      .map((item) => indicatorOnPane(item, tf))
      .filter(Boolean);
    const keys = new Map(wanted.map((item) => [item.key, item]));
    for (const [key, old] of shown) {
      if (keys.get(key)?.name === old.name) continue;
      chart.removeIndicator({ id: key });
      shown.delete(key);
      strips.delete(key);
    }
    for (const item of wanted) {
      const text = JSON.stringify(item);
      if (shown.get(item.key)?.text === text) continue;
      const settings = {
        id: item.key,
        name: item.name,
        shortName: item.label,
        calcParams: item.params,
        styles: { lines: indicatorLines(item) },
        ...(item.id === 'macd' ? { precision: Math.max(2, digits) } : {}),
        extendData: item.name === 'replay_hema' ? { tf: item.tf, kind, higher: () => replay.candles(item.tf) } : { kind },
      };
      if (shown.has(item.key)) {
        chart.overrideIndicator(settings);
      } else {
        const paneId = item.main ? CANDLES : stripOf(item.key);
        chart.createIndicator({ ...settings, paneId }, item.main);
        if (!item.main) chart.setPaneOptions({ id: paneId, height: Math.min(120, Math.max(60, Math.round(dom.clientHeight * 0.18))), minHeight: 44 });
      }
      shown.set(item.key, { ...item, text });
    }
    makeRoom();
    drawCross();
  }

  // Pixels: room at the top for the words in the corner, but not more than a
  // quarter of the chart, and at the bottom for the volume and the news.
  function makeRoom() {
    // That is for a scale that follows the candles. After a pull it waits for the double click.
    if (!scale().getAutoCalcTickFlag()) return;
    const { height = 0 } = chart.getSize(CANDLES, 'main') || {};
    const volume = [...shown.values()].some((item) => item.id === 'vol');
    const gap = {
      top: Math.max(30, Math.min(legend.height + 8, Math.round(height / 4))),
      bottom: (layers.news.length ? 38 : 22) + (volume ? Math.round(height * 0.08) : 0),
    };
    if (gap.top === room.top && gap.bottom === room.bottom) return;
    room = gap;
    chart.overrideYAxis({ paneId: CANDLES, gap });
  }

  // ── The crosshair, here and on the other charts ─────────────────────────

  let other = null; // { at, price } where the pointer is on another chart
  const indexAt = (t) => { const i = firstOpen(opens(), t + 1) - 1; return i < 0 ? null : i; };

  // KLineChart tells where its crosshair goes, and not that it went away or
  // that the candles moved under it. So it is read when the chart is painted.
  function ownCross() {
    const { x, y, paneId } = chart.getChartStore().getCrosshair();
    return Number.isFinite(x) && typeof paneId === 'string' ? { index: chart.convertFromPixel({ x }, { paneId: CANDLES }).dataIndex, y, paneId } : null;
  }

  const spot = () => {
    const index = other && indexAt(other.at);
    return { index, price: other?.price ?? null, time: index === null ? '' : chartDate(opens().at(index), tf, kind) };
  };
  function drawCross() {
    const strips = [...shown.values()].filter((item) => !item.main).map((item) => stripOf(item.key));
    sync('cross', other ? [CANDLES, ...strips].map((paneId) => ({
      id: `cross:${paneId}`, name: 'replayCross', paneId, lock: true, zLevel: 200, points: [{ value: 0 }],
      extendData: { main: paneId === CANDLES, line: colors.soft, tag: colors.tag, spot },
    })) : []);
  }

  let told = '';
  function tellPlace(cross) {
    const at = cross ? opens().at(cross.index) : undefined;
    const point = at === undefined ? null : {
      at, price: cross.paneId === CANDLES ? Number(chart.convertFromPixel({ y: cross.y }, { paneId: CANDLES }).value.toFixed(digits)) : null,
    };
    const text = point ? `${point.at}:${point.price}` : '';
    if (text === told) return;
    told = text;
    on.hover?.(point);
  }

  // ── The words over the chart ────────────────────────────────────────────

  let legend = { width: 0, height: 0 };
  const pressed = (key, what) => on.indicator?.(key, what);
  const corner = createLegend(chart.getDom(CANDLES, 'main'), pressed);
  const name = createWatermark(chart.getDom(CANDLES, 'main'));
  const end = createEndButton(chart.getDom(CANDLES, 'main'), () => {
    if (offScale() || over) fitScale();
    if (home) show(home);
    else chart.scrollToRealTime();
  }, over ? { icon: 'home', label: 'חזרה לעסקה' } : {});
  const strips = new Map(); // indicator key → the words of its strip

  function rowOf(item, index, up) {
    const result = chart.getIndicators({ id: item.key })[0]?.result[index];
    const lines = indicatorLines(item);
    return {
      key: item.key,
      name: item.label,
      values: (NUMBERS[item.id] || ['value'])
        .map((key, i) => ({ value: result?.[key], color: item.id === 'vol' ? up : lines[i].color }))
        .filter(({ value }) => Number.isFinite(value))
        .map(({ value, color }) => ({ text: numberText(item.id, value, digits), color })),
    };
  }

  /** The first line over the chart: its name, the four prices and the change. Where they do not fit, the prices go under the name, and in a narrow window two by two. */
  function headline(candle, before, color, width) {
    const title = (...words) => ({ text: [symbol, tf, ...words].join(' · '), bold: true });
    if (!candle) return [[title(...(quiet ? [replay.source.label] : []))]];
    const prices = [['O', candle.open], ['H', candle.high], ['L', candle.low], ['C', candle.close]].map(([label, price]) => ({ label, text: priceText(price, digits), color }));
    const change = candle.close - before;
    const sign = change > 0 ? '+' : '';
    const moved = { text: `${sign}${priceText(change, digits)} (${sign}${((change / before) * 100).toFixed(2)}%)`, color };
    const fits = (parts) => textWidth(parts.map(({ label = '', text }) => label + text).join(''), 11, 600) + parts.length * 8 + 30 <= width;
    const line = [title(replay.source.label), ...prices, moved];
    if (fits(line)) return [line];
    if (quiet) return [[title(replay.source.label)], ...(fits(prices) ? [prices] : [prices.slice(0, 2), prices.slice(2)])];
    return [[title(), moved], ...(fits(prices) ? [prices] : [prices.slice(0, 2), prices.slice(2)])];
  }

  /** The numbers of the candle the pointer is on, here or on another chart, or else of the last one. */
  function writeLegend(cross) {
    const { width = 0 } = chart.getSize(CANDLES, 'main') || {};
    const list = chart.getDataList();
    const wanted = cross ? cross.index : other ? indexAt(other.at) : null;
    const index = wanted === null ? list.length - 1 : Math.max(0, Math.min(list.length - 1, wanted));
    const candle = list[index];
    const color = !candle || candle.close === candle.open ? colors.soft : candle.close > candle.open ? colors.up : colors.down;
    // A small chart keeps its corner for the candle under the pointer.
    const lines = headline(quiet && wanted === null ? null : candle, list[index - 1]?.close ?? candle?.open, color, width);
    const look = { color: colors.text, background: alpha(colors.background, 0.65), width };
    const items = [...shown.values()];
    const size = corner.show({ ...look, lines, list: items.filter((item) => item.main).map((item) => rowOf(item, index, color)) });
    for (const item of items.filter((x) => !x.main)) {
      if (!strips.has(item.key)) strips.set(item.key, createLegend(chart.getDom(stripOf(item.key), 'main'), pressed));
      strips.get(item.key).show({ ...look, lines: [], list: [rowOf(item, index, color)] });
    }
    if (!size) return;
    legend = size;
    setLegendSize(chart, size);
    refreshAxis();
  }

  function writeName() {
    const { width = 0, height = 0 } = chart.getSize(CANDLES, 'main') || {};
    name.show({ text: choice.mark === false ? '' : `${symbol}, ${tf}`, color: alpha(colors.text, 0.07), width, height });
  }

  let fitted = '';
  function painted() {
    // KLineChart fits itself to its box on its own.
    const { width, height } = chart.getSize(CANDLES, 'main');
    if (fitted !== `${width}x${height}`) {
      // In a box of another size it is still the whole trade, unless the user went elsewhere.
      const again = home && (!placed || (fitted && placed === place()));
      fitted = `${width}x${height}`;
      writeName();
      if (again) queueMicrotask(() => { if (!disposed) show(home); });
    }
    const cross = ownCross();
    tellPlace(cross);
    writeLegend(cross);
    makeRoom();
    end.show(outOfSight());
  }

  // ── What the chart is about ─────────────────────────────────────────────

  let home = null; // the last thing show() was asked for
  let placed = ''; // where that was, to tell whether the user moved the chart since
  // The candle at the right edge, or how far it is from the last one while new ones come.
  function place() {
    const { realTo } = chart.getVisibleRange();
    return `${chart.getBarSpace().bar}:${over ? opens().at(realTo - 1) : realTo - chart.getDataList().length}`;
  }

  /** The last candle, or a trade that is over, is not on the screen any more. */
  function outOfSight() {
    const { from, to } = chart.getVisibleRange();
    if (!over || !home) return to < chart.getDataList().length || offScale();
    return (indexAt(home.to) ?? 0) < from || (indexAt(home.from) ?? 0) >= to;
  }

  /**
   * Show a trade: the candles from `from` to `to`, or to the last one, as large
   * as the screen allows and with some of the market around them. One that is
   * too long for the screen is shown from where it began, and an open one up to now.
   */
  function show(what) {
    home = what;
    placed = '';
    const { from, to = null } = what;
    const { width = 0 } = chart.getSize(CANDLES, 'main') || {};
    const count = chart.getDataList().length;
    if (!width || !count) return;
    // The labels of the lines are at the right. The candles under them are hard to read.
    const side = Math.min(labels, width / 3);
    const start = Math.min(indexAt(from) ?? 0, count - 1);
    const finish = to === null ? count - 1 : Math.min(indexAt(to) ?? 0, count - 1);
    const bars = finish - start + 1;
    const before = Math.max(8, Math.round(bars / 4));
    const after = to === null ? 0 : Math.max(4, Math.round(bars / 7));
    let space = Math.min(9, (width - side) / (before + bars + after));
    let last = finish + after;
    if (space < 2) {
      space = 6;
      // The way in is a third into the screen.
      if (to !== null) last = start + Math.round(((width - side) / space) * 0.7);
    }
    chart.setBarSpace(space);
    chart.scrollToDataIndex(last + Math.round(side / space));
    placed = place();
  }

  const drawAxes = () => sync('axes', [
    { id: 'axes:paint', name: 'replayPaint', extendData: { painted } },
    { id: 'axes:bold', name: 'replayBold', zLevel: 0, extendData: { color: colors.text, marks: () => bold } },
    ...(over ? [] : [{ id: 'axes:last', name: 'replayLast', zLevel: 99, extendData: { up: colors.up, down: colors.down, flat: colors.soft } }]),
  ].map((o) => ({ lock: true, points: [{ value: 0 }], ...o })));

  function applyLook() {
    colors = readChartColors(choice);
    chart.setStyles(chartStyles(colors, choice));
    dom.style.background = colors.background;
    drawAxes();
    drawTrade();
    drawLevels();
    drawTrades();
    drawFills();
    drawNews();
    drawCross();
    writeName();
  }
  // The site's theme button changes a class on <html>.
  const theme = new MutationObserver(applyLook);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  drawAxes();
  writeName();

  function cancelDrawing() {
    if (!progress) return;
    chart.removeOverlay({ id: progress });
    progress = null;
  }

  /** Wait for the user to click the points of a new drawing. */
  function startDrawing({ id, name, color, magnet }) {
    cancelDrawing();
    progress = id;
    chart.createOverlay({
      id, name, groupId: 'progress', mode: magnet ? 'weak_magnet' : 'normal', modeSensitivity: 10,
      ...handlers(color),
      onDrawEnd: ({ overlay }) => {
        progress = null;
        const points = savedPoints(overlay);
        // Handed over to the shared list, which draws it on every pane.
        queueMicrotask(() => {
          if (disposed) return;
          chart.removeOverlay({ id });
          on.drawn?.({ id, name, color, points });
        });
      },
    });
  }

  return {
    /** The clock moved forward: add what is new. */
    tick() {
      const list = chart.getDataList();
      if (!push || !list.length) { chart.resetData(); return; }
      for (const candle of replay.candles(tf, list[list.length - 1].timestamp)) push(toBar(candle));
      refreshAxis();
    },
    /** The clock jumped: start over from what is visible now. */
    reload() {
      // Another day can be far from where the scale was pulled to.
      if (offScale()) fitScale();
      chart.resetData();
    },
    setTimeframe(next) {
      if (next === tf) return;
      tf = next;
      // What an indicator shows depends on the pane, so they are added again
      // by the setIndicators call that follows.
      for (const key of shown.keys()) chart.removeIndicator({ id: key });
      shown.clear();
      strips.clear();
      chart.setPeriod(PERIOD[tf]);
      drawNews();
      writeName();
    },
    setIndicators,
    setLook(next) { choice = next; applyLook(); },
    setTrade(view) { layers.trade = view; drawTrade(); },
    setLevels(levels) { layers.levels = levels; drawLevels(); },
    setTrades(trades) { layers.trades = trades; drawTrades(); },
    setFills(next) { fills = next; drawFills(); },
    show,
    /** Numbers in the corner all the time, or only for the candle under the pointer. */
    setBrief(next) { quiet = next; refreshAxis(); },
    /** The news of the symbol, and the key of the mark that is open. */
    setNews(all, open = null) { news = { all, open }; drawNews(); },
    setDrawings(list) { drawings = list; drawDrawings(); },
    startDrawing,
    cancelDrawing,
    /** The pointer is on this candle and price of another chart, or on none. */
    showHover(point) {
      // A finger leaves the crosshair where it was.
      if (point && ownCross()) chart.executeAction('onCrosshairChange', undefined);
      other = point;
      drawCross();
    },
    /** The pointer went out of the chart, perhaps straight from a mark. */
    leave() { tellNews(null, false); },
    /** The window can be moved to another place. */
    setMovable(on) { corner.setGrip(on); },
    dispose() {
      disposed = true;
      theme.disconnect();
      dispose(dom);
    },
  };
}
