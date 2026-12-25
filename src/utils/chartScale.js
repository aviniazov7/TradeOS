// Where prices and their labels go on a chart. Shared by the replay and by the
// picture of a saved trade.

/**
 * Lowest and highest price a chart shows: its candles, the lines of a trade,
 * and indicators. Whatever is too far away is left out, so an average from a
 * higher timeframe or a distant target does not flatten the candles.
 */
export function priceRange(candles, { lines = [], values = [] } = {}) {
  let high = -Infinity;
  let low = Infinity;
  for (const c of candles) {
    if (c.h > high) high = c.h;
    if (c.l < low) low = c.l;
  }
  if (high < low) return null;
  const size = Math.max(high - low, high * 0.0005);
  let [from, to] = [low, high];
  const stretch = (prices, reach) => {
    for (const p of prices) {
      if (p > to && p <= high + reach) to = p;
      if (p < from && p >= low - reach) from = p;
    }
  };
  stretch(lines, size * 2);
  stretch(values, size * 0.4);
  return { from, to };
}

/** Move labels apart so none covers another, keeping their order. */
export function spreadLabels(ys, gap = 19) {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const out = [...ys];
  // Labels that touch become one group, centred on where its members wanted to be.
  const groups = [];
  for (const i of order) {
    let group = { items: [i], center: ys[i] };
    for (let last = groups[groups.length - 1]; last && group.center - last.center < ((group.items.length + last.items.length) * gap) / 2; last = groups[groups.length - 1]) {
      groups.pop();
      const items = [...last.items, ...group.items];
      group = { items, center: items.reduce((sum, k) => sum + ys[k], 0) / items.length };
    }
    groups.push(group);
  }
  for (const { items, center } of groups) items.forEach((i, at) => { out[i] = center + (at - (items.length - 1) / 2) * gap; });
  return out;
}

/** Round prices to write on the axis, about `count` of them between low and high. */
export function priceTicks(low, high, count = 5) {
  const rough = (high - low) / count;
  if (!(rough > 0)) return [];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5].map((n) => n * power).find((n) => n >= rough) ?? 10 * power;
  const ticks = [];
  for (let n = Math.ceil(low / step); n * step <= high; n += 1) ticks.push(n * step);
  return ticks;
}

/** The rounder ones among the prices of an axis: 49,000 between 48,800 and 49,200. */
export function roundPrices(prices) {
  const step = Math.min(...prices.slice(1).map((price, i) => Math.abs(price - prices[i])));
  if (!(step > 0 && step < Infinity)) return [];
  const round = 10 ** Math.ceil(Math.log10(step * 4) - 1e-9);
  return prices.filter((price) => Math.abs(price / round - Math.round(price / round)) < 1e-6);
}
