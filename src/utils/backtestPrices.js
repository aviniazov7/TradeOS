// The prices of a backtest trade that is typed in by hand: the entry, the first
// stop, the target and the exit, or several exits with a percent each. They are
// saved under the same names as in a trade of the simulator. All are optional.
// An advanced journal asks for them. A regular one keeps to the result.

export const PRICE_FIELDS = [
  { key: 'entryPrice', label: 'כניסה' },
  { key: 'stopLoss', label: 'סטופ' },
  { key: 'takeProfit', label: 'יעד' },
  { key: 'exitPrice', label: 'יציאה' },
];

/** `exits` stays empty for a trade that was closed at once. */
export const EMPTY_PRICES = { ...Object.fromEntries(PRICE_FIELDS.map(({ key }) => [key, ''])), exits: [] };

export const MAX_EXITS = 6;

/** The simulator fills these in by itself, and its chart is drawn by them. */
export const fromSimulator = (trade) => trade?.source === 'replay';

const priceOf = (value) => {
  const n = Number(value);
  return value !== '' && value != null && Number.isFinite(n) && n > 0 ? n : null;
};

const round = (n, digits) => Number(n.toFixed(digits));
const decimalsOf = (n) => (String(n).split('.')[1] || '').length;

/**
 * The exits of a trade that was closed in parts, as [{ price, percent }], each a
 * number or null. The last one takes what the others left, so together they are
 * always 100. Empty for a trade with one exit.
 */
export function readExits(trade) {
  const list = Array.isArray(trade?.exits) && trade.exits.length > 1 ? trade.exits : [];
  let left = 100;
  return list.map((exit, i) => {
    const typed = i === list.length - 1 ? left : priceOf(exit?.percent);
    left = typed === null || left === null ? null : round(left - typed, 2);
    return { price: priceOf(exit?.price), percent: typed !== null && typed > 0 && (left === null || left >= 0) ? typed : null };
  });
}

const isWhole = (exits) => exits.every((x) => x.price !== null && x.percent !== null);

/** The price of all the exits together, by the size of each, or null. */
function averageExit(exits) {
  if (!exits.length || !isWhole(exits)) return null;
  const digits = Math.max(...exits.map((x) => decimalsOf(x.price)));
  return round(exits.reduce((sum, x) => sum + x.price * x.percent, 0) / 100, digits + 2);
}

/** The prices of a trade or of its form, each a number or null. */
export function readPrices(trade) {
  const prices = Object.fromEntries(PRICE_FIELDS.map(({ key }) => [key, priceOf(trade?.[key])]));
  const exits = fromSimulator(trade) ? [] : readExits(trade);
  return exits.length ? { ...prices, exitPrice: averageExit(exits) } : prices;
}

/** The prices of a saved trade as the text of the form. */
export const pricesToForm = (trade) => ({
  ...Object.fromEntries(Object.entries(readPrices(trade)).map(([key, value]) => [key, value ?? ''])),
  exits: readExits(trade).map(({ price, percent }) => ({ price: price ?? '', percent: percent ?? '' })),
});

/** Whether a price was typed in for this trade. */
export const hasPrices = (trade) => !fromSimulator(trade) && Object.values(readPrices(trade)).some((price) => price !== null);

/**
 * Whether the journal asks for the prices of a trade. It is the user's choice in
 * the settings. Until there is one, a journal that has such a trade goes on.
 */
export const isAdvancedJournal = (journal, trades = []) => journal?.advanced ?? trades.some(hasPrices);

// The exits as they are typed: one more, or one less.

/** The first press splits the exit in two halves, the next one splits the last part. */
export function addExit(form) {
  const exits = form.exits.length ? form.exits : [{ price: form.exitPrice, percent: '' }];
  if (exits.length >= MAX_EXITS) return form.exits;
  const rest = form.exits.length ? readExits(form).at(-1).percent : 100;
  const half = rest === null ? '' : round(rest / 2, 2);
  return [...exits.slice(0, -1), { ...exits.at(-1), percent: half }, { price: '', percent: '' }];
}

/** The exits without one of them. With one left it is the exit of the whole trade. */
export function removeExit(form, index) {
  const exits = form.exits.filter((_, i) => i !== index);
  return exits.length > 1 ? { exits } : { exits: [], exitPrice: exits[0]?.price ?? '' };
}

/**
 * What to save of the form. A trade without prices gets no new fields, and one
 * whose price was cleared gets null in its place. `exitPrice` of a trade with
 * several exits is their average, as in the simulator.
 */
export function pricesToSave(form, before) {
  if (fromSimulator(before)) return {};
  const prices = Object.fromEntries(Object.entries(readPrices(form)).filter(([key, value]) => value !== null || priceOf(before?.[key]) !== null));
  const exits = readExits(form);
  if (exits.length && isWhole(exits)) return { ...prices, exits };
  return readExits(before).length ? { ...prices, exits: null } : prices;
}

const signOf = (trade) => (trade?.direction === 'short' ? -1 : 1);

/** How many R a price is from the entry, or null when it cannot be measured. */
function rOf(trade, price) {
  const { entryPrice: entry, stopLoss: stop } = readPrices(trade);
  const risk = entry && stop ? (entry - stop) * signOf(trade) : 0;
  if (!(risk > 0) || !price) return null;
  // No "-0" for an exit a hair under the entry.
  return round(((price - entry) * signOf(trade)) / risk, 2) || 0;
}

/** The exits with the R of each: [{ price, percent, r }]. */
export const measuredExits = (trade) => readExits(trade).map((x) => ({ ...x, r: rOf(trade, x.price) }));

/**
 * What the prices say by themselves: { stopDistancePct, rResult }, each a number
 * or null when a price is missing or the stop is not on the losing side.
 */
export function measuredByPrices(trade) {
  const { entryPrice: entry, stopLoss: stop, exitPrice: exit } = readPrices(trade);
  const risk = entry && stop ? (entry - stop) * signOf(trade) : 0;
  if (!(risk > 0)) return { stopDistancePct: null, rResult: null };
  return { stopDistancePct: round((risk / entry) * 100, 3), rResult: rOf(trade, exit) };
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

/** Why the exits cannot be saved, or ''. Without any price there are no exits. */
export function exitsProblem(trade) {
  const exits = readExits(trade);
  if (!exits.some((x) => x.price !== null)) return '';
  if (exits.at(-1).percent === null) return 'האחוזים של היציאות לא מסתדרים: לאחרונה לא נשאר כלום.';
  return isWhole(exits) ? '' : 'חסר מחיר באחת היציאות.';
}

/** What is wrong with the prices so far, or ''. */
export function pricesProblem(trade) {
  if (readExits(trade).at(-1)?.percent === null) return 'צריך אחוז לכל יציאה, וביחד פחות מ-100. השאר הולך לאחרונה.';
  const { entryPrice: entry, stopLoss: stop, takeProfit: target } = readPrices(trade);
  if (!entry) return '';
  const [s, name] = signOf(trade) > 0 ? [1, 'Long'] : [-1, 'Short'];
  if (stop && (entry - stop) * s <= 0) return `ב-${name} הסטופ צריך להיות ${s > 0 ? 'מתחת' : 'מעל'} לכניסה.`;
  if (target && (target - entry) * s <= 0) return `ב-${name} היעד צריך להיות ${s > 0 ? 'מעל' : 'מתחת'} לכניסה.`;
  return '';
}

/**
 * The trade as a line from the stop to the target, or to the exit when that is
 * further. `entry` and `exit` are places on it, 0 to 100. A trade with several
 * exits has the place and the R of each in `parts`, and `target` is the place of a
 * target that an exit went past. Null until there is a stop on the losing side,
 * and a target or an exit.
 */
export function priceScale(trade) {
  const { entryPrice: entry, stopLoss: stop, takeProfit: target } = readPrices(trade);
  const { stopDistancePct, rResult } = measuredByPrices(trade);
  const s = signOf(trade);
  const targetR = stopDistancePct !== null && target ? Number((((target - entry) * s) / ((entry - stop) * s)).toFixed(1)) : 0;
  const parts = measuredExits(trade).map((x) => x.r).filter((r) => r !== null);
  if (stopDistancePct === null || (!(targetR > 0) && rResult === null && !parts.length)) return null;
  const from = Math.min(-1, rResult ?? 0, ...parts);
  const to = Math.max(targetR, rResult ?? 0, 1, ...parts);
  const place = (r) => Math.round(((r - from) / (to - from)) * 1000) / 10;
  const line = { entry: place(0), exit: rResult === null ? null : place(rResult), targetR: targetR > 0 ? targetR : null, exitR: rResult };
  return {
    ...line,
    ...(parts.length ? { parts: parts.map((r) => ({ at: place(r), r })) } : {}),
    ...(targetR > 0 && to > targetR ? { target: place(targetR), furthestR: to } : {}),
  };
}
