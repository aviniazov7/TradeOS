import { namesOfGroup } from './names';
import { DIMENSIONS, METRICS, measure, metricText, shownValue, splitBy } from './rows';
import { MIN_SAMPLE, listText, normalize } from './text';

// Groups of trades, and the three ways the data chat writes one: a sentence for the
// trader, a table row under the answer, and a line of facts for the AI.

/** The numbers of a group, in the order they are read. */
export const SHOWN = ['count', 'net', 'avg', 'winRate', 'profitFactor', 'avgR'];
/** The numbers of all the trades together. */
export const SUMMARY = [...SHOWN, 'drawdown', 'lossStreak'];
const TOTAL = 'סך הכל';
export const REST = 'שאר העסקאות';

export const has = (value) => value !== null && value !== undefined;
export const tradesText = (n) => (n === 1 ? 'עסקה אחת' : `${n.toLocaleString('en-US')} עסקאות`);
export const inTrades = (n) => (n === 1 ? 'בעסקה אחת' : `ב-${n.toLocaleString('en-US')} עסקאות`);
export const write = (group, id) => metricText(id, group.stats[id]);

/**
 * Rows that are added up together.
 * @param {string} name as it is shown
 * @param {object[]} rows
 * @param {{ dimension?: object|null, names?: string[] }} [options] the split the name is
 *   from, or everything a group that is not from one is called
 */
export function makeGroup(name, rows, { dimension = null, names = [name] } = {}) {
  const stats = measure(rows);
  return {
    name, dimension, stats,
    small: stats.count < MIN_SAMPLE,
    at: dimension ? dimension.at(name) : name,
    names: dimension ? namesOfGroup(dimension.id, name) : names.map(normalize),
    // The numbers this group is the highest or the lowest in, see markEnds().
    highest: [], lowest: [],
  };
}

/** All the trades a question is about, and the others of the same period when it is about some. */
export function wholeAndRest({ rows, rest, short, said }) {
  const whole = makeGroup(short || TOTAL, rows, { names: [TOTAL, ...said] });
  const other = rest?.length ? makeGroup(REST, rest, { names: [REST, 'יתר העסקאות', 'העסקאות האחרות', 'כל השאר'] }) : null;
  return { whole, other };
}

/** The groups of a split, and how many trades have no name in it. */
export function groupsOf(rows, dimension) {
  const { groups, unnamed } = splitBy(rows, dimension.id);
  return { groups: [...groups].map(([name, members]) => makeGroup(name, members, { dimension })), unnamed: unnamed.length };
}

/** Enough trades to conclude something. One day or one month is a fact with any number. */
export const isSolid = (group) => Boolean(group.dimension?.fact) || !group.small;

/** Sorts by a number, the highest first unless `down` is false. Unknown numbers go last. */
export const by = (id, down = true) => (a, b) => {
  const [x, y] = [a.stats[id], b.stats[id]];
  if (!has(x) || !has(y)) return has(y) - has(x);
  return (down ? y - x : x - y) || b.stats.count - a.stats.count;
};
export const first = (groups, id, down = true) => [...groups].sort(by(id, down))[0];

/**
 * Notes on each group the numbers it is the highest and the lowest in, of all the groups
 * that were compared, and whether it is alone in profit or in loss. A group with too few
 * trades is not compared, except in how often something happens, which is a plain count.
 */
export function markEnds(groups, ids) {
  for (const id of ids) {
    const compared = groups.filter((group) => has(group.stats[id]) && (id === 'count' || isSolid(group)));
    const values = compared.map((group) => shownValue(id, group.stats[id]));
    const [top, bottom] = [Math.max(...values), Math.min(...values)];
    if (compared.length < 2 || top === bottom) continue;
    compared.forEach((group, i) => {
      if (values[i] === top) group.highest.push(id);
      if (values[i] === bottom) group.lowest.push(id);
    });
  }
  for (const [side, sign] of [['profit', 1], ['loss', -1]]) {
    const found = groups.filter((group) => Math.sign(group.stats.net || 0) === sign);
    if (groups.length > 1 && found.length === 1) found[0].alone = side;
  }
  return groups;
}

export const mainDimensions = (skip = []) => DIMENSIONS.filter(({ id, main }) => main && !skip.includes(id));

/** "נטו +$820.00 ב-24 עסקאות, בממוצע +$34.17 לעסקה, אחוז הצלחה 58.3%" */
export function summary({ stats }, { rate = true, count = true } = {}) {
  const say = (id) => metricText(id, stats[id]);
  return [
    [has(stats.net) && `נטו ${say('net')}`, count && (has(stats.net) ? inTrades(stats.count) : tradesText(stats.count))].filter(Boolean).join(' '),
    has(stats.avg) && stats.count > 1 && `בממוצע ${say('avg')} לעסקה`,
    rate && has(stats.winRate) && stats.count > 1 && `אחוז הצלחה ${say('winRate')}`,
  ].filter(Boolean).join(', ');
}

export function winsAndLosses({ stats: { wins, losses, even } }) {
  return listText([
    wins === 1 ? 'מנצחת אחת' : `${wins} מנצחות`,
    losses === 1 ? 'מפסידה אחת' : `${losses} מפסידות`,
    ...(even ? [`${even} באיזון`] : []),
  ]);
}

/* ---------- the table under an answer ---------- */

/** Green and red only for money and R, where the sign is the news. */
export function cell({ stats }, id) {
  const value = stats[id];
  const { good, unit } = METRICS[id];
  const tone = has(value) && value !== 0 && good === 1 && ['money', 'r'].includes(unit) && (value > 0 ? 'profit' : 'loss');
  return { text: metricText(id, value) || '-', ...(tone && { tone }) };
}

/** One row for each group. When they are not all of one kind, each says what it is. */
export function groupTable(head, groups, ids) {
  const mixed = new Set(groups.map(({ dimension }) => dimension?.id)).size > 1;
  return {
    head: [head, ...ids.map((id) => METRICS[id].label)],
    rows: groups.map((group) => {
      const note = [mixed && group.dimension?.one, !isSolid(group) && 'מדגם קטן'].filter(Boolean).join(', ');
      return [{ text: group.name, ...(note && { note }) }, ...ids.map((id) => cell(group, id))];
    }),
  };
}

/** One row for each number, with a column for each group. */
export function numberTable(groups, ids) {
  return {
    head: ['מדד', ...(groups.length > 1 ? groups.map((group) => group.name) : ['ערך'])],
    rows: ids.filter((id) => groups.some((group) => has(group.stats[id])))
      .map((id) => [{ text: METRICS[id].label }, ...groups.map((group) => cell(group, id))]),
  };
}

/* ---------- what the AI gets ---------- */

/** A group as a line of facts. */
export function factLine(group, ids = SHOWN, name = group.name) {
  const numbers = ids.filter((id) => has(group.stats[id]))
    .map((id) => (id === 'count' ? tradesText(group.stats.count) : `${METRICS[id].label} ${write(group, id)}`));
  return `- ${name}: ${numbers.join(', ')}${isSolid(group) ? '' : ' (מדגם קטן, אין להסיק ממנו)'}`;
}

export const numberOf = (id, value) => ({ id, unit: METRICS[id].unit, value: shownValue(id, value) });

/** The same group for checking what the AI wrote about it (see answerCheck.js). */
export const entityOf = (group, ids = SHOWN) => ({
  names: group.names, small: !isSolid(group), highest: group.highest, lowest: group.lowest, alone: group.alone || '',
  numbers: ids.filter((id) => has(group.stats[id])).map((id) => numberOf(id, group.stats[id])),
});
