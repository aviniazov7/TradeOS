import {
  REST, SHOWN, SUMMARY, by, entityOf, factLine, first, groupTable, groupsOf, has, inTrades, isSolid,
  mainDimensions, makeGroup, markEnds, numberOf, numberTable, onDays, summary, tradesText, wholeAndRest, winsAndLosses, write,
} from './groups';
import { whenText } from './periods';
import { METRICS, currentStreak, dimensionOf, metricText } from './rows';
import { MIN_SAMPLE, about, listText } from './text';
import { notesOf } from './topicTrades';

// The questions about money, each answered by one function. All of them get the trades
// that were picked for the question ({ plan, now, rows, rest, chosen, scope, short, said },
// see facts.js) and return the parts of an answer: `answer` (sentences), `table`,
// `caveats`, and what the AI may explain (`facts`, `excerpts`) with what its words are
// checked against (`entities`, all the trades of the question first).

const MAX_ROWS = 8;
const HOUR_DIMENSIONS = ['session', 'weekday', 'hour'];
const ONLY_SOLID = `רק קבוצות עם ${MIN_SAMPLE} עסקאות ומעלה נכנסות להשוואה`;

/** "אתה ברווח" now, "היית ברווח" in a period that is over. */
function stateText(net, over) {
  const you = over ? 'היית' : 'אתה';
  if (!has(net)) return 'התוצאות';
  if (net === 0) return `${you} מאוזן`;
  return `${you} ${net > 0 ? 'ברווח' : 'בהפסד'}`;
}

/* ---------- where the money is made and lost ---------- */

// The groups of every split that says something: two real groups or more, and not one
// group that is almost all of the trades. The first of each split, by money.
function standouts(rows, dimensions) {
  const found = [];
  let small = false;
  for (const dimension of dimensions) {
    const { groups } = groupsOf(rows, dimension);
    if (groups.length < 2) continue;
    found.push(...groups.filter((group) => isSolid(group) && has(group.stats.net) && group.stats.count < rows.length * 0.9));
    small ||= groups.some((group) => !isSolid(group));
  }
  const oneOfEach = (groups) => groups.filter((group, i) => groups.findIndex((other) => other.dimension === group.dimension) === i);
  const losing = oneOfEach(found.filter((group) => group.stats.net < 0).sort(by('net', false)));
  const winning = oneOfEach(found.filter((group) => group.stats.net > 0).sort(by('net')));
  losing[0]?.lowest.push('net');
  winning[0]?.highest.push('net');
  return { any: found.length > 0, small, losing, winning };
}
const named = ({ name, dimension }) => (dimension.id === 'weekday' ? name : `${dimension.one} ${name}`);

// Why the total is what it is, from the numbers alone: the win rate that wins and losses
// of this size need to break even, against the real one.
function breakEven({ stats: { avgWin, avgLoss, winRate } }) {
  if (!(avgWin > 0) || !(avgLoss < 0) || !has(winRate)) return null;
  const needed = (-avgLoss / (avgWin - avgLoss)) * 100;
  return {
    numbers: [numberOf('avgWin', avgWin), numberOf('avgLoss', avgLoss), { ...numberOf('winRate', needed), id: 'needed' }],
    text: `הרווח הממוצע שלך בעסקה מנצחת הוא ${metricText('avgWin', avgWin)} וההפסד הממוצע בעסקה מפסידה הוא ${metricText('avgLoss', avgLoss)}. `
      + `במספרים כאלה אתה צריך אחוז הצלחה של ${needed.toFixed(1)}% כדי להיות מאוזן, ואחוז ההצלחה שלך הוא ${metricText('winRate', winRate)}.`,
  };
}

// "מתי אני סוחר הכי הרבה": the busiest session, weekday and hours.
function busiest({ rows, scope }, dimensions, whole) {
  const busy = dimensions.map((dimension) => first(markEnds(groupsOf(rows, dimension).groups, ['count']), 'count')).filter(Boolean);
  return {
    answer: [about(scope, `אתה סוחר הכי הרבה ${listText(busy.map((group) => `${group.at} (${tradesText(group.stats.count)})`))}.`)],
    facts: [factLine(whole, SUMMARY), 'מתי יש הכי הרבה עסקאות:', ...busy.map((group) => factLine(group))],
    entities: [entityOf(whole, SUMMARY), ...busy.map((group) => entityOf(group))],
    table: groupTable('מתי', busy, SHOWN.slice(0, 4)),
  };
}

function where(context) {
  const { plan, rows, scope } = context;
  const { topic, order } = plan;
  const { whole } = wholeAndRest(context);
  const dimensions = mainDimensions(plan.filters.map((filter) => filter.dimension))
    .filter(({ id }) => topic !== 'when' || HOUR_DIMENSIONS.includes(id));
  if (topic === 'when' && order === 'most') return busiest(context, dimensions, whole);

  const { any, small, ...found } = standouts(rows, dimensions);
  const wantsLoss = topic === 'lose' || topic === 'both' || (topic === 'when' && order !== 'best');
  const wantsWin = topic === 'win' || topic === 'both' || (topic === 'when' && order !== 'worst');
  const losing = wantsLoss ? found.losing.slice(0, plan.limit || 4) : [];
  const winning = wantsWin ? found.winning.slice(0, plan.limit || 4) : [];
  const next = (groups) => `אחריו ${listText(groups.slice(1, 3).map((group) => `${group.at} (${write(group, 'net')} ${inTrades(group.stats.count)})`))}.`;
  const answer = [];

  if (!any) answer.push(about(scope, `כדי להשוות צריך לפחות ${MIN_SAMPLE} עסקאות בכל קבוצה, למשל בכל נכס או בכל יום, ועדיין אין מספיק. בסך הכל: ${summary(whole)}.`));
  if (winning.length) answer.push(about(scope, `הרווח הגדול ביותר שלך הוא ${winning[0].at}: ${summary(winning[0])}.`));
  else if (wantsWin && any) answer.push(about(scope, `אין כרגע קבוצה של ${MIN_SAMPLE} עסקאות ומעלה שנמצאת ברווח.`));
  if (winning.length > 1) answer.push(next(winning));
  const lossScope = answer.length ? '' : scope;
  if (losing.length) answer.push(about(lossScope, `ההפסד הגדול ביותר שלך הוא ${losing[0].at}: ${summary(losing[0])}.`));
  else if (wantsLoss && any) answer.push(about(lossScope, `אין קבוצה של ${MIN_SAMPLE} עסקאות ומעלה שנמצאת בהפסד.`));
  if (losing.length > 1) answer.push(next(losing));

  const shown = [...winning, ...losing];
  const lines = (groups) => groups.map((group) => factLine(group, SHOWN, named(group)));
  const facts = [
    factLine(whole, SUMMARY),
    ...(winning.length ? ['איפה הרווח הגדול ביותר, מהגדול לקטן:', ...lines(winning)] : []),
    ...(losing.length ? ['איפה ההפסד הגדול ביותר, מהגדול לקטן:', ...lines(losing)] : []),
  ];
  const entities = [entityOf(whole, SUMMARY), ...shown.map((group) => entityOf(group))];

  if (plan.why) {
    const even = breakEven(whole);
    if (even) {
      answer.push(even.text);
      facts.push(`נקודת האיזון: ${even.text}`);
      entities[0].numbers.push(...even.numbers);
    }
    const marked = wantsLoss ? groupsOf(rows, dimensionOf('mistake')).groups : [];
    const mistakes = marked.filter((group) => group.stats.net < 0).sort(by('net', false)).slice(0, 3);
    if (mistakes.length) {
      mistakes[0].lowest.push('net');
      answer.push(`הטעות היקרה ביותר שסימנת היא "${mistakes[0].name}": נטו ${write(mistakes[0], 'net')} ${inTrades(mistakes[0].stats.count)}${isSolid(mistakes[0]) ? '' : ' (מדגם קטן)'}.`);
      facts.push('טעויות שסומנו, מהיקרה ביותר:', ...mistakes.map((group) => factLine(group)));
      entities.push(...mistakes.map((group) => entityOf(group)));
    }
  }
  return {
    answer, facts, entities,
    caveats: [...(shown.length > 1 ? ['עסקה אחת נספרת בכל שורה שהיא שייכת אליה'] : []), ...(any && small ? [ONLY_SOLID] : [])],
    focus: topic === 'win' ? winning[0] : losing[0] || winning[0],
    table: shown.length ? groupTable('איפה', shown, SHOWN.slice(0, 4)) : numberTable([whole], SUMMARY),
    excerpts: plan.why ? notesOf(rows.filter(({ trade }) => trade.result === (topic === 'win' ? 'win' : 'loss'))) : [],
  };
}

/* ---------- all together ---------- */

const MOST_USED = 3;

// For a question that was not understood: what this trader does most, so that the AI can
// still find an answer in it, or say that there is none.
function habits(rows) {
  const facts = [];
  const entities = [];
  for (const dimension of [...mainDimensions(), dimensionOf('mistake')]) {
    const groups = markEnds(groupsOf(rows, dimension).groups, SHOWN).sort(by('count')).slice(0, MOST_USED);
    if (!groups.length) continue;
    facts.push(`לפי ${dimension.one}, מהנפוץ ביותר:`, ...groups.map((group) => factLine(group)));
    entities.push(...groups.map((group) => entityOf(group)));
  }
  return { facts, entities };
}

function overview(context, ids = SUMMARY) {
  const { plan, now, rows, chosen } = context;
  const { whole, other } = wholeAndRest(context);
  const groups = [whole, other].filter(Boolean);
  const all = [...new Set([...ids, ...SUMMARY])];
  const state = [chosen, whenText(plan.period), stateText(whole.stats.net, plan.period.to && plan.period.to <= now)].filter(Boolean).join(' ');
  const answer = [`${state}: ${summary(whole)}.`];
  if (has(whole.stats.profitFactor)) answer.push(`מקדם הרווח הוא ${write(whole, 'profitFactor')}.`);
  const facts = groups.map((group) => factLine(group, all));
  const entities = groups.map((group) => entityOf(group, all));
  const caveats = [];

  if (other) answer.push(`${REST}: ${summary(other)}.`);
  else if (!whole.small) {
    const { small, losing: [weak], winning: [strong] } = standouts(rows, mainDimensions());
    for (const [group, title] of [[strong, 'הרווח הגדול ביותר'], [weak, 'ההפסד הגדול ביותר']]) {
      if (!group) continue;
      answer.push(`${title} הוא ${group.at}: ${write(group, 'net')} ${inTrades(group.stats.count)}.`);
      facts.push(`${title}:`, factLine(group, SHOWN, named(group)));
      entities.push(entityOf(group));
    }
    if (small && (strong || weak)) caveats.push(ONLY_SOLID);
  }
  if (!plan.clear) {
    const more = habits(rows);
    facts.push(...more.facts);
    entities.push(...more.entities);
  }
  return { answer, facts, entities, caveats, table: numberTable(groups, ids) };
}

/* ---------- one number ---------- */

const ofKind = (n, one, many) => (n === 1 ? `עסקה ${one} אחת` : `${n} עסקאות ${many}`);
// What each number is, in one sentence. `at` is where and when, with a space before it.
const EXPLAINED = {
  avg: (g, at) => `הממוצע לעסקה${at} הוא ${write(g, 'avg')}, ${inTrades(g.stats.count)}.`,
  count: (g, at) => `סגרת ${tradesText(g.stats.count)}${at}: ${winsAndLosses(g)}.`,
  days: (g, at) => `סחרת${at} ${onDays(g.stats.days)}, בממוצע ${write(g, 'perDay')} עסקאות ביום מסחר.`,
  winRate: (g, at) => `אחוז ההצלחה${at} הוא ${write(g, 'winRate')}: ${winsAndLosses(g)}.`,
  profitFactor: (g, at) => `מקדם הרווח${at} הוא ${write(g, 'profitFactor')}: על כל $1.00 של הפסד יש $${write(g, 'profitFactor')} של רווח.`,
  expectancy: (g, at) => `התוחלת${at} היא ${write(g, 'expectancy')} לעסקה, ${inTrades(g.stats.count)}.`,
  avgWin: (g, at) => `הרווח הממוצע בעסקה מנצחת${at} הוא ${write(g, 'avgWin')}, לפי ${ofKind(g.stats.wins, 'מנצחת', 'מנצחות')}.`,
  avgLoss: (g, at) => `ההפסד הממוצע בעסקה מפסידה${at} הוא ${write(g, 'avgLoss')}, לפי ${ofKind(g.stats.losses, 'מפסידה', 'מפסידות')}.`,
  avgR: (g, at) => `ה-R הממוצע${at} הוא ${write(g, 'avgR')}, מתוך ${tradesText(g.stats.withR)} עם סטופ לוס.`,
  totalR: (g, at) => `סך ה-R${at} הוא ${write(g, 'totalR')}, מתוך ${tradesText(g.stats.withR)} עם סטופ לוס.`,
  drawdown: (g, at) => `הירידה המקסימלית${at} היא ${write(g, 'drawdown')}: כמה ירד הרווח המצטבר מהשיא שלו עד לשפל שאחריו.`,
  lossStreak: (g, at) => `רצף ההפסדים הארוך ביותר${at} הוא ${tradesText(g.stats.lossStreak)}.`,
  winStreak: (g, at) => `רצף הרווחים הארוך ביותר${at} הוא ${tradesText(g.stats.winStreak)}.`,
  // Below zero: the swap that was paid to the trader is more than everything charged.
  fees: (g, at) => `${g.stats.fees < 0 ? `קיבלת${at} ${write(g, 'fees')} מסוואפ, אחרי העמלות,` : `שילמת${at} ${write(g, 'fees')} על עמלות וסוואפ`} ${inTrades(g.stats.count)}, בממוצע ${metricText('fees', g.stats.fees / g.stats.count)} לעסקה.`,
  risk: (g, at) => `הסיכון הממוצע לעסקה${at} הוא ${write(g, 'risk')}, לפי העסקאות שיש בהן סטופ לוס.`,
  hours: (g, at) => `עסקה${at} נמשכת אצלך בממוצע ${write(g, 'hours')}.`,
};
// The numbers that help to read it, for the table and the AI.
const RELATED = {
  net: ['net', 'avg', 'gain', 'loss', 'fees', 'count'],
  avg: ['avg', 'net', 'avgWin', 'avgLoss', 'count'],
  count: ['count', 'wins', 'losses', 'perDay', 'net'],
  days: ['days', 'perDay', 'count', 'net'],
  winRate: ['winRate', 'wins', 'losses', 'avgWin', 'avgLoss', 'count'],
  profitFactor: ['profitFactor', 'gain', 'loss', 'winRate', 'count'],
  expectancy: ['expectancy', 'winRate', 'avgWin', 'avgLoss', 'count'],
  avgWin: ['avgWin', 'wins', 'avgLoss', 'winRate', 'best', 'count'],
  avgLoss: ['avgLoss', 'losses', 'avgWin', 'winRate', 'worst', 'count'],
  avgR: ['avgR', 'totalR', 'withR', 'winRate', 'count'],
  totalR: ['totalR', 'avgR', 'withR', 'winRate', 'count'],
  drawdown: ['drawdown', 'lossStreak', 'worst', 'net', 'count'],
  lossStreak: ['lossStreak', 'winStreak', 'winRate', 'count'],
  winStreak: ['winStreak', 'lossStreak', 'winRate', 'count'],
  fees: ['fees', 'net', 'count'],
  risk: ['risk', 'avgLoss', 'worst', 'count'],
  hours: ['hours', 'count', 'net'],
};
const NO_STOP = 'אין עסקאות עם סטופ לוס';
const NOT_KNOWN = {
  avgR: `${NO_STOP}, ולכן אי אפשר לחשב R.`,
  totalR: `${NO_STOP}, ולכן אי אפשר לחשב R.`,
  risk: `${NO_STOP}, ולכן אי אפשר לחשב סיכון לעסקה.`,
  profitFactor: 'אין עסקאות מפסידות, ולכן אי אפשר לחשב מקדם רווח.',
  avgLoss: 'אין עסקאות מפסידות.',
  avgWin: 'אין עסקאות מנצחות.',
  hours: 'אין עסקאות עם שעת כניסה ושעת יציאה, ולכן אי אפשר לחשב כמה זמן הן נמשכו.',
};

function streakNow(rows) {
  const { type, count } = currentStreak(rows);
  if (!count || !['win', 'loss'].includes(type)) return null;
  const text = count === 1
    ? `העסקה האחרונה שלך הייתה ${type === 'win' ? 'מנצחת' : 'מפסידה'}.`
    : `כרגע אתה ברצף של ${count} ${type === 'win' ? 'רווחים' : 'הפסדים'}.`;
  return { text, number: { ...numberOf('count', count), id: 'streak' } };
}

function metric(context) {
  const { plan, rows, scope } = context;
  const id = plan.metric === 'streak' ? 'lossStreak' : plan.metric;
  if (id === 'net') return overview(context, RELATED.net);
  const ids = RELATED[id];
  const { whole, other } = wholeAndRest(context);
  const groups = [whole, other].filter(Boolean);
  const facts = groups.map((group) => factLine(group, ids));
  const entities = groups.map((group) => entityOf(group, ids));
  // "9 עסקאות עם הטעות X", and not "9 עסקאות בעסקאות עם הטעות X".
  const at = scope && ` ${id === 'count' ? scope.replace(/^בעסקאות /, '') : scope}`;
  const known = has(whole.stats[id]);
  const answer = [known ? EXPLAINED[id](whole, at) : about(scope, NOT_KNOWN[id] || 'אין מספיק נתונים כדי לחשב את זה.')];

  if (known && id === 'profitFactor') {
    facts.push(`מה זה אומר: על כל $1.00 של הפסד יש $${write(whole, id)} של רווח.`);
    entities[0].numbers.push({ id: 'perDollar', unit: 'cost', value: 1 }, { ...numberOf('fees', whole.stats[id]), id: 'forDollar' });
  }
  if (plan.metric === 'streak') answer.push(EXPLAINED.winStreak(whole, ''));
  const streak = /streak/i.test(plan.metric) && !scope && streakNow(rows);
  if (streak) {
    answer.push(streak.text);
    facts.push(streak.text);
    entities[0].numbers.push(streak.number);
  }
  if (id === 'hours') {
    const ofResult = (result, name, ...more) => makeGroup(name, rows.filter(({ trade }) => trade.result === result), { names: [name, ...more] });
    const pair = [
      ofResult('win', 'עסקאות מנצחות', 'עסקה מנצחת', 'מנצחות', 'רווחים'),
      ofResult('loss', 'עסקאות מפסידות', 'עסקה מפסידה', 'מפסידות', 'הפסדים'),
    ];
    if (pair.every((group) => !group.small && has(group.stats.hours))) {
      answer.push(`עסקה מנצחת נמשכת בממוצע ${write(pair[0], 'hours')}, ועסקה מפסידה ${write(pair[1], 'hours')}.`);
      markEnds(pair, ['hours']);
      facts.push(...pair.map((group) => factLine(group, ['hours', 'count'])));
      entities.push(...pair.map((group) => entityOf(group, ['hours', 'count'])));
    }
  }
  if (known && id === 'fees') {
    const average = whole.stats.fees / whole.stats.count;
    facts.push(`ממוצע עמלות וסוואפ לעסקה: ${metricText('fees', average)}`);
    entities[0].numbers.push({ ...numberOf('fees', average), id: 'avgFees' });
  }
  if (other && has(other.stats[id])) answer.push(`${REST}: ${id === 'count' ? tradesText(other.stats.count) : `${METRICS[id].label} ${write(other, id)} ${inTrades(other.stats.count)}`}.`);
  return { answer, facts, entities, table: numberTable(groups, ids), ai: known };
}

/* ---------- groups against each other ---------- */

function sayBest(solid, dimension, scope, answer) {
  const top = first(solid, 'net');
  const average = first(solid, 'avg');
  answer.push(about(scope, top.stats.net > 0
    ? `התוצאה הטובה ביותר שלך היא ${top.at}: ${summary(top)}.`
    : `שום ${dimension.one} לא ברווח. ההפסד הקטן ביותר הוא ${top.at}: ${summary(top)}.`));
  if (!dimension.fact && average !== top && average.stats.avg > 0) {
    answer.push(`לפי ממוצע לעסקה, הכי חזק ${average.at}: ${write(average, 'avg')} ${inTrades(average.stats.count)}.`);
  }
  return top;
}

function sayWorst(solid, dimension, scope, answer) {
  const bottom = first(solid, 'net', false);
  const average = first(solid, 'avg', false);
  answer.push(about(scope, bottom.stats.net < 0
    ? `ההפסד הגדול ביותר שלך הוא ${bottom.at}: ${summary(bottom)}.`
    : `שום ${dimension.one} לא בהפסד. הרווח הקטן ביותר הוא ${bottom.at}: ${summary(bottom)}.`));
  if (!dimension.fact && average !== bottom && average.stats.avg < 0) {
    answer.push(`לפי ממוצע לעסקה, הכי חלש ${average.at}: ${write(average, 'avg')} ${inTrades(average.stats.count)}.`);
  }
  return bottom;
}

// The groups a question names, side by side.
function sayVersus(groups, id, answer) {
  for (const group of groups) answer.push(`${group.name}: ${summary(group)}${SHOWN.slice(0, 4).includes(id) || !has(group.stats[id]) ? '' : `, ${METRICS[id].label} ${write(group, id)}`}.`);
  const small = groups.filter((group) => !isSolid(group));
  if (small.length) answer.push(`${listText(small.map((group) => group.at))} יש פחות מ-${MIN_SAMPLE} עסקאות, ולכן מוקדם לקבוע מה עדיף.`);
  if (small.length || groups.some((group) => !has(group.stats.net))) return;
  const total = first(groups, 'net');
  const average = first(groups, 'avg');
  answer.push(total === average
    ? `התוצאה הטובה יותר אצלך היא ${total.at}, גם בסך הכל וגם בממוצע לעסקה.`
    : `בסך הכל התוצאה הטובה יותר היא ${total.at}, אבל בממוצע לעסקה היא ${average.at}.`);
}

function rankOne({ plan, rows, scope }, dimension) {
  const { only, order } = plan;
  const asked = plan.metric && !['net', 'avg', 'streak'].includes(plan.metric) ? plan.metric : null;
  const id = asked || (order === 'most' ? 'count' : 'net');
  const { groups: all, unnamed } = groupsOf(rows, dimension);
  const groups = markEnds(only ? all.filter((group) => only.includes(group.name)) : all, [...new Set([...SHOWN, id])]);
  const absent = (only || []).filter((name) => !groups.some((group) => group.name === name));
  const answer = absent.length ? [about(scope, `אין עסקאות סגורות ${listText(absent.map((name) => dimension.at(name)))}.`)] : [];
  const result = { dimension, id, answer, caveats: [], groups: [], focus: null };
  if (!groups.length) {
    if (!absent.length) answer.push(about(scope, `השדה "${dimension.one}" ריק בכל העסקאות, ולכן אי אפשר לענות על זה מהנתונים.`));
    return result;
  }
  if (unnamed && !only) result.caveats.push(`${inTrades(unnamed)} השדה "${dimension.one}" ריק, ולכן ${unnamed === 1 ? 'היא לא נכללת' : 'הן לא נכללות'} בטבלה`);

  const { good } = METRICS[id];
  const down = order === 'worst' ? good !== 1 : order !== 'best' || good !== -1;
  result.groups = [...groups.filter(isSolid).sort(by(id, down)), ...groups.filter((group) => !isSolid(group)).sort(by('count'))];
  const solid = result.groups.filter((group) => isSolid(group) && has(group.stats[id]));
  const [common, second] = [...groups].sort(by('count'));
  const tied = groups.filter((group) => group.stats.count === common.stats.count);
  const [most, after, each, only1] = dimension.female
    ? ['הנפוצה ביותר היא', 'אחריה', 'אחת', 'היחידה היא']
    : ['הנפוץ ביותר הוא', 'אחריו', 'אחד', 'היחיד הוא'];
  const alone = groups.length === 1 && `${dimension.the} ${only1} ${common.name}: `;
  const often = (group) => `${group.name}: ${tradesText(group.stats.count)}, ${summary(group, { rate: false, count: false })}${isSolid(group) ? '' : ' (מדגם קטן)'}.`;
  const mostCommon = tied.length > 1
    ? `${listText(tied.slice(0, 4).map((group) => group.name))}: ${tradesText(common.stats.count)} כל ${each}.`
    : `${dimension.the} ${alone ? only1 : most} ${often(common)}`;

  if (only && groups.length > 1) sayVersus(result.groups, id, answer);
  else if (id === 'count') {
    answer.push(about(scope, mostCommon));
    if (second && tied.length < 2) answer.push(`${after} ${often(second)}`);
    result.focus = common;
  } else if (!solid.length) {
    answer.push(about(scope, `אין עדיין ${dimension.one} עם ${MIN_SAMPLE} עסקאות ומעלה, ולכן מוקדם להסיק. ${mostCommon}`));
  } else if (solid.length === 1) {
    answer.push(about(scope, alone
      ? `${alone}${summary(common)}.`
      : `אפשר להסיק כרגע רק על ${solid[0].name}: ${summary(solid[0])}. לשאר יש פחות מ-${MIN_SAMPLE} עסקאות.`));
    [result.focus] = solid;
  } else if (id !== 'net') {
    const [high, low] = [first(solid, id), first(solid, id, false)];
    const say = (group) => `${group.at} (${write(group, id)} ${inTrades(group.stats.count)})`;
    answer.push(about(scope, `לפי ${METRICS[id].label}, המספר הגבוה ביותר הוא ${say(high)}, והנמוך ביותר ${say(low)}.`));
    result.focus = (order === 'best') === (good === -1) ? low : high;
  } else {
    if (order !== 'worst') result.focus = sayBest(solid, dimension, scope, answer);
    if (order !== 'best') result.focus = sayWorst(solid, dimension, order === 'worst' ? scope : '', answer);
  }
  return result;
}

const orderOfMonths = (rows, dimension) => [...groupsOf(rows, dimension).groups].reverse().map((group) => group.name);

function rank(context) {
  const { plan, rows } = context;
  const { whole } = wholeAndRest(context);
  const parts = plan.dims.map((id) => rankOne(context, dimensionOf(id)));
  const extra = parts.map(({ id }) => id).find((id) => !SHOWN.includes(id));
  const ids = [...SHOWN.slice(0, 4), extra || 'profitFactor'];
  const caveats = parts.flatMap((part) => part.caveats);
  const shown = parts.map(({ dimension, groups }) => {
    // Months and days with no "best" or "worst" in the question are a calendar, newest first.
    const calendar = dimension.fact && !['best', 'worst', 'most'].includes(plan.order);
    const dates = calendar && orderOfMonths(rows, dimension);
    const sorted = calendar ? [...groups].sort((a, b) => dates.indexOf(a.name) - dates.indexOf(b.name)) : groups;
    const limit = plan.limit || (calendar ? 12 : MAX_ROWS);
    if (sorted.length > limit && !plan.limit) caveats.push(`בטבלה ${limit} השורות הראשונות מתוך ${sorted.length}`);
    return sorted.slice(0, limit);
  });
  // What the answer speaks of is a fact also when its row was cut from the table.
  const told = parts.map(({ groups }, i) => [
    ...shown[i], ...groups.filter((group) => !shown[i].includes(group) && ['net', 'avg', 'count'].some((id) => group.highest.includes(id) || group.lowest.includes(id))).slice(0, 4),
  ]);
  const rowsShown = shown.flat();
  return {
    answer: parts.flatMap(({ answer }) => answer),
    caveats,
    facts: [
      factLine(whole, SUMMARY),
      ...parts.flatMap(({ dimension }, i) => (told[i].length ? [`לפי ${dimension.one}:`, ...told[i].map((group) => factLine(group, [...ids, 'avgR']))] : [])),
    ],
    entities: [entityOf(whole, SUMMARY), ...told.flat().map((group) => entityOf(group, [...ids, 'avgR']))],
    table: rowsShown.length ? groupTable(parts.length > 1 ? 'קבוצה' : parts[0].dimension.one, rowsShown, ids) : null,
    focus: parts[0].focus,
    // A field that no trade has says so, and leaves nothing to explain.
    ai: rowsShown.length > 0,
  };
}

export const MONEY_TOPICS = { overview, metric, rank, lose: where, win: where, both: where, when: where };
