import { GUIDANCE_CHAT_WELCOME } from '../guidanceName';
import { journalText } from '../journalBooks';
import { inTrades } from './groups';
import { namesOfGroup } from './names';
import { dayText, periodDates, whenText } from './periods';
import { dimensionOf, readRows } from './rows';
import { MIN_SAMPLE } from './text';
import { change } from './topicChange';
import { afterLoss, frequency, notes, openTrades, trades } from './topicTrades';
import { MONEY_TOPICS } from './topics';

// Answers a plan (see question.js) from the trader's own trades. Every number and every
// conclusion is made in code: the short answer, the table under it, what it is based on,
// and the facts the AI may explain. The AI gets nothing else.

const TOPICS = { ...MONEY_TOPICS, change, afterLoss, frequency, trades, notes };

const FIXED = {
  help: GUIDANCE_CHAT_WELCOME,
  thanks: 'בשמחה. אפשר להמשיך לשאול.',
  market: 'התשובות כאן הן רק מהעסקאות שלך, ולכן אין כאן מחירים, תחזיות או המלצות קנייה ומכירה. אפשר לשאול למשל איך אתה סוחר בנכס מסוים.',
  backtest: 'בשלב הזה התשובות הן מהעסקאות ביומן, ועדיין לא מהבקטסטים. את תוצאות הבקטסט אפשר לראות בעמוד הבקטסט.',
};

const closedText = (n) => (n === 1 ? 'עסקה סגורה אחת' : `${n.toLocaleString('en-US')} עסקאות סגורות`);

/** From the first to the last trade that was read. Rows are oldest first. */
function span(rows) {
  const dates = rows.map((row) => row.closed).filter(Boolean);
  if (!dates.length) return '';
  const [first, last] = [dayText(dates[0]), dayText(dates[dates.length - 1])];
  return first === last ? first : `${first} - ${last}`;
}

/**
 * The answer to a plan, from the trades that are passed in and nothing else.
 *
 * @param {object[]} trades the chosen journal of the signed-in user, or all the journals
 * @param {object} plan from planQuestion()
 * @param {{ now?: Date, journalName?: string, many?: boolean }} [options] `many` is for more
 *   than one journal
 * @returns {{ topic: string, answer: string, table: object|null, basis: string[],
 *   caveats: string[], facts: string[], excerpts: string[], entities: object[],
 *   times: object|null, focus: object|null, ai: boolean }} `basis` is what the answer is
 *   based on. `focus` is the group it is mostly about, for the next question. `ai` is
 *   false when there is nothing for the AI to explain.
 */
export function answerFromData(trades, plan, { now = new Date(), journalName = '', many = false } = {}) {
  let { topic } = plan;
  const journal = journalName ? [journalText(journalName)] : [];
  const here = many ? 'ביומנים שלך' : 'ביומן הזה';
  const pack = ({ answer, focus = null, ...parts }) => ({
    topic, table: null, basis: [], caveats: [], facts: [], excerpts: [], entities: [], times: null, ai: true, ...parts,
    answer: answer.join(' '),
    focus: focus ? { dimension: focus.dimension.id, keys: [focus.name] } : null,
  });
  if (FIXED[topic]) return pack({ answer: [FIXED[topic]], ai: false });
  if (topic === 'open') {
    const open = openTrades(trades, here);
    return pack({ ...open, basis: [...open.basis, ...journal], ai: false });
  }

  const all = readRows(trades);
  const nothing = (...answer) => pack({ answer, ai: false, basis: [closedText(all.length), span(all), ...journal].filter(Boolean) });
  if (!all.length) return nothing(`אין עדיין עסקאות סגורות ${here}, ולכן אין נתונים לענות מהם.`, 'אחרי שתסגור עסקאות אפשר לשאול שוב.');
  if (plan.missing.length) return nothing(`אין ${here} עסקאות סגורות ב-${plan.missing.join(', ')}, ולכן אין נתונים לענות מהם.`);

  const inPeriod = ({ from, to }) => (from ? all.filter(({ closed }) => closed && closed >= from && closed < to) : all);
  const belongs = (row) => plan.filters.every(({ dimension, keys }) => dimensionOf(dimension).read(row).some((name) => keys.includes(name)));
  const dated = inPeriod(plan.period);
  const rows = dated.filter(belongs);
  const before = plan.before ? inPeriod(plan.before).filter(belongs) : [];
  const chosen = plan.filters.map(({ dimension, keys }) => keys.map((name) => dimensionOf(dimension).at(name)).join(' או ')).join(' ');
  const scope = [chosen, whenText(plan.period)].filter(Boolean).join(' ');

  if (!rows.length && !before.length) {
    const last = all[all.length - 1].closed;
    return nothing(`אין עסקאות סגורות ${scope}.`, ...(!dated.length && last ? [`העסקה האחרונה שנסגרה היא מ-${dayText(last)}.`] : []));
  }

  if (topic === 'why') topic = rows.reduce((total, { amount }) => total + (amount || 0), 0) > 0 ? 'win' : 'lose';
  const found = TOPICS[topic]({
    plan: { ...plan, topic }, now, rows, before, chosen, scope,
    // The chosen groups by name, everything they are called, and the trades outside them.
    short: plan.filters.flatMap(({ keys }) => keys).join(', '),
    said: plan.filters.flatMap(({ dimension, keys }) => keys.flatMap((key) => namesOfGroup(dimension, key))),
    rest: plan.filters.length ? dated.filter((row) => !belongs(row)) : null,
  });
  const caveats = [...(found.caveats || [])];
  const noAmount = rows.filter((row) => row.amount === null).length;
  if (noAmount) caveats.push(`${inTrades(noAmount)} הסכום במטבע אחר, ולכן ${noAmount === 1 ? 'היא נספרת' : 'הן נספרות'} בלי הסכום`);
  if (rows.length < MIN_SAMPLE && !['change', 'trades'].includes(topic)) caveats.push(`מדגם קטן: פחות מ-${MIN_SAMPLE} עסקאות, ולכן אין להסיק מזה`);

  const checked = (list, period) => [closedText(list.length), period.from ? periodDates(period, now) : span(list)].filter(Boolean);
  return pack({
    ...found, caveats,
    answer: plan.clear ? found.answer : ['לא היה ברור מהשאלה מה לבדוק, ולכן זו התמונה הכללית.', ...found.answer],
    basis: [
      ...checked(rows, plan.period),
      ...(topic === 'change' ? [`לעומת ${checked(before, plan.before).join(', ')}`] : []),
      ...plan.filters.map(({ dimension, keys }) => `${dimensionOf(dimension).one}: ${keys.join(', ')}`),
      ...journal,
    ],
  });
}
