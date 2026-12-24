import { COINS, EMOTION_LABELS, MISTAKE_LABELS, SESSIONS, TAG_LABELS } from '../constants';
import { WEEKDAYS, splitBy } from './rows';
import { nameWord, normalize } from './text';

// The names a trader can write in a question: their own assets, strategies, sessions
// and tags as they are saved, and the ways people say them ("זהב" for XAUUSD).

// Symbols on the left, what they are called on the right. "כסף" is money far more
// often than silver, so it is not here.
const MARKETS = [
  [/^X?BTC|^MBT/, ['ביטקוין', 'בטקוין', 'bitcoin', 'btc']],
  [/^ETH/, ['אתריום', 'איתריום', 'ethereum']],
  [/^SOL/, ['סולנה', 'solana']],
  [/^XRP/, ['ריפל', 'ripple']],
  [/^DOGE/, ['דוגקוין', "דוג'", 'dogecoin']],
  [/^ADA/, ['קרדנו', 'cardano']],
  [/^LTC/, ['לייטקוין', 'litecoin']],
  [/^AVAX/, ['אבלאנץ', "אבלאנצ'", 'avalanche']],
  [/^LINK/, ["צ'יינלינק", 'chainlink']],
  [/^(?:XAU|GOLD|M?GC(?:[FGHJKMNQUVXZ]\d|$)|PAXG)/, ['זהב', 'gold', 'xau', 'xauusd']],
  [/^(?:XAG|SILVER|SIL?(?:[FGHJKMNQUVXZ]\d|$))/, ['סילבר', 'silver']],
  [/^(?:NAS|US100|USTEC|NDX|M?NQ(?:[HMUZ]\d|$))/, ['נאסדק', 'נסדק', 'נאסד"ק', 'נסד"ק', 'nasdaq', 'nas100', 'us100', 'nq']],
  [/^(?:US500|SPX|SP500|M?ES(?:[HMUZ]\d|$))/, ['אס אנד פי', 's&p 500', 's&p500', 's&p', 'sp500', 'us500']],
  [/^(?:US30|DJ|M?YM(?:[HMUZ]\d|$))/, ["דאו ג'ונס", 'דאו', 'dow', 'us30']],
  [/^(?:GER|DE)(?:30|40)|DAX/, ['דאקס', 'דקס', 'dax', 'ger40', 'de40']],
  [/^(?:USOIL|UKOIL|WTI|BRENT|M?CL(?:[FGHJKMNQUVXZ]\d|$))/, ['נפט', 'oil']],
  [/EUR/, ['יורו', 'אירו', 'euro']],
  [/GBP/, ['פאונד', 'ליש"ט', 'pound']],
  [/JPY/, ['ין יפני', 'yen']],
];

const LETTERS = 'אבגדהו';
const ALIASES = {
  strategy: {
    Wyckoff: ['וייקוף', 'ויקוף', 'וויקוף'],
    'Order Block': ['אורדר בלוק', 'order blocks'],
  },
  session: {
    London: ['לונדון'],
    'New York': ['ניו יורק', 'ניו-יורק', 'ny', 'אמריקאי'],
    Asia: ['אסיה', 'אסייתי', 'טוקיו'],
    'London/NY Overlap': ['חפיפה', 'overlap'],
  },
  direction: { לונג: ['long', 'longs', 'לונגים'], שורט: ['short', 'shorts', 'שורטים'] },
  marketRegime: {
    Trending: ['טרנד', 'מגמה', 'trend'],
    Range: ['דשדוש', "ריינג'", 'ranging'],
    'High Volatility': ['תנודתיות גבוהה'],
    'Low Volatility': ['תנודתיות נמוכה'],
  },
  mistake: {
    'כניסה מפומו': ['פומו', 'fomo'],
    'עסקת נקמה': ['נקמה', 'עסקאות נקמה', 'revenge'],
    'הזזת סטופ לוס': ['הזזתי סטופ', 'הזזתי את הסטופ', 'הזזת סטופ', 'מזיז סטופ', 'מזיז את הסטופ'],
    'יציאה מוקדמת': ['יציאות מוקדמות', 'יצאתי מוקדם', 'יוצא מוקדם'],
    'פוזיציה גדולה מדי': ['פוזיציה גדולה', 'פוזיציות גדולות'],
    'ללא תוכנית': ['בלי תוכנית'],
  },
  weekday: Object.fromEntries(WEEKDAYS.map((name, i) => {
    const day = name.slice(4);
    return [name, [`ימי ${day}`, ...(i < 6 ? [`יום ${LETTERS[i]}'`, `ימי ${LETTERS[i]}'`] : ['שבת'])]];
  })),
  timeframe: { '15m': ['15 דקות'], '30m': ['30 דקות'], '1H': ['שעתי'], '4H': ['4 שעות'] },
  tag: {
    FOMO: ['פומו'],
    Revenge: ['נקמה'],
    סקאלפ: ['סקאלפים', 'סקאלפינג', 'scalp', 'scalping'],
    'אחרי חדשות': ['חדשות', 'news'],
    פריצה: ['פריצות', 'breakout'],
    'נגד הטרנד': ['נגד המגמה'],
    מתוכננת: ['מתוכננות', 'מתוכנן'],
    אימפולסיבית: ['אימפולסיביות', 'אימפולסיבי'],
  },
  emotion: {
    בטוח: ['ביטחון', 'בטוח בעצמי'],
    חרד: ['לחוץ', 'בלחץ', 'מפחד', 'פחד', 'חרדה'],
    חמדן: ['חמדנות', 'תאוות בצע'],
    ניטרלי: ['רגוע'],
    'פומו (FOMO)': ['פומו', 'fomo'],
    נקמה: ['revenge'],
    מתוסכל: ['תסכול', 'עצבני'],
  },
};

// Where a name with more than one meaning is looked up first.
const ORDER = [
  'asset', 'strategy', 'direction', 'session', 'weekday', 'marketRegime', 'setupType', 'directionBias',
  'setup', 'mistake', 'tag', 'emotion', 'timeframe',
];
// The site's own names, which can be asked about before any trade has them.
const ALWAYS = {
  session: SESSIONS,
  direction: ['לונג', 'שורט'],
  weekday: WEEKDAYS,
  mistake: Object.values(MISTAKE_LABELS),
  tag: Object.values(TAG_LABELS),
  emotion: Object.values(EMOTION_LABELS),
};

const compact = (symbol) => symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');

const clean = (names) => [...new Set(names.filter(Boolean).map(normalize))].filter((name) => name.length > 1 && !/^\d+$/.test(name));

// The ways to write an asset (`own`: its symbol, with and without the quote) and what
// its market is called (`said`), which other symbols of the same market share.
function assetNames(symbol) {
  const bare = compact(symbol);
  const [, base, quote] = /^([A-Z0-9]{2,}?)(USDT|USDC|BUSD|USD)[A-Z]{0,4}$/.exec(bare) || [];
  const said = MARKETS.filter(([pattern]) => pattern.test(bare)).flatMap(([, names]) => names);
  return { own: clean([symbol, bare, base && base + quote, base]), said: clean(said) };
}

function namesOf(dimension, key) {
  return dimension === 'asset' ? assetNames(key) : { own: clean([key]), said: clean(ALIASES[dimension]?.[key] || []) };
}

/** Everything a group is called, for checking what was written about it. */
export function namesOfGroup(dimension, key) {
  const { own, said } = namesOf(dimension, key);
  // "שלישי" alone is a day in an answer about days. In a question it can be a quarter.
  return [...new Set([...own, ...said, ...(dimension === 'weekday' ? [key.slice(4)] : [])])];
}

/**
 * What this trader's data can be asked about, as { dimension, key, own, said, count }.
 * A strategy from their own list with no closed trade is there with a count of 0.
 */
export function knownNames(rows, strategies = []) {
  const found = [];
  for (const dimension of ORDER) {
    const { groups } = splitBy(rows, dimension);
    const used = new Set([...groups.keys()].map(normalize));
    const listed = dimension === 'strategy' ? strategies : ALWAYS[dimension] || [];
    for (const name of listed) if (!used.has(normalize(name))) groups.set(name, []);
    for (const [key, members] of groups) found.push({ dimension, key, ...namesOf(dimension, key), count: members.length });
  }
  return found;
}

// Ways to say a market that is not one of the trader's assets.
const OTHER_MARKETS = [
  ...MARKETS.flatMap(([, names]) => names),
  ...COINS.map((coin) => normalize(coin.symbol)).filter((symbol) => symbol.length > 2),
];
const PAIR_LIKE = /(?<![a-z0-9])[a-z0-9]{2,8}\/?(?:usdt|usdc|usd)(?![a-z0-9])/;

/**
 * The names a question mentions, longest first, and the question without them.
 * `missing` holds markets that are named but have no closed trades in the journal.
 * @param {string} text a normalized question
 * @param {object[]} known from knownNames()
 * @param {(name: string) => boolean} [skip] a name that is not looked for
 */
export function findNames(text, known, skip = () => false) {
  const byName = new Map();
  for (const entry of known) {
    for (const name of new Set([...entry.own, ...entry.said])) if (!skip(name)) byName.set(name, [...(byName.get(name) || []), entry]);
  }
  // "BTC" is BTCUSDT before it is another bitcoin symbol: what is written on the trade wins.
  for (const [name, entries] of byName) {
    const own = entries.filter((entry) => entry.dimension !== 'asset' || entry.own.includes(name));
    if (own.length) byName.set(name, own);
  }
  const found = [];
  const missing = [];
  let rest = text;
  const take = (name) => {
    const match = nameWord(name).exec(rest);
    if (!match) return null;
    rest = rest.slice(0, match.index) + ' '.repeat(match[0].length) + rest.slice(match.index + match[0].length);
    return match.index;
  };
  for (const name of [...byName.keys()].sort((a, b) => b.length - a.length)) {
    for (let index = take(name); index !== null; index = take(name)) found.push({ index, name, entries: byName.get(name) });
  }
  for (const name of OTHER_MARKETS) if (take(name) !== null) missing.push(/[a-z]/.test(name) ? name.toUpperCase() : name);
  const pair = PAIR_LIKE.exec(rest);
  if (pair) missing.push(pair[0].toUpperCase());
  return { found: found.sort((a, b) => a.index - b.index), missing, rest };
}
