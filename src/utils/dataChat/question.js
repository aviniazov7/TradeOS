import { findNames } from './names';
import { ALL_TIME, findPeriods, lately, nextPeriod, previousPeriod } from './periods';
import { normalize } from './text';

// Turns a trader's question into a plan: which of their trades to take, how to group
// them and what to measure. There is no AI here, so the same question always reads
// the same trades, and what was understood can be shown under the answer.

// A Hebrew or English word on its own, with the letters Hebrew glues to its start.
const word = (body) => new RegExp(`(?<![א-תa-z])(?:[ושהבלמכ]{1,3}-?)?(?:${body})(?![א-תa-z])`);

const GREETING = /^(?:היי|הי|הלו|שלום|אהלן|מה (?:נשמע|שלומך|המצב)|(?:בוקר|ערב|צהריים|לילה) (?:טוב|טובים)|hi|hello)$/;
const THANKS = /^(?:תודה(?: רבה)?|סבבה|אוקיי?|מעולה|אחלה|יופי|הבנתי|ok|thanks|thank you)$/;
const HELP = word("עזרה|מה (?:אתה|את) (?:יודע|יודעת|יכול|יכולה)|מה אפשר לשאול|איך (?:זה|אתה|הצ'אט) עובד");

// Prices, forecasts and what to buy are not in the trader's own data.
const MARKET = word(
  'ה?מחיר (?!ה?(?:כניסה|יציאה|ממוצע))(?:של )?\\S+|כמה (?:שווה|עולה) (?:ה|ל)?(?:ביטקוין|זהב|אתריום|מניה|דולר|btc|eth|xau)'
  + '|תחזי(?:ת|ות)|תחזה|(?:יעלה|תעלה|ירד|תרד)(?! (?:את|לי))|לאן (?:הולך|ילך|הולכים)|לקנות|למכור|להיכנס ל(?:לונג|שורט)'
  + '|(?:להיכנס|לפתוח(?: עסקה| פוזיציה)?) (?:עכשיו|היום|מחר)|סיגנל(?:ים)?|איתות(?:ים)?',
);
const BACKTEST = word('בקטסט(?:ים)?|בק טסט(?:ים)?|backtests?|סימולטור|סימולציה');

const NOTES = word('הער(?:ה|ות)|כתבתי|רשמתי|ציינתי|תיעדתי|סיב(?:ה|ת|ות) (?:ה)?כניסה|notes?');
const AFTER_LOSS = word('(?:אחרי|לאחר|בעקבות) (?:כל |רצף (?:של )?)?(?:ש?אני )?ש?ה?(?:הפסד(?:ים|תי)?|מפסיד|עסק(?:ה|אות) מפסיד(?:ה|ות))');
const OPEN = word('(?:עסק(?:ה|אות)|פוזיצי(?:ה|ות)|טרייד(?:ים)?) (?:ה|ש)?(?:עדיין )?פתוח(?:ה|ות|ים)|מה פתוח');
const CHANGE = word('השתנ(?:ה|ו|תה|יתי)|שינוי(?:ים)?|השתפר(?:תי|ת|ו|ה|נו)?|משתפר|שיפור|[הת]י?[הת]?דרדר(?:תי|ות)?|התקדמ(?:תי|ות)|מתקדם');
const VERSUS = word('לעומת|בהשוואה|ביחס|מול|השווא(?:ה|ת)|השווה|תשווה|versus|vs|(?:יותר )?(?:טוב|חזק|רווחי)(?: יותר)? מ(?:אשר)?');
const FREQUENCY = word(
  '(?:עסקאות|טריידים) (?:אני )?(?:עושה |פותח |לוקח |עשיתי )?(?:בממוצע )?(?:ב|ל|כל )(?:יום|שבוע)|יותר מדי (?:עסקאות|טריידים)|סוחר יותר מדי'
  + '|אובר ?טריי?דינג|over ?trad(?:e|ing)|כמות ה?(?:עסקאות|טריידים)',
);
const IMPROVE = word('איך (?:אני )?(?:יכול )?(?:משתפר|אשתפר|להשתפר|לשפר)|(?:מה|במה|דברים) (?:אני )?(?:כדאי |צריך |אפשר )?(?:לי )?(?:לשפר|לשנות|להשתפר|לעשות)|(?:ממליצ?ץ?(?:ה)?|מציע(?:ה)?)(?: לי)? (?:לשפר|לשנות|לעשות)');
const OVERVIEW = word('סיכום|סכם|תסכם|לסכם|סקירה|ביצועים|תוצאות|סטטיסטיק(?:ה|ות)|מצב|איך (?:אני|הולך|הלך|היה|היו|הייתי|סחרתי)|מה קורה|נתונים שלי|אני (?:רווחי|ברווח|בהפסד)|how (?:am|are|is|was|were)|summary|overview|performance');

const NOT_WORKING = /לא (?:כל כך )?(?:עובד(?:ת|ים|ות)?|מצליח(?:ה)?|הולך|טוב(?:ה|ים|ות)?|רווחי(?:ת|ים|ות)?|משתלם)(?: לי)?(?: (?:טוב|כל כך))?|(?:הכי )?פחות (?:טוב|רווחי|מוצלח|חזק)(?:ה|ים|ות|ת)?/g;
const LOSE = word(
  'מפסיד(?:ה|ים|ות)?|הפסד(?:תי|נו|ים)?|להפסיד|מאבד|איבדתי|שרפתי|שורף|חלש(?:ה|ים|ות)?|גרוע(?:ה|ים|ות)?|רע(?:ה|ים|ות)?|יקר(?:ה|ים|ות)?|נמוך|נמוכ(?:ה|ים|ות)'
  + '|עול(?:ה|ות) לי|להפסיק|לוותר|להימנע|חולש(?:ה|ות)|בעי(?:ה|ות)|פוגע(?:ת|ים|ות)?|הורס(?:ת|ים|ות)?|נזק|דופק|לעזוב|כסף (?:שלי )?(?:הולך|נעלם)|לא (?:נכון|לסחור)|worst|los(?:e|ing|t)',
);
const WIN = word(
  'מרוויח(?:ה|ים|ות)?|הרווח(?:תי|נו)|להרוויח|רווח(?:ים)?|רווחי(?:ת|ים|ות)?|טוב(?:ה|ים|ות)?|חזק(?:ה|ים|ות)?|מוצלח(?:ת|ים|ות)?|מצליח(?:ה|ים|ות)?|עובד(?:ת|ים|ות)?'
  + '|משתלם|משתלמ(?:ת|ים|ות)|גבוה(?:ה|ים|ות)?|חוזק(?:ה|ות)?|יתרון|best|win(?:ning)?',
);
const WORTH = word('כדאי|עדיף');
const MOST = word('הכי הרבה|הכי נפוצ(?:ה|ות)|הכי נפוץ|חוזר(?:ת|ים|ות)?|שכיח(?:ה|ות)?|בעיקר|לרוב');
const WHEN = word('מתי');
const WHERE = word('איפה|היכן|על מה|ממה');
const WHY = word('למה|מדוע|סיבה|בגלל מה|ממה נובע(?:ים|ות)?|מה גורם');

// The first one that is written wins, so the narrow ones come before the wide ones.
const METRIC_WORDS = [
  ['fees', 'עמל(?:ה|ות|ת)|קומיש(?:ן|נים)|סוואפ(?:ים)?|fees?|commissions?|swaps?'],
  ['winRate', 'אחוזי? ה?(?:הצלחה|הצלחות|זכי?יה|ניצחונ(?:ות)?|עסקאות ה?מנצחות)|שיעור ה?הצלחה|win ?rate|wr|כמה (?:עסקאות )?(?:מנצחות|מפסידות)'],
  ['profitFactor', 'מקדם ה?רווח|פרופיט פקטור|profit ?factor|pf'],
  ['expectancy', 'תוחלת|expectancy'],
  ['drawdown', 'ירידה ה?מקסימלית|ירידה מהשיא|דר[או]{0,3} ?דאו?ן|drawdown|dd|נסיג(?:ה|ת)'],
  ['lossStreak', 'רצ(?:ף|פי) ה?הפסד(?:ים)?|הפסדים (?:ברצף|רצופים|ברציפות)'],
  ['winStreak', 'רצ(?:ף|פי) ה?(?:רווחים|ני?צחונות|הצלחות)|(?:רווחים|ני?צחונות) (?:ברצף|רצופים|ברציפות)'],
  ['streak', 'רצף|רצפים|streaks?'],
  ['totalR', 'כמה r|סך (?:ה?כל )?ה?-?r'],
  ['avgR', 'r ה?ממוצע|ממוצע ה?-?r|r:r|rr|r'],
  ['hours', 'כמה זמן|משך ה?(?:עסקה|עסקאות|החזקה|זמן)|זמן ה?החזקה|מחזיק'],
  ['risk', 'סיכון ה?ממוצע|סיכון (?:ל|ב)עסקה|כמה (?:אני )?מסכן|מסתכן'],
  ['avg', 'ממוצע (?:ה?(?:רווח|הפסד) )?(?:שלי )?(?:ל|ב)(?:כל )?(?:עסקה|טרייד)(?! (?:מנצחת|מפסידה))'],
  ['avgLoss', 'הפסד ה?ממוצע|ממוצע (?:של )?ה?הפסד(?:ים)?'],
  ['avgWin', 'רווח ה?ממוצע|ממוצע (?:של )?ה?רווח(?:ים)?'],
  ['avg', 'בממוצע'],
  ['days', '(?:כמה|מספר) ימי ה?מסחר'],
  ['count', '(?:כמה|מספר) ה?(?:עסקאות|טריידים|פוזיציות|פעמים)'],
  ['net', 'כמה (?:זה |הם |הן )?על(?:ה|תה|ו)(?: לי)?|כמה (?:זה |הם |הן )?עול(?:ה|ות)(?: לי)?|כמה (?:כסף )?(?:אני )?(?:הרווחתי|הפסדתי|עשיתי|מרוויח|מפסיד|יצאתי)|רווח ה?(?:נקי|נטו|כולל)|מה ה?(?:רווח|הפסד)(?: ו?ה?הפסד)? שלי|סך (?:ה?כל )?ה?(?:רווח|הפסד)(?:ים)?|pnl|p&l|תשוא(?:ה|ת)'],
].map(([id, body]) => [id, word(body)]);

const BIG = 'גדול(?:ה|ות|ים)?|טוב(?:ה|ות)|גרוע(?:ה|ות)|רווחי(?:ת|ות)|מפסיד(?:ה|ות)|מנצח(?:ת|ות)|מוצלח(?:ת|ות)|חזק(?:ה|ות)|יקר(?:ה|ות)';
const TRADES = word(
  `(?:עסק(?:ה|אות)|טרייד(?:ים)?|פוזיצי(?:ה|ות)) ה?(?:כי )?(?:אחרונ(?:ה|ות|ים)|${BIG})|(?:הפסד|רווח)(?:ים)? ה?(?:כי )?(?:גדול(?:ים)?|אחרון|אחרונים)`
  + '|(?:תראה|הראה|הצג|תציג|רשימת|אילו|איזה)(?: לי)?(?: את)? (?:כל )?ה?(?:עסקאות|טריידים)',
);
const LATEST = word('אחרון|אחרונ(?:ה|ות|ים)');
const SINGLE = word('עסקה|טרייד|פוזיציה|הפסד ה?(?:כי )?גדול|רווח ה?(?:כי )?גדול');

const OF_ALL = '(?:כי|טוב|גרוע|רווחי|חזק|חלש|מוצלח|מפסיד)';
const DIMENSION_WORDS = [
  ['setupType', 'סוגי? ה?סטאפ(?:ים)?|setup type'],
  ['marketRegime', '(?:מצבי?|תנאי|סוגי?|סביב(?:ת|ות)|הקשר) ה?שוק|(?:market )?regime'],
  ['directionBias', '(?:direction )?bias|כיוון ה?צפוי'],
  ['strategy', 'אסטרטגי(?:ה|ות|ית|ת)|שיט(?:ה|ות|ת)|strateg(?:y|ies)'],
  ['setup', 'טריגר(?:ים)?|סטאפ(?:ים)?|סט-אפ|תבני(?:ת|ות)|setups?|triggers?'],
  ['session', 'סשן|סשנים|sessions?'],
  ['timeframe', 'טווחי? ה?זמן|טיי[מם] ?פריי?[מם](?:ים)?|time ?frames?|tf'],
  ['asset', 'נכס(?:ים)?|צמד(?:ים)?|מטבע(?:ות)?|סימבול(?:ים)?|מוצר(?:ים)?|מכשיר(?:ים)?|זוג(?:ות)?|שוק|שווקים|symbols?|pairs?|assets?|coins?'],
  ['direction', 'כיוון|כיוונים'],
  ['mistake', 'טעו(?:ת|יות)|שגיא(?:ה|ות)|פא?של(?:ה|ות)|mistakes?'],
  ['tag', 'תגי(?:ת|ות)|תג(?:ים)?|tags?'],
  ['emotion', 'רגש(?:ות|י|ית)?|מצבי? ה?רוח|פסיכולוגי(?:ה|ת)?|emotions?|מנטלי(?:ת)?'],
  ['plan', "תו?כנית(?: ה?מסחר)?|צ'?קליסט|checklist|משמעת"],
  ['weekday', `(?:איזה|אילו|לפי|כל) ה?(?:יום|ימים)|(?:יום|ימים|ימי) (?:ב|ה)?שבוע|ימים ה${OF_ALL}`],
  ['date', `יום (?:ה?מסחר )?ה${OF_ALL}`],
  ['hour', '(?<!כמה )שע(?:ה|ות|ת)(?: ה?כניסה)?|בוקר|צה?ריים|ערב|לילה'],
  ['month', `(?:איזה|אילו|לפי|כל) ה?חודש(?:ים)?|חודש(?:ים)? ה${OF_ALL}`],
].map(([id, body]) => ({
  id,
  pattern: word(body),
  // "באיזה סשן" asks about all of them, "בסשן לונדון" is about one.
  all: new RegExp(`(?:איזה|איזו|אילו|אלו|לפי|כל|בין) ה?(?:${body})(?![א-תa-z])`),
}));

const COUNTS = { שלוש: 3, שלושת: 3, ארבע: 4, ארבעת: 4, חמש: 5, חמשת: 5, שש: 6, שבע: 7, שמונה: 8, תשע: 9, עשר: 10, עשרת: 10 };
const LIMIT = new RegExp(`(?<![\\d./א-ת])(\\d{1,2}|${Object.keys(COUNTS).join('|')}) ה?(?:עסקאות|טריידים|הפסדים|רווחים|טעויות|נכסים|אסטרטגיות|תגיות|סשנים|הערות|דברים|מקומות)`);

const STOP_WORDS = new Set((
  'מה איזה איזו אילו האם על של את עם אני לי שלי יש היה היו הזה הזאת כל כמה איפה מתי למה איך או גם רק לא כן זה זו אל אם כי כתבתי רשמתי ציינתי תיעדתי הערה הערות בהערות ההערות '
  + 'להערות שכתבתי שרשמתי מופיע מופיעה חיפוש חפש תחפש מצא תמצא תראה הראה הצג אומרות אומר כתוב כתובות בנוגע לגבי אודות שוב חוזר חוזרים חוזרת חוזרות סיבת סיבות סיבה כניסה הכניסה '
  + 'עסקאות עסקה בעסקאות העסקאות יומן ביומן עצמי ואיפה ומה ואיך האחרונות אחרונות לאחרונה'
).split(' '));

const trim = (text) => text.replace(/[?!.,;:"]+/g, ' ').replace(/\s+/g, ' ').trim();

// A tag that is called "הפסד" would hide the word from the rest of the reading.
const COMMON = [
  LOSE, WIN, MOST, WHEN, WHY, NOTES, OPEN, CHANGE, VERSUS, OVERVIEW, LATEST,
  ...METRIC_WORDS.map(([, pattern]) => pattern), ...DIMENSION_WORDS.map(({ pattern }) => pattern),
];
const isCommon = (name) => COMMON.some((pattern) => pattern.exec(name)?.[0] === name);

function readLimit(text) {
  const match = LIMIT.exec(text);
  if (match) return Math.min(20, Math.max(1, COUNTS[match[1]] || Number(match[1])));
  return null;
}

// Which way a question looks: at what loses, at what earns, or at both.
function readOrder(text) {
  const rest = text.replace(NOT_WORKING, ' ');
  const lose = rest !== text || LOSE.test(rest);
  const win = WIN.test(rest);
  if (lose && win) return 'both';
  if (lose) return 'worst';
  // "כדאי לי להפסיק" asks about what loses, so this word decides only when it is alone.
  return win || WORTH.test(rest) ? 'best' : null;
}

// What the question wants to split by. A narrow name is taken out before the wide ones
// are looked for: "מצב שוק" is not also the market itself.
function readDimensions(text) {
  let rest = text;
  return DIMENSION_WORDS.filter(({ pattern }) => {
    const match = pattern.exec(rest);
    if (match) rest = rest.replace(match[0], ' ');
    return Boolean(match);
  }).map(({ id, all }) => ({ id, all: all.test(text) }));
}

// One name can sit in several places (a mistake and a tag can both be "FOMO"). The
// place the question speaks of wins, then the first one that has trades.
function pickFilters(found, asked) {
  const filters = [];
  for (const { entries } of found) {
    const places = [...new Set(entries.map((entry) => entry.dimension))];
    const dimension = places.find((id) => asked.includes(id))
      || places.find((id) => entries.some((entry) => entry.dimension === id && entry.count))
      || places[0];
    const keys = entries.filter((entry) => entry.dimension === dimension).map((entry) => entry.key);
    if (!filters.some((filter) => filter.dimension === dimension && filter.keys.join() === keys.join())) filters.push({ dimension, keys });
  }
  return filters;
}

// Two names of one kind are a comparison ("BTC או ETH"), not a filter.
function readRivals(filters) {
  const first = filters.find((filter, i) => filters.some((other, j) => j > i && other.dimension === filter.dimension));
  if (!first) return null;
  const same = filters.filter((filter) => filter.dimension === first.dimension);
  return { dimension: first.dimension, keys: [...new Set(same.flatMap((filter) => filter.keys))] };
}

/** What a trader marks on a trade. "מה הנזק של עסקאות נקמה" asks for the numbers of these. */
const MARKED = ['mistake', 'tag', 'emotion', 'setup'];

function readTopic(text, { dims, filters, metric, order, periods, rivals }) {
  if (NOTES.test(text)) return 'notes';
  if (AFTER_LOSS.test(text)) return 'afterLoss';
  if (OPEN.test(text)) return 'open';
  if (IMPROVE.test(text)) return dims.length ? 'rank' : 'lose';
  if (CHANGE.test(text) || (VERSUS.test(text) && periods.length && !rivals && !dims.length)) return 'change';
  if (rivals) return 'rank';
  if (FREQUENCY.test(text)) return 'frequency';
  if (dims.length) return 'rank';
  if (metric) return 'metric';
  if (TRADES.test(text)) return 'trades';
  if (WHEN.test(text) && (order || MOST.test(text))) return 'when';
  if (WHY.test(text)) return order === 'best' ? 'win' : 'lose';
  if (order && !WHERE.test(text) && filters.some(({ dimension }) => MARKED.includes(dimension))) return 'overview';
  if (order && !/^(?:ו?איך|ו?האם|אני)/.test(text)) return { worst: 'lose', best: 'win', both: 'both' }[order];
  return OVERVIEW.test(text) || order ? 'overview' : null;
}

// "מה השתנה החודש" is this month against the last one. "לעומת חודש שעבר" names only
// the one to compare with. With two dates the later is compared with the earlier.
function compared(text, periods, inherited, now) {
  const [first, second] = periods.filter((period) => period.from).sort((a, b) => b.from - a.from);
  if (second) return { period: first, before: second };
  if (first && first.to <= now && /(?:לעומת|מול|ביחס|בהשוואה|השוואה|מאשר|טוב|חזק|רווחי|יותר)\s*$/.test(text.slice(0, first.index))) {
    return { period: nextPeriod(first, now), before: first };
  }
  const period = first || (inherited.from ? inherited : lately(now));
  return { period, before: previousPeriod(period, now) };
}

// A short question goes on from the last one, and what it does not say stays as it was.
function goOn(plan, previous, text, periods) {
  const short = !plan.topic;
  if (!short && !/^(?:ו(?:מה|איך|כמה|איפה|למה|מתי|ב|ל|אם|האם|רק|עם)|אז|גם|לפי|למה$)/.test(text)) return;
  plan.goesOn = true;
  if (short && !plan.dims.length) {
    Object.assign(plan, { topic: previous.topic, dims: previous.dims, only: previous.only, latest: previous.latest });
    plan.metric ||= previous.metric;
    plan.limit ||= previous.limit;
  }
  plan.order ||= previous.order;
  if (!periods.length) plan.period = previous.period;
  // "ולמה?" is about the group the last answer was mostly about: where its profit comes
  // from, or its loss. When the question was not about either, the result itself decides.
  const { focus } = previous;
  const why = WHY.test(text);
  if (why && plan.topic === 'lose' && !LOSE.test(text)) plan.topic = (focus && { best: 'win', worst: 'lose' }[previous.order]) || 'why';
  if (plan.filters.length || plan.missing.length) return;
  plan.filters = previous.filters.filter((filter) => !plan.dims.includes(filter.dimension));
  if (why && focus && !plan.filters.some((filter) => filter.dimension === focus.dimension)) plan.filters.push(focus);
}

/**
 * The plan for a question.
 *
 * @param {string} question as the trader wrote it
 * @param {object} [options]
 * @param {Date} [options.now]
 * @param {object[]} [options.known] from knownNames()
 * @param {object|null} [options.previous] the plan of the last answer, with the group it
 *   was mostly about in `focus`, so that "ומה עם ETH?" and "ולמה?" can go on from there
 * @returns {{ topic: string, dims: string[], metric: string|null, order: string|null,
 *   period: object, before: object|null, filters: object[], only: string[]|null,
 *   limit: number|null, latest: boolean, why: boolean, terms: { said: string, any: string[] }[],
 *   missing: string[], clear: boolean, goesOn: boolean }} `goesOn` when the question makes
 *   sense only after the last one
 */
export function planQuestion(question, { now = new Date(), known = [], previous = null } = {}) {
  const plan = {
    topic: 'help', dims: [], metric: null, order: null, period: ALL_TIME, before: null, filters: [],
    only: null, limit: null, latest: false, why: false, terms: [], missing: [], clear: true, goesOn: false,
  };
  const text = normalize(question);
  const words = trim(text);
  if (THANKS.test(words)) return { ...plan, topic: 'thanks' };
  if (!words || GREETING.test(words) || HELP.test(words)) return plan;
  if (MARKET.test(words)) return { ...plan, topic: 'market' };
  if (BACKTEST.test(words)) return { ...plan, topic: 'backtest' };

  const { periods, rest: undated } = findPeriods(text, now);
  const { found, missing, rest: unnamed } = findNames(undated, known, isCommon);
  const rest = trim(unnamed);
  const asked = readDimensions(rest);
  const filters = pickFilters(found, asked.map(({ id }) => id));
  const rivals = readRivals(filters);
  const dims = rivals ? [rivals.dimension] : asked
    .filter(({ id, all }) => all || !filters.some((filter) => filter.dimension === id))
    .map(({ id }) => id).slice(0, 3);
  const metric = METRIC_WORDS.find(([, pattern]) => pattern.test(rest))?.[0] || null;
  const order = readOrder(rest);

  const topic = readTopic(rest, { dims, filters, metric, order, periods, rivals });
  Object.assign(plan, {
    topic,
    dims,
    metric,
    order: IMPROVE.test(rest) ? 'worst' : order || (MOST.test(rest) ? 'most' : null),
    filters: filters.filter((filter) => !dims.includes(filter.dimension)),
    only: rivals?.keys || null,
    limit: readLimit(rest) || (topic === 'trades' && SINGLE.test(rest) ? 1 : null),
    latest: LATEST.test(rest),
    missing,
  });
  if (periods.length) [plan.period] = periods;
  if (plan.topic === 'notes') {
    // "מה כתבתי על פומו" looks for the word. "מה כתבתי על BTC" reads the notes of those trades.
    const said = found.filter(({ entries }) => entries.every((entry) => MARKED.includes(entry.dimension)));
    const other = rest.split(' ').filter((term) => term.length > 2 && !STOP_WORDS.has(term) && !LOSE.test(term) && !WIN.test(term));
    // Shown the way the trader wrote it: "FOMO", and not "fomo".
    const written = (term) => {
      const at = question.toLowerCase().indexOf(term);
      return at < 0 ? term : question.slice(at, at + term.length);
    };
    plan.terms = [
      ...said.map(({ name, entries }) => ({ said: written(name), any: [...new Set(entries.flatMap((entry) => [...entry.own, ...entry.said]))] })),
      ...other.map((term) => ({ said: written(term), any: [term] })),
    ];
    plan.filters = plan.filters.filter((filter) => !MARKED.includes(filter.dimension));
  }

  const nothingNew = !plan.topic && !filters.length && !periods.length && !missing.length;
  if (previous && !nothingNew) goOn(plan, previous, rest, periods);
  if (!plan.topic) Object.assign(plan, { topic: 'overview', clear: !nothingNew });
  if (plan.topic === 'change') Object.assign(plan, compared(text, periods, plan.period, now));
  plan.why = WHY.test(rest);
  return plan;
}
