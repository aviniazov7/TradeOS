// The prices of a backtest trade that is typed in by hand: the entry, the first
// stop, the target and the exit. They are saved under the same names as in a
// trade of the simulator. All of them are optional.

export const PRICE_FIELDS = [
  { key: 'entryPrice', label: 'כניסה' },
  { key: 'stopLoss', label: 'סטופ' },
  { key: 'takeProfit', label: 'יעד' },
  { key: 'exitPrice', label: 'יציאה' },
];

export const EMPTY_PRICES = Object.fromEntries(PRICE_FIELDS.map(({ key }) => [key, '']));

/** The simulator fills these in by itself, and its chart is drawn by them. */
export const fromSimulator = (trade) => trade?.source === 'replay';

const priceOf = (value) => {
  const n = Number(value);
  return value !== '' && value != null && Number.isFinite(n) && n > 0 ? n : null;
};

/** The prices of a trade or of its form, each a number or null. */
export const readPrices = (trade) => Object.fromEntries(PRICE_FIELDS.map(({ key }) => [key, priceOf(trade?.[key])]));

/** The prices of a saved trade as the text of the form. */
export const pricesToForm = (trade) => Object.fromEntries(PRICE_FIELDS.map(({ key }) => [key, priceOf(trade?.[key]) ?? '']));

/**
 * What to save of the form. A trade without prices gets no new fields, and one
 * whose price was cleared gets null in its place.
 */
export function pricesToSave(form, before) {
  if (fromSimulator(before)) return {};
  return Object.fromEntries(Object.entries(readPrices(form)).filter(([key, value]) => value !== null || priceOf(before?.[key]) !== null));
}

const signOf = (trade) => (trade?.direction === 'short' ? -1 : 1);

/**
 * What the prices say by themselves: { stopDistancePct, rResult }, each a number
 * or null when a price is missing or the stop is not on the losing side.
 */
export function measuredByPrices(trade) {
  const { entryPrice: entry, stopLoss: stop, exitPrice: exit } = readPrices(trade);
  const risk = entry && stop ? (entry - stop) * signOf(trade) : 0;
  if (!(risk > 0)) return { stopDistancePct: null, rResult: null };
  const r = exit ? Number((((exit - entry) * signOf(trade)) / risk).toFixed(2)) : null;
  // No "-0" for an exit a hair under the entry.
  return { stopDistancePct: Number(((risk / entry) * 100).toFixed(3)), rResult: r === null ? null : r || 0 };
}

export const resultOfR = (r) => (r > 0 ? 'win' : r < 0 ? 'loss' : 'breakeven');

const isBlank = (value) => value === '' || value == null;

/**
 * The form after a price or the direction changed. The stop distance and the R
 * follow the prices as long as nobody typed something else in them.
 */
export function followPrices(before, after) {
  const [was, now] = [measuredByPrices(before), measuredByPrices(after)];
  const next = { ...after };
  for (const key of ['stopDistancePct', 'rResult']) {
    const own = !isBlank(before[key]) && Number(before[key]) !== was[key];
    if (own || now[key] === was[key]) continue;
    next[key] = now[key] ?? '';
    if (key === 'rResult' && now[key] !== null) next.result = resultOfR(now[key]);
  }
  return next;
}

/** Why the prices do not fit the direction, or ''. */
export function pricesProblem(trade) {
  const { entryPrice: entry, stopLoss: stop, takeProfit: target } = readPrices(trade);
  if (!entry) return '';
  const [s, name] = signOf(trade) > 0 ? [1, 'Long'] : [-1, 'Short'];
  if (stop && (entry - stop) * s <= 0) return `ב-${name} הסטופ צריך להיות ${s > 0 ? 'מתחת' : 'מעל'} לכניסה.`;
  if (target && (target - entry) * s <= 0) return `ב-${name} היעד צריך להיות ${s > 0 ? 'מעל' : 'מתחת'} לכניסה.`;
  return '';
}

/**
 * The trade as a line from the stop to the target, or to the exit when that is
 * further. `entry` and `exit` are places on it, 0 to 100. Null until there is a
 * stop on the losing side, and a target or an exit.
 */
export function priceScale(trade) {
  const { entryPrice: entry, stopLoss: stop, takeProfit: target } = readPrices(trade);
  const { stopDistancePct, rResult } = measuredByPrices(trade);
  const s = signOf(trade);
  const targetR = stopDistancePct !== null && target ? Number((((target - entry) * s) / ((entry - stop) * s)).toFixed(1)) : 0;
  if (stopDistancePct === null || (!(targetR > 0) && rResult === null)) return null;
  const from = Math.min(-1, rResult ?? 0);
  const to = Math.max(targetR, rResult ?? 0, 1);
  const place = (r) => Math.round(((r - from) / (to - from)) * 1000) / 10;
  return { entry: place(0), exit: rResult === null ? null : place(rResult), targetR: targetR > 0 ? targetR : null, exitR: rResult };
}
