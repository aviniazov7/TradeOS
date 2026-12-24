import {
  calculateAvgDuration, calculateCurrentStreak, calculateExpectancy, calculateMaxStreaks,
  calculateProfitFactor, computeDrawdown, initialRiskUsd, isClosedTrade, localDayKey,
  safePnl, signedTradeR, winRateOf,
} from '../calculations';
import { directionLabelHe } from '../coachCopy';
import { EMOTION_LABELS } from '../constants';
import { formatDuration } from '../formatters';
import { getSessionFromDate } from '../sessions';
import { effectiveSetups, setupLabel } from '../setupStats';
import { formatPnlText, formatRText } from '../signedNumbers';
import { mistakeLabel, tagLabel } from '../tagMistakeStats';
import { sumTradeCosts } from '../tradeCosts';
import { coerceTradeDate, tradeEntryDate, tradeExitDate } from '../tradeDates';
import { asStringList } from '../tradeLists';
import { dayText, monthText } from './periods';
import { MIN_SAMPLE } from './text';

// The closed trades of one journal, ready for the data chat: how to split them into
// groups and how to add a group up. Every number the chat shows is made here, with
// the same definitions as the statistics pages.

export const WEEKDAYS = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'יום שבת'];
const text = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
const one = (value) => (text(value) ? [text(value)] : []);
const pad = (n) => String(n).padStart(2, '0');

// A trade that was opened with a trading plan keeps how much of its checklist was marked.
const planKept = ({ checklistAdherence: marked }) => (Number.isFinite(marked)
  ? [marked >= 100 ? 'כל הסעיפים סומנו' : 'חלק מהסעיפים סומנו']
  : []);

/**
 * What trades can be split by. `read` gives the names a trade falls under (none when
 * the trader left it empty), and `at` says where a group is ("בסשן London"). `main`
 * marks the splits an open question looks through, and `fact` the ones where a single
 * trade is already an answer ("what was my best day").
 */
export const DIMENSIONS = [
  { id: 'asset', one: 'נכס', the: 'הנכס', main: true, at: (name) => `בנכס ${name}`, read: ({ trade }) => one(text(trade.pair || trade.symbol).toUpperCase()) },
  { id: 'strategy', one: 'אסטרטגיה', the: 'האסטרטגיה', female: true, main: true, at: (name) => `באסטרטגיה ${name}`, read: ({ trade }) => one(trade.strategy) },
  { id: 'setup', one: 'טריגר כניסה', the: 'טריגר הכניסה', main: true, at: (name) => `בטריגר ${name}`, read: ({ trade }) => effectiveSetups(trade).map(setupLabel) },
  { id: 'session', one: 'סשן', the: 'הסשן', main: true, at: (name) => `בסשן ${name}`, read: ({ trade }) => one(trade.session || getSessionFromDate(trade.entryDate, { fallback: '' })) },
  { id: 'weekday', one: 'יום בשבוע', the: 'היום בשבוע', main: true, at: (name) => `ב${name}`, read: ({ closed }) => (closed ? [WEEKDAYS[closed.getDay()]] : []) },
  { id: 'hour', one: 'שעת כניסה', the: 'שעת הכניסה', female: true, main: true, at: (name) => `בשעות ${name}` },
  { id: 'direction', one: 'כיוון', the: 'הכיוון', main: true, at: (name) => `ב${name}`, read: ({ trade }) => one(directionLabelHe(trade.direction)) },
  { id: 'timeframe', one: 'טווח זמן', the: 'טווח הזמן', main: true, at: (name) => `בטווח הזמן ${name}`, read: ({ trade }) => one(trade.timeframe) },
  { id: 'marketRegime', one: 'מצב שוק', the: 'מצב השוק', main: true, at: (name) => `במצב השוק ${name}`, read: ({ trade }) => one(trade.marketRegime) },
  { id: 'setupType', one: 'סוג סטאפ', the: 'סוג הסטאפ', main: true, at: (name) => `בסוג הסטאפ ${name}`, read: ({ trade }) => one(trade.setupType) },
  { id: 'directionBias', one: 'כיוון צפוי', the: 'הכיוון הצפוי', at: (name) => `בכיוון הצפוי ${name}`, read: ({ trade }) => one(trade.directionBias) },
  { id: 'mistake', one: 'טעות', the: 'הטעות', female: true, at: (name) => `בעסקאות עם הטעות "${name}"`, read: ({ trade }) => asStringList(trade.mistakes).map(mistakeLabel) },
  { id: 'tag', one: 'תגית', the: 'התגית', female: true, at: (name) => `בעסקאות עם התגית "${name}"`, read: ({ trade }) => asStringList(trade.tags).map(tagLabel) },
  { id: 'emotion', one: 'רגש לפני הכניסה', the: 'הרגש לפני הכניסה', at: (name) => `בעסקאות עם הרגש "${name}"`, read: ({ trade }) => one(EMOTION_LABELS[trade.emotionBefore] || trade.emotionBefore) },
  { id: 'plan', one: 'עמידה בתוכנית', the: 'העמידה בתוכנית', female: true, at: (name) => `בעסקאות שבהן ${name}`, read: ({ trade }) => planKept(trade) },
  { id: 'month', one: 'חודש', the: 'החודש', fact: true, at: (name) => `ב${name}`, read: ({ closed }) => (closed ? [monthText(closed)] : []) },
  { id: 'date', one: 'יום מסחר', the: 'יום המסחר', fact: true, at: (name) => `ב-${name}`, read: ({ closed }) => (closed ? [dayText(closed)] : []) },
];
export const dimensionOf = (id) => DIMENSIONS.find((dimension) => dimension.id === id);

/**
 * The closed trades as rows, oldest first. `amount` is the net P&L in dollars. An
 * instrument quoted in another currency has no dollar amount and no R here.
 */
export function readRows(trades) {
  return (trades || []).filter(isClosedTrade).map((trade) => {
    const quote = trade.contract?.currency;
    const inDollars = !quote || quote === 'USD';
    return {
      trade,
      closed: tradeExitDate(trade) || tradeEntryDate(trade),
      entered: coerceTradeDate(trade.entryDate),
      amount: inDollars ? safePnl(trade) : null,
      r: inDollars ? signedTradeR(trade) : null,
    };
  }).sort((a, b) => (a.closed?.getTime() ?? 0) - (b.closed?.getTime() ?? 0));
}

// Hours of entry in blocks. A time of exactly midnight is a date that was imported
// without an hour.
const hourBlocks = (size) => ({ entered }) => {
  if (!entered || (!entered.getHours() && !entered.getMinutes() && !entered.getSeconds())) return [];
  const start = Math.floor(entered.getHours() / size) * size;
  return [`${pad(start)}:00-${pad((start + size) % 24)}:00`];
};

function split(rows, read) {
  const groups = new Map();
  const unnamed = [];
  for (const row of rows) {
    const names = read(row);
    if (!names.length) unnamed.push(row);
    for (const name of names) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(row);
    }
  }
  return { groups, unnamed };
}

/** The rows under each name of a dimension, and the rows that have none. */
export function splitBy(rows, id) {
  if (id !== 'hour') return split(rows, dimensionOf(id).read);
  // Single hours when enough of them have a real sample, wider blocks when not.
  const tries = [1, 2, 4].map((size) => split(rows, hourBlocks(size)));
  return tries.find(({ groups }) => [...groups.values()].filter((group) => group.length >= MIN_SAMPLE).length > 1) || tries[2];
}

const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => (values.length ? sum(values) / values.length : null);
const cents = (value) => (value === null ? null : Math.round(value * 100) / 100 + 0);

/** Every number of a group of rows (oldest first). Null is a number that is not known. */
export function measure(rows) {
  const of = (result) => rows.filter(({ trade }) => trade.result === result);
  const wins = of('win');
  const losses = of('loss');
  const known = rows.filter((row) => row.amount !== null);
  const amounts = known.map((row) => row.amount);
  const trades = known.map((row) => ({ result: row.trade.result, netPnl: row.amount }));
  const amountsOf = (list) => list.filter((row) => row.amount !== null).map((row) => row.amount);
  const rs = rows.map((row) => row.r).filter((r) => r !== null);
  const risks = known.map((row) => initialRiskUsd(row.trade)).filter((risk) => risk > 0);
  const days = new Set(rows.filter((row) => row.closed).map((row) => localDayKey(row.closed))).size;
  const streaks = calculateMaxStreaks(rows.map((row) => row.trade));
  const ms = calculateAvgDuration(rows.map((row) => row.trade));
  const has = known.length > 0;
  return {
    count: rows.length,
    wins: wins.length,
    losses: losses.length,
    even: rows.length - wins.length - losses.length,
    net: has ? cents(sum(amounts)) : null,
    avg: has ? cents(mean(amounts)) : null,
    expectancy: has ? cents(calculateExpectancy(trades)) : null,
    gain: has ? cents(sum(amounts.filter((value) => value > 0))) : null,
    loss: has ? cents(sum(amounts.filter((value) => value < 0))) : null,
    avgWin: cents(mean(amountsOf(wins))),
    avgLoss: cents(mean(amountsOf(losses))),
    best: has ? cents(Math.max(...amounts)) : null,
    worst: has ? cents(Math.min(...amounts)) : null,
    winRate: wins.length + losses.length ? winRateOf(wins.length, losses.length) : null,
    // Without a losing trade there is nothing to divide by.
    profitFactor: has && amounts.some((value) => value < 0) ? calculateProfitFactor(trades) : null,
    drawdown: has ? cents(computeDrawdown(amounts).maxDrawdownAbs) : null,
    lossStreak: streaks.maxLoss,
    winStreak: streaks.maxWin,
    totalR: rs.length ? sum(rs) : null,
    avgR: mean(rs),
    withR: rs.length,
    fees: cents(sumTradeCosts(rows.map((row) => row.trade))),
    risk: cents(mean(risks)),
    hours: ms > 0 ? ms / 3600000 : null,
    days,
    perDay: days ? rows.length / days : null,
    known: known.length,
  };
}

export const currentStreak = (rows) => calculateCurrentStreak(rows.map((row) => row.trade));

const money = (value) => (value === 0 ? '$0.00' : formatPnlText(value));
const plainMoney = (value) => formatPnlText(Math.abs(value)).slice(1);

/** The name of each number, and how it is written. `good` is the side that is better. */
export const METRICS = {
  count: { label: 'עסקאות', unit: 'count' },
  wins: { label: 'מנצחות', unit: 'count' },
  losses: { label: 'מפסידות', unit: 'count' },
  net: { label: 'נטו', unit: 'money', good: 1 },
  avg: { label: 'ממוצע לעסקה', unit: 'money', good: 1 },
  winRate: { label: 'אחוז הצלחה', unit: 'percent', good: 1 },
  profitFactor: { label: 'מקדם רווח', unit: 'ratio', good: 1 },
  expectancy: { label: 'תוחלת לעסקה', unit: 'money', good: 1 },
  gain: { label: 'סך הרווחים', unit: 'money', good: 1 },
  loss: { label: 'סך ההפסדים', unit: 'money', good: 1 },
  avgWin: { label: 'רווח ממוצע בעסקה מנצחת', unit: 'money', good: 1 },
  avgLoss: { label: 'הפסד ממוצע בעסקה מפסידה', unit: 'money', good: 1 },
  best: { label: 'הרווח הגדול ביותר בעסקה', unit: 'money', good: 1 },
  worst: { label: 'ההפסד הגדול ביותר בעסקה', unit: 'money', good: 1 },
  avgR: { label: 'R ממוצע', unit: 'r', good: 1 },
  totalR: { label: 'סך R', unit: 'r', good: 1 },
  drawdown: { label: 'ירידה מקסימלית', unit: 'cost', good: -1 },
  lossStreak: { label: 'רצף הפסדים מקסימלי', unit: 'count', good: -1 },
  winStreak: { label: 'רצף רווחים מקסימלי', unit: 'count', good: 1 },
  fees: { label: 'עמלות וסוואפ', unit: 'cost', good: -1 },
  risk: { label: 'סיכון ממוצע לעסקה', unit: 'cost' },
  withR: { label: 'עסקאות עם סטופ לוס', unit: 'count' },
  hours: { label: 'משך החזקה ממוצע', unit: 'time' },
  days: { label: 'ימי מסחר', unit: 'count' },
  perDay: { label: 'עסקאות ביום מסחר', unit: 'ratio' },
};

const WRITERS = {
  count: (value) => value.toLocaleString('en-US'),
  money,
  cost: plainMoney,
  percent: (value) => `${value.toFixed(1)}%`,
  ratio: (value) => value.toFixed(2),
  r: (value) => formatRText(Math.round(value * 100) / 100),
  time: formatDuration,
};

/** A number as it is shown everywhere in the chat. '' when it is not known. */
export function metricText(id, value) {
  return value === null || value === undefined ? '' : WRITERS[METRICS[id].unit](value);
}

/**
 * The value a trader sees, rounded the way it is written. A change between two numbers
 * is counted from these, so that 1.50 against 0.70 is always 0.80.
 */
export function shownValue(id, value) {
  const { unit } = METRICS[id];
  if (unit === 'time') return parseFloat(metricText(id, value));
  const places = { count: 0, percent: 1 }[unit] ?? 2;
  return Number(value.toFixed(places)) + 0;
}
