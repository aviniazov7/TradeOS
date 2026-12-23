// The picture of a saved replay trade: its candles, where it went in and out,
// and its stop and target. Plain numbers for an SVG, so the trade window does
// not load the chart library.

import { priceRange, priceTicks, spreadLabels } from './chartScale';
import { readTradeNews } from './econNews';
import { newsMarks } from './newsMarks';
import { TF_MS, resolveReplayMarket } from './replayMarket';
import { unpackCandles } from './replaySnapshot';

const AXIS = 76; // prices, on the right
const FOOT = 22; // dates, below
const LABEL_GAP = 18;
const TIME_GAP = 130;
const PILL = 16; // the height of the name of a news release, under its candle
// About how wide a name is there: no page is needed to measure it.
const nameWidth = (text) => [...text].reduce((sum, c) => sum + (/[A-Z+]/.test(c) ? 7.3 : /[Iil1 ]/.test(c) ? 3.2 : 6), 0);

const isPrice = (v) => Number.isFinite(v) && v > 0;

/**
 * @param trade   a record made by replayTradeRecord
 * @returns null when no chart was saved with it, else
 *   { tf, decimals, plot: { width, height }, candles, risk, reward, lines, entry, exits, news, ticks, times }
 */
export function tradeChartLayout(trade, { width, height }) {
  const saved = unpackCandles(trade?.chart);
  if (!saved || !isPrice(trade.entryPrice)) return null;
  const { candles, tf, decimals } = saved;
  const exits = (trade.exits?.length ? trade.exits : [{ price: trade.exitPrice, date: trade.exitDate }]).filter((x) => isPrice(x.price));

  const lines = [
    { id: 'target', tone: 'profit', price: trade.takeProfit },
    { id: 'entry', tone: 'accent', price: trade.entryPrice },
    { id: 'stop', tone: 'loss', price: trade.stopLoss },
  ].filter((l) => isPrice(l.price));
  const range = priceRange(candles, { lines: [...lines, ...exits].map((l) => l.price) });
  const pad = (range.to - range.from || range.to * 0.001) * 0.07;
  const [low, high] = [range.from - pad, range.to + pad];

  const plot = { width: width - AXIS, height: height - FOOT };
  const step = plot.width / (candles.length + 2);
  const x = (i) => (i + 0.5) * step;
  const news = newsMarks({
    events: readTradeNews(trade), clock: Infinity, tf, kind: resolveReplayMarket(trade.pair)?.kind,
    opens: { count: candles.length, at: (i) => candles[i].t }, from: 0, to: candles.length - 1,
    x, measure: (text) => Math.ceil(nameWidth(text)) + 22,
  });
  // The candles leave room for the names below them.
  const floor = plot.height - (news.length ? PILL + 8 : 0);
  const y = (price) => ((high - price) / (high - low)) * floor;
  // The candle a moment falls in. The exit can be the very end of the last one.
  const indexAt = (when) => {
    const at = new Date(when).getTime();
    const i = candles.findIndex((c) => c.t + TF_MS[tf] > at);
    return i < 0 ? candles.length - 1 : i;
  };

  const first = x(indexAt(trade.date)) - step / 2;
  const last = Math.max(first + step, x(indexAt(trade.exitDate)) + step / 2);
  const area = (price) => ({ x: first, width: last - first, y: Math.min(y(price), y(trade.entryPrice)), height: Math.abs(y(price) - y(trade.entryPrice)) });
  const inside = lines.filter((l) => l.price >= low && l.price <= high);
  const labels = spreadLabels(inside.map((l) => y(l.price)), LABEL_GAP);

  const every = Math.max(1, Math.ceil((candles.length * TIME_GAP) / plot.width));
  return {
    tf,
    decimals,
    plot,
    candles: candles.map((c, i) => ({
      x: x(i),
      width: Math.max(1, step * 0.68),
      up: c.c >= c.o,
      high: y(c.h),
      low: y(c.l),
      top: y(Math.max(c.o, c.c)),
      height: Math.max(1, Math.abs(y(c.o) - y(c.c))),
    })),
    risk: isPrice(trade.stopLoss) && trade.stopLoss >= low && trade.stopLoss <= high ? area(trade.stopLoss) : null,
    reward: isPrice(trade.takeProfit) ? area(Math.min(high, Math.max(low, trade.takeProfit))) : null,
    lines: inside.map((l, i) => ({ ...l, y: y(l.price), labelY: labels[i] })),
    entry: { x: x(indexAt(trade.date)), y: y(trade.entryPrice), up: trade.direction !== 'short' },
    exits: exits.map((e) => ({ x: x(indexAt(e.date)), y: y(Math.min(high, Math.max(low, e.price))) })),
    news: news.map((n) => ({ ...n, left: Math.max(2, Math.min(plot.width - n.width - 2, n.x - n.width / 2)), top: floor + 4, height: PILL })),
    ticks: priceTicks(low, high).map((price) => ({ price, y: y(price) })).filter((t) => labels.every((l) => Math.abs(l - t.y) > LABEL_GAP * 0.7)),
    times: candles.map((c, i) => ({ t: c.t, x: x(i) })).filter((_, i) => i % every === Math.floor(every / 2)),
  };
}
