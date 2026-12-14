// Instruments for the capital-markets part of the market overview, as Yahoo
// symbols for the Worker's /stk/quotes route (checked 09/12/2026: each returns
// a price and daily closes). Yields come as percent (^TNX 5.004 = 5.004%),
// TA-35 in index points.

export const MARKET_CLASSES = [
  { key: 'all', label: 'הכל' },
  { key: 'crypto', label: 'קריפטו' },
  { key: 'stocks', label: 'מניות' },
  { key: 'commodities', label: 'סחורות' },
  { key: 'bonds', label: 'אג"ח' },
  { key: 'forex', label: 'מט"ח' },
];

const CLASS_KEYS = new Set(MARKET_CLASSES.map((c) => c.key));

export function isMarketClass(key) {
  return typeof key === 'string' && CLASS_KEYS.has(key);
}

// kind decides the format: index (points), price (USD), yield (percent,
// change in basis points), fx (rate), vol (VIX points).
const i = (symbol, label, sub, kind, decimals = 2) => ({ symbol, label, sub, kind, decimals });

export const INDICES = [
  i('^GSPC', 'S&P 500', 'ארה"ב', 'index'),
  i('^IXIC', 'נאסד"ק', 'ארה"ב', 'index'),
  i('^DJI', "דאו ג'ונס", 'ארה"ב', 'index'),
  i('^RUT', 'ראסל 2000', 'מניות קטנות', 'index'),
  i('TA35.TA', 'ת"א 35', 'ישראל', 'index'),
  i('^VIX', 'VIX', 'מדד הפחד', 'vol'),
];

export const COMMODITIES = [
  i('GC=F', 'זהב', 'אונקיה', 'price'),
  i('SI=F', 'כסף', 'אונקיה', 'price', 3),
  i('PL=F', 'פלטינה', 'אונקיה', 'price'),
  i('HG=F', 'נחושת', 'ליברה', 'price', 4),
  i('CL=F', 'נפט WTI', 'חבית', 'price'),
  i('BZ=F', 'נפט ברנט', 'חבית', 'price'),
  i('NG=F', 'גז טבעי', 'MMBtu', 'price', 3),
];

// Short end to long end, in curve order.
export const YIELD_CURVE = [
  i('^IRX', '3 חודשים', 'אג"ח ארה"ב', 'yield', 3),
  i('2YY=F', '2 שנים', 'אג"ח ארה"ב', 'yield', 3),
  i('^FVX', '5 שנים', 'אג"ח ארה"ב', 'yield', 3),
  i('^TNX', '10 שנים', 'אג"ח ארה"ב', 'yield', 3),
  i('^TYX', '30 שנה', 'אג"ח ארה"ב', 'yield', 3),
];

export const FOREX = [
  i('DX-Y.NYB', 'מדד הדולר', 'DXY', 'index'),
  i('ILS=X', 'דולר/שקל', 'USD/ILS', 'fx', 4),
  i('EURILS=X', 'אירו/שקל', 'EUR/ILS', 'fx', 4),
  i('EURUSD=X', 'אירו/דולר', 'EUR/USD', 'fx', 4),
  i('GBPUSD=X', 'פאונד/דולר', 'GBP/USD', 'fx', 4),
  i('JPY=X', 'דולר/ין', 'USD/JPY', 'fx', 3),
  i('CHF=X', 'דולר/פרנק', 'USD/CHF', 'fx', 4),
  i('AUDUSD=X', 'אוסטרלי/דולר', 'AUD/USD', 'fx', 4),
  i('CAD=X', 'דולר/קנדי', 'USD/CAD', 'fx', 4),
];

// S&P 500 sector funds, for the sector map.
export const SECTORS = [
  i('XLK', 'טכנולוגיה', 'XLK', 'price'),
  i('XLC', 'תקשורת', 'XLC', 'price'),
  i('XLY', 'צריכה מחזורית', 'XLY', 'price'),
  i('XLF', 'פיננסים', 'XLF', 'price'),
  i('XLV', 'בריאות', 'XLV', 'price'),
  i('XLI', 'תעשייה', 'XLI', 'price'),
  i('XLE', 'אנרגיה', 'XLE', 'price'),
  i('XLP', 'צריכה בסיסית', 'XLP', 'price'),
  i('XLB', 'חומרים', 'XLB', 'price'),
  i('XLU', 'תשתיות', 'XLU', 'price'),
  i('XLRE', 'נדל"ן', 'XLRE', 'price'),
];

// Large US names for the gainers / losers lists.
export const MOVER_STOCKS = [
  'AAPL', 'NVDA', 'MSFT', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX',
  'PLTR', 'ORCL', 'CRM', 'INTC', 'JPM', 'BAC', 'V', 'MA', 'XOM', 'LLY',
  'UNH', 'COST', 'WMT', 'KO',
].map((symbol) => i(symbol, symbol, '', 'price'));

const bySymbol = (list) => Object.fromEntries(list.map((x) => [x.symbol, x]));
const ALL = bySymbol([...INDICES, ...COMMODITIES, ...YIELD_CURVE, ...FOREX, ...SECTORS]);

// The strip on the "הכל" view: the asset groups the owner picked.
export const CAPITAL_MARKETS_STRIP = [
  { key: 'indices', label: 'מדדים', items: ['^GSPC', '^IXIC', '^DJI', 'TA35.TA'].map((s) => ALL[s]) },
  { key: 'commodities', label: 'סחורות', items: ['GC=F', 'SI=F', 'CL=F'].map((s) => ALL[s]) },
  { key: 'bonds', label: 'אג"ח וריבית', items: ['2YY=F', '^TNX'].map((s) => ALL[s]) },
  { key: 'forex', label: 'מט"ח', items: ['DX-Y.NYB', 'ILS=X', 'EURUSD=X'].map((s) => ALL[s]) },
];

export function symbolsOf(...lists) {
  return [...new Set(lists.flat().map((x) => (typeof x === 'string' ? x : x.symbol)))];
}

// ---- Formatting ---------------------------------------------------------------

function fixed(value, decimals) {
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatQuotePrice(instrument, price) {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '—';
  const { kind, decimals } = instrument;
  if (kind === 'yield') return `${fixed(price, decimals)}%`;
  if (kind === 'price') return `$${fixed(price, decimals)}`;
  return fixed(price, decimals);
}

// Daily change. A yield moves in basis points (5.00% → 5.05% is +5 bp, not
// +1%); everything else in percent from the previous close.
export function quoteChange(instrument, quote) {
  const price = quote?.price;
  const prev = quote?.prevClose;
  if (typeof price !== 'number' || typeof prev !== 'number' || !Number.isFinite(price) || !Number.isFinite(prev)) {
    return null;
  }
  if (instrument.kind === 'yield') return signedChange((price - prev) * 100, 1, ' bp');
  if (prev <= 0) return null;
  return signedChange(((price - prev) / prev) * 100, 2, '%');
}

// A move that rounds to zero at the shown precision is flat: no sign and no
// color. Otherwise -0.02 bp printed as "-0.0 bp" in red.
function signedChange(raw, decimals, unit) {
  const factor = 10 ** decimals;
  const shown = Math.round(raw * factor) / factor;
  if (shown === 0) return { value: 0, text: `${(0).toFixed(decimals)}${unit}` };
  return { value: raw, text: `${shown > 0 ? '+' : ''}${shown.toFixed(decimals)}${unit}` };
}

// Spread between two yields, in basis points. Negative = inverted.
export function yieldSpread(quotes, longSymbol, shortSymbol) {
  const long = quotes?.[longSymbol]?.price;
  const short = quotes?.[shortSymbol]?.price;
  if (typeof long !== 'number' || typeof short !== 'number') return null;
  return Math.round((long - short) * 100);
}

// Gainers and losers among the names that have a quote, split by sign so the
// two lists never overlap.
export function splitMovers(instruments, quotes, limit = 5) {
  const rows = instruments
    .map((instrument) => ({ instrument, change: quoteChange(instrument, quotes?.[instrument.symbol]) }))
    .filter((row) => row.change);
  const sorted = [...rows].sort((a, b) => b.change.value - a.change.value);
  return {
    gainers: sorted.filter((row) => row.change.value > 0).slice(0, limit),
    losers: sorted.filter((row) => row.change.value < 0).reverse().slice(0, limit),
  };
}
