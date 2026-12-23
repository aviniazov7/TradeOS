// One chart pane of the replay, with no React in it: candles up to the
// replay's clock, indicators, the lines of the trade, levels, news and drawings.

import { dispose, init } from 'klinecharts';
import { priceRange, spreadLabels } from '../../../utils/chartScale';
import { newsOnTimeframe } from '../../../utils/econNews';
import { TF_MS, nextCandles } from '../../../utils/replayMarket';
import { indicatorType } from '../../../utils/replayPrefs';
import { chartDate, registerReplayParts } from './chartParts';
import { NARROW, alpha, chartStyles, readChartColors } from './chartTheme';

const CANDLES = 'candle_pane';
const PERIOD = {
  '1m': { type: 'minute', span: 1 }, '5m': { type: 'minute', span: 5 }, '15m': { type: 'minute', span: 15 }, '30m': { type: 'minute', span: 30 },
  '1H': { type: 'hour', span: 1 }, '2H': { type: 'hour', span: 2 }, '4H': { type: 'hour', span: 4 },
  '1D': { type: 'day', span: 1 }, '1W': { type: 'week', span: 1 },
};
const SECOND_LINE = '#f59e0b';
const NEWS_AHEAD = 120; // candles after the last one, where news that are still ahead can stand
const TAG_REACH = 15; // closer to the middle of a price tag than this (px), a number of the axis is partly under it

const toBar = (c) => ({ timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c, ...(c.v == null ? {} : { volume: c.v }) });

/** What an indicator looks like on a pane of `tf`, or null when it has nothing to show there. */
export function indicatorOnPane(item, tf) {
  const type = indicatorType(item.id);
  if (!type) return null;
  if (item.id !== 'hema') return { ...item, main: Boolean(type.main), name: `replay_${item.id}`, title: undefined };
  // The same timeframe: a plain EMA. A lower one has no meaning on this pane.
  if (TF_MS[item.tf] < TF_MS[tf]) return null;
  if (item.tf === tf) return { ...item, main: true, name: 'replay_ema' };
  return { ...item, main: true, name: 'replay_hema', title: `EMA ${item.tf} ` };
}

function indicatorLines({ id, color }) {
  const solid = (c, size = 1.5) => ({ style: 'solid', smooth: false, size, dashedValue: [2, 2], color: c });
  if (id === 'boll') return [solid(color, 1), solid(alpha(color, 0.6), 1), solid(color, 1)];
  if (id === 'macd' || id === 'stoch') return [solid(color), solid(SECOND_LINE, 1)];
  return [solid(color || SECOND_LINE)];
}

/**
 * @param replay   from createReplay, already prepared
 * @param reach    how close the pointer must be to a line to drag it (px)
 * @param on       { line(id, price, final), drawn(drawing), moved(drawing), select(id | null), remove(id), hover(point | null),
 *                   news({ key, events, x, top, bottom } | null, pressed) with the place of the mark in the window }
 */
export function createReplayChart(dom, { replay, timeframe, look, reach = 7, on = {} }) {
  registerReplayParts();
  const { kind } = replay.market;
  let tf = timeframe;
  let choice = look;
  let colors = readChartColors(look);
  let narrow = dom.clientWidth < NARROW;
  let push = null;
  let generation = 0;
  let disposed = false;
  let progress = null;
  const shown = new Map(); // indicator key → its last settings
  const layers = { trade: { lines: [], box: null }, levels: [], trades: [], news: [] };
  const styles = () => chartStyles(colors, choice, { narrow, levels: layers.levels.length > 0 });
  let drawings = [];
  let room = {};

  const chart = init(dom, {
    locale: 'he',
    hotkey: { enabled: false },
    styles: styles(),
    // 0.0000123 stays as it is. The default folds the zeros.
    decimalFold: { threshold: 30 },
    formatter: { formatDate: ({ timestamp, template }) => chartDate(timestamp, template, tf, kind) },
  });
  dom.style.background = colors.background;

  chart.setSymbol({ ticker: replay.market.symbol, pricePrecision: replay.state().decimals ?? 2, volumePrecision: 0 });
  chart.setPeriod(PERIOD[tf]);
  chart.setOffsetRightDistance(dom.clientWidth < 500 ? 70 : 110);
  chart.setBarSpace(dom.clientWidth < 500 ? 6 : 8);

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
      const pixel = (price) => (1 - (price - range.realFrom) / range.realRange) * bounding.height;
      const tags = [...spreadLabels(layers.trade.lines.map((l) => pixel(l.price))), ...chart.getDataList().slice(-1).map((k) => pixel(k.close))];
      return defaultTicks.filter(({ coord }) => tags.every((y) => Math.abs(coord - y) >= TAG_REACH));
    },
  });
  // KLineChart makes the numbers again when the range changes. A new price does not always change it.
  const refreshAxis = () => chart.overrideYAxis({ paneId: CANDLES });

  chart.setDataLoader({
    getBars({ type, timestamp, callback }) {
      if (type === 'init') {
        generation += 1;
        const bars = replay.candles(tf).map(toBar);
        callback(bars, { forward: bars.length > 0, backward: false });
        return;
      }
      // KLineChart calls the older side "forward".
      if (type !== 'forward') { callback([], false); return; }
      const mine = generation;
      replay.loadOlder(tf, timestamp)
        .then(({ candles, more }) => ({ bars: candles.map(toBar), more }))
        // Try again the next time the user reaches the edge.
        .catch(() => ({ bars: [], more: true }))
        .then(({ bars, more }) => {
          if (!disposed && mine === generation) callback(bars, { forward: more, backward: false });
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
        extendData: { stop: box.stop, target: box.target, up: alpha(colors.profit, 0.12), down: alpha(colors.loss, 0.12) },
      }] : []),
      ...lines.map((l) => ({
        id: `trade:${l.id}`,
        name: 'replayLine',
        lock: !l.draggable,
        zLevel: 100,
        // No time: it can only move up and down.
        points: [{ value: l.price }],
        extendData: { color: tone(l.tone), text: l.text, dashed: l.dashed, grab: l.draggable ? reach : 0 },
        onRightClick: keep,
        onPressedMoving: ({ overlay }) => { dragging = true; on.line?.(l.id, overlay.points[0].value, false); },
        onPressedMoveEnd: ({ overlay }) => { dragging = false; on.line?.(l.id, overlay.points[0].value, true); },
      })),
    ]);
    // Make room for the lines, but never move the prices under a dragged one.
    const prices = lines.map((l) => l.price);
    if (dragging || prices.join() === fit.join()) return;
    fit = prices;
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

  let news = { all: [], open: null };
  let ahead = {};
  let pointed = null; // the mark under the pointer
  // Read again on every redraw, so a step forward needs nothing but its candle.
  function newsView() {
    const list = chart.getDataList();
    const last = list[list.length - 1]?.timestamp;
    if (ahead.last !== last || ahead.tf !== tf) ahead = { last, tf, opens: last === undefined ? [] : nextCandles(last, tf, kind, NEWS_AHEAD) };
    return {
      events: layers.news, clock: replay.state().clock, tf, kind, ahead: ahead.opens, open: news.open, reach,
      colors: { high: colors.loss, medium: colors.medium, text: colors.text, pill: colors.background, edge: colors.edge },
    };
  }
  function tellNews(mark, pressed) {
    if (!pressed && (mark?.key ?? null) === pointed) return;
    pointed = mark?.key ?? null;
    // The lines of the crosshair would run over the name of the mark.
    if (!pressed) chart.setStyles({ crosshair: { show: !mark } });
    const box = dom.getBoundingClientRect();
    on.news?.(mark && { key: mark.key, events: mark.events, x: box.left + mark.x, top: box.top + mark.top, bottom: box.top + mark.top + mark.height }, pressed);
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
    }
    for (const item of wanted) {
      const text = JSON.stringify(item);
      if (shown.get(item.key)?.text === text) continue;
      const settings = {
        id: item.key,
        name: item.name,
        calcParams: item.params,
        styles: { lines: indicatorLines(item) },
        ...(item.title ? { shortName: item.title } : {}),
        extendData: item.name === 'replay_hema' ? { tf: item.tf, kind, higher: () => replay.candles(item.tf) } : { kind },
      };
      if (shown.has(item.key)) {
        chart.overrideIndicator(settings);
      } else {
        const paneId = item.main ? CANDLES : `strip:${item.key}`;
        chart.createIndicator({ ...settings, paneId }, item.main);
        if (!item.main) chart.setPaneOptions({ id: paneId, height: Math.min(120, Math.max(60, Math.round(dom.clientHeight * 0.18))), minHeight: 44 });
      }
      shown.set(item.key, { name: item.name, text, main: item.main });
    }
    makeRoom();
  }

  // Pixels: room for the numbers at the top, which take a second row for
  // indicators that sit on the candles, and for the news at the bottom.
  function makeRoom() {
    const gap = { top: [...shown.values()].some((item) => item.main) ? 64 : 46, bottom: layers.news.length ? 38 : 22 };
    if (gap.top === room.top && gap.bottom === room.bottom) return;
    room = gap;
    chart.overrideYAxis({ paneId: CANDLES, gap });
  }

  function applyLook() {
    colors = readChartColors(choice);
    chart.setStyles(styles());
    dom.style.background = colors.background;
    drawTrade();
    drawLevels();
    drawTrades();
    drawNews();
  }
  // The site's theme button changes a class on <html>.
  const theme = new MutationObserver(applyLook);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const size = new ResizeObserver(() => {
    if (narrow === dom.clientWidth < NARROW) return;
    narrow = !narrow;
    applyLook();
  });
  size.observe(dom);

  chart.subscribeAction('onCrosshairChange', (cross) => {
    if (!on.hover || !Number.isFinite(cross?.x)) return;
    const inCandles = cross.paneId === CANDLES;
    const point = chart.convertFromPixel([{ x: cross.x, y: inCandles ? cross.y : undefined }], { paneId: CANDLES })[0];
    on.hover({ timestamp: point?.timestamp, value: inCandles ? point?.value : null });
  });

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
    reload() { chart.resetData(); },
    setTimeframe(next) {
      if (next === tf) return;
      tf = next;
      // What an indicator shows depends on the pane, so they are added again
      // by the setIndicators call that follows.
      for (const key of shown.keys()) chart.removeIndicator({ id: key });
      shown.clear();
      chart.setPeriod(PERIOD[tf]);
      drawNews();
    },
    setIndicators,
    setLook(next) { choice = next; applyLook(); },
    setTrade(view) { layers.trade = view; drawTrade(); },
    setLevels(levels) {
      const other = !levels.length !== !layers.levels.length;
      layers.levels = levels;
      if (other) chart.setStyles(styles());
      drawLevels();
    },
    setTrades(trades) { layers.trades = trades; drawTrades(); },
    /** The news of the symbol, and the key of the mark that is open. */
    setNews(all, open = null) { news = { all, open }; drawNews(); },
    setDrawings(list) { drawings = list; drawDrawings(); },
    startDrawing,
    cancelDrawing,
    /** Show the crosshair of another pane, or hide it. */
    showHover(point) {
      const at = Number.isFinite(point?.timestamp)
        ? chart.convertToPixel([{ timestamp: point.timestamp, ...(Number.isFinite(point.value) ? { value: point.value } : {}) }], { paneId: CANDLES })[0]
        : null;
      if (!at || !(at.x >= 0 && at.x <= dom.clientWidth)) { chart.executeAction('onCrosshairChange', undefined); return; }
      chart.executeAction('onCrosshairChange', { x: at.x, y: Number.isFinite(at.y) ? at.y : -10, paneId: CANDLES });
    },
    /** The pointer went out of the chart, perhaps straight from a mark. */
    leave() { tellNews(null, false); },
    toEnd() { chart.scrollToRealTime(); },
    dispose() {
      disposed = true;
      theme.disconnect();
      size.disconnect();
      dispose(dom);
    },
  };
}
