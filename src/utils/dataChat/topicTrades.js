import { isClosedTrade } from '../calculations';
import { directionLabelHe } from '../coachCopy';
import { mistakeLabel } from '../tagMistakeStats';
import { tradeEntryDate } from '../tradeDates';
import { asStringList } from '../tradeLists';
import {
  REST, SHOWN, SUMMARY, entityOf, factLine, first, groupTable, has, inTrades, makeGroup, markEnds,
  numberOf, onDays, summary, tradesText, wholeAndRest, winsAndLosses, write,
} from './groups';
import { namesOfGroup } from './names';
import { dayText } from './periods';
import { metricText } from './rows';
import { about, listText, normalize } from './text';

// The questions about habits, single trades and notes. The same shape as in topics.js.

/* ---------- habits ---------- */

// The trades that were opened when the last trade closed before them was a loss, against
// the others. A trade with nothing closed before it is in neither.
export function afterLoss(context) {
  const { rows, scope } = context;
  const { whole } = wholeAndRest(context);
  const after = [];
  const others = [];
  for (const row of rows) {
    let last = null;
    if (row.entered) for (const other of rows) if (other !== row && other.closed && other.closed < row.entered) last = other;
    if (last) (last.trade.result === 'loss' ? after : others).push(row);
  }
  if (!after.length) return { answer: [about(scope, 'אין עסקאות שנפתחו אחרי הפסד.')], ai: false };
  const groups = markEnds([
    makeGroup('אחרי הפסד', after, { names: ['אחרי הפסד', 'אחרי הפסדים', 'לאחר הפסד', 'אחרי עסקה מפסידה'] }),
    makeGroup('אחרי עסקה שלא הפסידה', others, { names: ['אחרי עסקה שלא הפסידה', 'אחרי עסקאות שלא הפסידו'] }),
  ].filter((group) => group.stats.count), SHOWN);
  const answer = groups.map((group, i) => about(i ? '' : scope, `${group.name}: ${summary(group)}${group.small ? ' (מדגם קטן)' : ''}.`));
  if (groups.length > 1 && groups.every((group) => !group.small && has(group.stats.avg))) {
    const [a, b] = groups.map((group) => group.stats.avg);
    answer.push(`אחרי הפסד התוצאה הממוצעת שלך ${a < b ? 'חלשה יותר' : a > b ? 'לא נחלשת' : 'זהה'}.`);
  }
  return {
    answer,
    facts: [whole, ...groups].map((group) => factLine(group)),
    entities: [whole, ...groups].map((group) => entityOf(group)),
    caveats: ['"אחרי הפסד" הוא כשהעסקה האחרונה שנסגרה לפני הכניסה הייתה מפסידה'],
    table: groupTable('מתי', groups, SHOWN.slice(0, 5)),
  };
}

const LOADS = [[1, 2, '1-2 עסקאות ביום'], [3, 4, '3-4 עסקאות ביום'], [5, Infinity, '5 עסקאות ומעלה ביום']];
const PACE = [...SUMMARY, 'days', 'perDay'];

/** How often the trader trades, and whether busy days are worse. */
export function frequency(context) {
  const { rows, scope } = context;
  const { whole } = wholeAndRest(context);
  const days = new Map();
  for (const row of rows) if (row.closed) days.set(dayText(row.closed), [...(days.get(dayText(row.closed)) || []), row]);
  const groups = markEnds(LOADS
    .map(([from, to, name]) => makeGroup(name, [...days.values()].filter((list) => list.length >= from && list.length <= to).flat()))
    .filter((group) => group.stats.count), SHOWN);
  const solid = groups.filter((group) => !group.small && has(group.stats.avg));
  const answer = [about(scope, `סחרת ${onDays(whole.stats.days)}, בממוצע ${write(whole, 'perDay')} עסקאות ביום מסחר.`)];
  if (solid.length > 1) {
    const [top, bottom] = [first(solid, 'avg'), first(solid, 'avg', false)];
    answer.push(`הממוצע לעסקה הגבוה ביותר הוא בימים של ${top.name} (${write(top, 'avg')}), והנמוך ביותר בימים של ${bottom.name} (${write(bottom, 'avg')}).`);
  } else if (groups.length) answer.push('אין עדיין מספיק ימים עמוסים ורגועים כדי להשוות ביניהם.');
  return {
    answer,
    facts: [factLine(whole, PACE), 'לפי מספר העסקאות באותו יום:', ...groups.map((group) => factLine(group))],
    entities: [entityOf(whole, PACE), ...groups.map((group) => entityOf(group))],
    table: groupTable('עומס ביום', groups, SHOWN.slice(0, 4)),
  };
}

/* ---------- single trades and notes ---------- */

const MAX_ROWS = 8;
const MAX_NOTES = 12;
const NOTE_LENGTH = 160;

const noteTexts = ({ trade }) => [trade.entryReason, trade.notes].map((value) => String(value ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
function excerpt(row) {
  const text = noteTexts(row).join(' / ');
  return text.length > NOTE_LENGTH ? `${text.slice(0, NOTE_LENGTH).trimEnd()}...` : text;
}
const assetOf = ({ trade }) => String(trade.pair || trade.symbol || '-').trim().toUpperCase();
const tradeLabel = (row) => `${assetOf(row)} ${directionLabelHe(row.trade.direction)}`.trim();
const amountCell = ({ amount }) => ({ text: has(amount) ? metricText('net', amount) : '-', ...(amount ? { tone: amount > 0 ? 'profit' : 'loss' } : {}) });
const dateCell = (date) => ({ text: date ? dayText(date) : '-' });
const ofOrder = (rows, order) => (order ? rows.filter(({ trade }) => trade.result === (order === 'best' ? 'win' : 'loss')) : rows);
const orderOf = ({ order }) => (['best', 'worst'].includes(order) ? order : '');

/** The newest trades with a note. */
const noted = (rows) => rows.filter((row) => noteTexts(row).length).slice(-MAX_NOTES).reverse();
/** Their notes, each with the trade it was written on. */
export function notesOf(rows) {
  return noted(rows)
    .map((row) => `- ${row.closed ? `${dayText(row.closed)} ` : ''}${tradeLabel(row)}${has(row.amount) ? ` (${metricText('net', row.amount)})` : ''}: ${excerpt(row)}`);
}

const LIST_NAMES = {
  latest: ['העסקה האחרונה', 'העסקאות האחרונות'],
  latestbest: ['העסקה המנצחת האחרונה', 'הרווחים האחרונים'],
  latestworst: ['העסקה המפסידה האחרונה', 'ההפסדים האחרונים'],
  best: ['העסקה הטובה ביותר', 'הרווחים הגדולים'],
  worst: ['העסקה הגרועה ביותר', 'ההפסדים הגדולים'],
};

const describe = (row) => `${tradeLabel(row)}${row.closed ? ` מ-${dayText(row.closed)}` : ''}${has(row.amount) ? `, ${metricText('net', row.amount)}` : ''}${has(row.r) ? ` (${metricText('avgR', row.r)})` : ''}`;
function tradeFact(row) {
  const { strategy, timeframe, mistakes } = row.trade;
  const marked = asStringList(mistakes).map(mistakeLabel);
  return `- ${[
    describe(row), strategy && `אסטרטגיה ${strategy}`, timeframe && `טווח זמן ${timeframe}`, marked.length && `טעויות שסומנו: ${marked.join(', ')}`,
  ].filter(Boolean).join(', ')}`;
}
const tradeDate = ({ closed }) => (closed ? [dayText(closed)] : []);
const tradeEntity = (row, end) => ({
  names: [...namesOfGroup('asset', assetOf(row)), ...tradeDate(row)],
  small: false, highest: [], lowest: [], ...end,
  numbers: [...(has(row.amount) ? [numberOf('net', row.amount)] : []), ...(has(row.r) ? [{ ...numberOf('avgR', row.r), id: 'r' }] : [])],
});

export function trades({ plan, rows, scope, said }) {
  const order = orderOf(plan);
  const latest = plan.latest || !order;
  const wanted = ofOrder(rows, order);
  const sorted = latest ? [...wanted].reverse() : wanted.filter(({ amount }) => amount !== null).sort((a, b) => (order === 'best' ? b.amount - a.amount : a.amount - b.amount));
  const list = sorted.slice(0, plan.limit || 5);
  if (!list.length) return { answer: [about(scope, `אין עסקאות ${order === 'best' ? 'מנצחות' : 'מפסידות'}.`)], ai: false };

  const [one, many] = LIST_NAMES[`${latest ? 'latest' : ''}${order}`];
  const title = list.length === 1 ? one : `${list.length} ${many}`;
  const together = makeGroup(title, list, { names: ['סך הכל', 'ביחד', 'יחד', ...said] });
  const ids = ['count', 'net', 'avg', 'wins', 'losses'];
  const all = { ...entityOf(together, ids), small: false };
  // The first of the list is the biggest one, when that is what was asked.
  const end = (i) => (i || latest ? {} : { best: { highest: ['net'] }, worst: { lowest: ['net'] } }[order]);
  return {
    answer: [about(scope, list.length === 1
      ? `${one} שלך היא ${describe(list[0])}.`
      : `${title} שלך: ${has(together.stats.net) ? `נטו ${write(together, 'net')} ביחד` : 'בלי סכום בדולרים'}${order ? '' : `, ${winsAndLosses(together)}`}.`)],
    facts: [
      `${title}:`, ...list.map(tradeFact),
      ...(list.length > 1 ? [factLine({ ...together, small: false }, ids, 'ביחד')] : []),
    ],
    entities: [...(list.length > 1 ? [all] : []), ...list.map((row, i) => tradeEntity(row, end(i)))],
    excerpts: list.length <= 3 ? notesOf([...list].reverse()) : [],
    table: {
      head: ['תאריך', 'נכס', 'כיוון', 'נטו', 'R'],
      rows: list.map((row) => [
        dateCell(row.closed), { text: assetOf(row) }, { text: directionLabelHe(row.trade.direction) || '-' },
        amountCell(row), { text: has(row.r) ? metricText('avgR', row.r) : '-' },
      ]),
    },
  };
}

export function notes(context) {
  const { plan, scope } = context;
  const { terms } = plan;
  const wanted = ofOrder(context.rows, orderOf(plan));
  const written = wanted.filter((row) => noteTexts(row).length);
  if (!written.length) return { answer: [about(scope, 'אין הערות או סיבות כניסה בעסקאות האלה.')], ai: false };
  const hits = (row) => {
    const text = normalize(noteTexts(row).join(' '));
    return terms.filter((term) => term.any.some((name) => text.includes(name))).length;
  };
  const all = written.filter((row) => hits(row) === terms.length);
  const matches = all.length ? all : written.filter((row) => hits(row) > 0);
  const words = terms.map((term) => `"${term.said}"`).join(all.length ? ' ו-' : ' או ');
  if (!matches.length) return { answer: [about(scope, `לא נמצאו הערות עם ${words}. יש הערות ${inTrades(written.length)}.`)], ai: false };

  const { whole } = wholeAndRest({ ...context, rows: wanted });
  const names = terms.flatMap((term) => [term.said, ...term.any]);
  const group = makeGroup(terms.length ? `עסקאות עם ${words} בהערות` : 'עסקאות עם הערות', matches, { names: ['עסקאות עם הערות', 'הערות', 'כאלה', 'האלה', ...names] });
  const others = terms.length ? wanted.filter((row) => !matches.includes(row)) : [];
  const groups = [whole, group, ...(others.length ? [makeGroup(REST, others)] : [])];
  return {
    answer: [
      about(scope, terms.length
        ? `${words} ${terms.length > 1 ? 'מופיעים' : 'מופיע'} בהערות של ${tradesText(matches.length)}: ${summary(group, { count: false })}${group.small ? ' (מדגם קטן)' : ''}.`
        : `יש הערות ${inTrades(matches.length)}, ובטבלה האחרונות שבהן.`),
      ...groups.slice(2).map((other) => `${other.name}: ${summary(other)}.`),
    ],
    facts: groups.map((one) => factLine(one)),
    // A single trade goes by its date. The name of its asset says nothing about all the others.
    entities: [...groups.map((one) => entityOf(one)), ...noted(matches).map((row) => ({ ...tradeEntity(row), names: tradeDate(row) }))],
    excerpts: notesOf(matches),
    table: {
      head: ['תאריך', 'נכס', 'נטו', 'מה כתבת'],
      rows: noted(matches).map((row) => [dateCell(row.closed), { text: assetOf(row) }, amountCell(row), { text: excerpt(row), wide: true }]),
    },
  };
}

/** Open trades have no result yet, so there is nothing to add up. */
export function openTrades(all, here = 'ביומן הזה') {
  const rows = (all || []).filter((trade) => trade?.status === 'open' && !isClosedTrade(trade))
    .map((trade) => ({ trade, entered: tradeEntryDate(trade) }))
    .sort((a, b) => (b.entered?.getTime() ?? 0) - (a.entered?.getTime() ?? 0));
  if (!rows.length) return { answer: [`אין כרגע עסקאות פתוחות ${here}.`], basis: ['אין עסקאות פתוחות'] };
  const count = rows.length === 1 ? 'עסקה פתוחה אחת' : `${rows.length} עסקאות פתוחות`;
  return {
    answer: [
      `יש לך ${count}: ${listText(rows.slice(0, MAX_ROWS).map(tradeLabel))}${rows.length > MAX_ROWS ? ' ועוד' : ''}.`,
      'התוצאה של עסקה פתוחה עוד לא סופית, ולכן היא לא נכללת בתשובות כאן.',
    ],
    basis: [count],
    table: {
      head: ['תאריך כניסה', 'נכס', 'כיוון'],
      rows: rows.slice(0, 20).map((row) => [dateCell(row.entered), { text: assetOf(row) }, { text: directionLabelHe(row.trade.direction) || '-' }]),
    },
  };
}
