import { SHOWN, cell, entityOf, factLine, groupsOf, has, inTrades, mainDimensions, makeGroup, numberOf, summary } from './groups';
import { namesOfGroup } from './names';
import { comparedNames, isRunning, periodDates, whenText } from './periods';
import { METRICS, metricText, shownValue } from './rows';
import { MIN_SAMPLE, about, listText, normalize } from './text';

// "מה השתנה החודש": one period against the one before it.

const COMPARED = [...SHOWN, 'drawdown', 'fees'];
const THE = { avg: 'הממוצע לעסקה', winRate: 'אחוז ההצלחה', profitFactor: 'מקדם הרווח' };

/** The change between two numbers as they are shown, so that it always adds up. */
const deltaOf = (id, now, was) => numberOf(id, shownValue(id, now) - shownValue(id, was)).value;

function deltaText(id, delta, points = '%') {
  const { unit } = METRICS[id];
  if (unit === 'money' || unit === 'r') return metricText(id, delta);
  const size = Math.abs(delta);
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  return `${sign}${unit === 'percent' ? `${size.toFixed(1)}${points}` : metricText(id, size)}`;
}

// The groups whose total moved the most between the two periods, one of each split.
function movers(rows, before, skip) {
  const found = [];
  for (const dimension of mainDimensions(['session', 'weekday', 'hour', ...skip])) {
    const [now, was] = [rows, before].map((list) => groupsOf(list, dimension).groups);
    const names = [...new Set([...now, ...was].map((group) => group.name))];
    if (names.length < 2) continue;
    for (const name of names) {
      const [a, b] = [now, was].map((groups) => groups.find((group) => group.name === name)?.stats);
      const [net, wasNet, count, wasCount] = [a?.net ?? 0, b?.net ?? 0, a?.count ?? 0, b?.count ?? 0];
      if (count + wasCount >= MIN_SAMPLE && net !== wasNet) {
        found.push({ dimension, name, at: dimension.at(name), net, wasNet, count, wasCount, delta: deltaOf('net', net, wasNet) });
      }
    }
  }
  found.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return found.filter((mover, i) => found.findIndex((other) => other.dimension === mover.dimension) === i).slice(0, 3);
}

// Better or worse, by the numbers that do not grow just because there were more trades.
function direction(deltas) {
  const said = (sign, one, many) => {
    const list = Object.keys(THE).filter((id) => Math.sign(deltas[id] || 0) === sign).map((id) => THE[id]);
    return list.length ? `${listText(list)} ${list.length > 1 ? many : one}` : '';
  };
  const [up, down] = [said(1, 'עלה', 'עלו'), said(-1, 'ירד', 'ירדו')];
  if (up && down) return [`התמונה מעורבת: ${up}, ו${down}.`];
  if (!up && !down) return [];
  return [`${up ? 'השתפרת' : 'התוצאות נחלשו'}: ${up || down}.`];
}

export function change({ plan, now, rows, before, chosen, said }) {
  const { period } = plan;
  const current = makeGroup(period.name, rows, { names: ['סך הכל', ...said] });
  const past = makeGroup(plan.before.name, before);
  const ids = COMPARED.filter((id) => has(current.stats[id]) || has(past.stats[id]));
  const both = ids.filter((id) => has(current.stats[id]) && has(past.stats[id]));
  const deltas = Object.fromEntries(both.map((id) => [id, deltaOf(id, current.stats[id], past.stats[id])]));
  const told = (when, group) => (group.stats.count ? `${when}: ${summary(group)}.` : `${when} לא נסגרו עסקאות.`);
  const answer = [about(chosen, `${told(whenText(period), current)} ${told(whenText(plan.before), past)}`)];
  const caveats = [];

  const empty = !current.stats.count || !past.stats.count;
  if (empty) answer.push('לכן אין עם מה להשוות.');
  else if (current.small || past.small) caveats.push(`באחת התקופות יש פחות מ-${MIN_SAMPLE} עסקאות, ולכן אין להסיק מההשוואה`);
  else answer.push(...direction(deltas));
  if (!empty && isRunning(period, now)) caveats.push(`${period.name} עוד לא ${period.kind === 'year' ? 'הסתיימה' : 'הסתיים'}, וההשוואה היא לתקופה מלאה`);

  const top = empty ? [] : movers(rows, before, plan.filters.map((filter) => filter.dimension));
  if (top.length) answer.push(`השינוי הגדול ביותר הוא ${top[0].at}: נטו ${metricText('net', top[0].net)} לעומת ${metricText('net', top[0].wasNet)}.`);

  const names = comparedNames(period, plan.before);
  const was = (number) => ({ ...number, past: true });
  const delta = (number) => ({ ...number, delta: true });
  const entity = entityOf(current, ids);
  return {
    answer, caveats,
    facts: [
      `${period.name} (${periodDates(period, now)}):`, factLine(current, ids),
      `${plan.before.name} (${periodDates(plan.before, now)}):`, factLine(past, ids),
      ...(both.length ? [`השינוי בין התקופות: ${both.map((id) => `${METRICS[id].label} ${deltaText(id, deltas[id], ' נקודות אחוז')}`).join(', ')}`] : []),
      ...(top.length ? ['איפה הנטו השתנה הכי הרבה, מהגדול לקטן:'] : []),
      ...top.map((mover) => `- ${mover.dimension.one} ${mover.name}: ${period.name} נטו ${metricText('net', mover.net)} ${inTrades(mover.count)}, ${plan.before.name} נטו ${metricText('net', mover.wasNet)} ${inTrades(mover.wasCount)}`),
    ],
    entities: [
      {
        ...entity, small: current.small || past.small,
        numbers: [...entity.numbers, ...entityOf(past, ids).numbers.map(was), ...both.map((id) => delta(numberOf(id, deltas[id])))],
      },
      ...top.map((mover, i) => ({
        names: namesOfGroup(mover.dimension.id, mover.name), small: false, highest: [], lowest: [], moved: i === 0,
        numbers: [
          numberOf('net', mover.net), numberOf('count', mover.count), was(numberOf('net', mover.wasNet)), was(numberOf('count', mover.wasCount)),
          delta(numberOf('net', mover.delta)),
        ],
      })),
    ],
    times: { now: names.now.map(normalize), past: names.past.map(normalize) },
    table: {
      head: ['מדד', period.name, plan.before.name, 'שינוי'],
      rows: ids.map((id) => {
        const { good } = METRICS[id];
        const tone = deltas[id] && good && (deltas[id] * good > 0 ? 'profit' : 'loss');
        return [
          { text: METRICS[id].label }, cell(current, id), cell(past, id),
          { text: has(deltas[id]) ? deltaText(id, deltas[id]) : '-', ...(tone && { tone }) },
        ];
      }),
    },
    focus: top[0] || null,
  };
}
