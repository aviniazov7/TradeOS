import { MIN_SAMPLE, nameWord, normalize } from './text';

// Reads an answer the AI wrote about the trader's own numbers and refuses it when it says
// something the facts do not: a number that is not there, a number of one group beside the
// name of another, a wrong sign, or "the best" about a group that is not. It runs on the
// server, for a second try, and again on the site before anything is shown.
//
// Everything is checked against `entities` (see groups.js): what each group is called, its
// numbers, and in which of them it is the highest or the lowest of its kind.

const MAX_LENGTH = 1100;
const TOTAL = 'סך הכל';
const TOTAL_NAMES = [TOTAL, 'סך הכול', 'כל העסקאות', 'כלל העסקאות', 'התמונה הכללית', 'כללי', 'הכללי', 'הכולל'];
/** A Hebrew word on its own, with the letters that are glued to its start. */
const word = (body) => new RegExp(`(?<![א-ת])(?:[ושהבלמכ]{1,3}-?)?(?:${body})(?![א-ת])`);

// Shares and multiples are calculations too, and nobody made them in code.
const NOT_COUNTED = word('רוב|מרבית|חצי|מחצית|שליש|רבע|כפול|כפולה|כפליים|הוכפל|הכפיל|הכפלת');
const TIMES_MORE = /(?<![א-ת])פי (?:\d+|שניים|שלושה|ארבעה|חמישה|שישה|עשרה)(?![א-ת])/;
const ALL_OF = /(?<![א-ת])[ושהבלמ]{0,2}כל (?:שאר |יתר )?ה(?:סשנים|נכסים|אסטרטגיות|ימים|חודשים|שעות|טעויות|טווחים|כיוונים|קבוצות)(?![א-ת])/;
const FORECAST = word('מובטח|תחזית|צפוי(?:ה|ים|ות)? (?:לעלות|לרדת|להמשיך)');
// "כדאי לשים לב" is a way to speak. "כדאי להגדיל פוזיציה" is advice, and the chat gives none.
const ADVICE = /(?<![א-ת])(?:כדאי|מומלץ|רצוי|עליך|ממליצ?ה?|ממליץ) (?:לך )?(?!לשים לב|לזכור|לציין|לדעת|לבדוק)ל[א-ת]+/;
const SMALL_SAID = /מדגם קטן|מעט (?:מדי )?עסקאות|פחות מ-?\d+ עסקאות|רק (?:\S+ )?עסק|מוקדם|(?:אין|לא|בלי) מספיק/;

/* ---------- the words of an answer ---------- */

/** The words of an answer as they are shown: no Markdown, no lists, short dashes. */
export function plainAnswer(raw) {
  return String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>|]+/g, '')
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s*\n+\s*/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}

const blank = (match) => ' '.repeat(match.length);
/** What is left in the place of a name. */
const HIDDEN = '\uE000';
const TIME = /(?<!\d)\d{1,2}:\d{2}(?!\d)/g;
const DATE = /(?<![\d.])\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?|\.\d{1,2}\.\d{2,4})(?!\d)/g;
// The rule of the site itself: "פחות מ-10 עסקאות", "10 עסקאות ומעלה".
const RULE = new RegExp(`(?:(?:פחות|יותר) מ-?|לפחות )${MIN_SAMPLE} עסקאות|${MIN_SAMPLE} עסקאות (?:ומעלה|לפחות)`, 'g');
// Any other "at least 13 trades" is a limit that nobody set.
const LIMIT = /(?:(?:פחות|יותר) מ-?|לפחות|מעל|מתחת ל-?)\s?$/;

/** Finds every name in the text, the longest first, and hides it from the rest of the reading. */
function hideNames(text, names) {
  const mentions = [];
  let masked = text;
  for (const name of [...names.keys()].filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (!masked.includes(name)) continue;
    masked = masked.replace(nameWord(name, 'g'), (match, ...args) => {
      const index = args.find((arg) => typeof arg === 'number');
      // "ובלונדון" starts another item of a list.
      mentions.push({ index, end: index + match.length, about: names.get(name), another: match.length > name.length && match[0] === 'ו' });
      return HIDDEN.repeat(match.length);
    });
  }
  return { masked, mentions: mentions.sort((a, b) => a.index - b.index) };
}

const COUNT_WORDS = {
  שתי: 2, שני: 2, שלוש: 3, שלושה: 3, שלושת: 3, ארבע: 4, ארבעה: 4, ארבעת: 4, חמש: 5, חמישה: 5, חמשת: 5,
  שש: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, עשרת: 10,
};
const NOUNS = 'עסקאות|עסקה|מנצחות|מפסידות|הפסדים|רווחים|ימי|ימים|פעמים|באיזון|ניצחונות|הערות|שבועות|חודשים|חודשי|רבעונים|שנים';
const NUMBER = new RegExp(
  '(?<![\\w.])(?<sign>(?<![א-ת])[+-])?\\s?(?<dollar>\\$\\s?)?(?<inner>(?<=\\$)[+-])?(?<size>\\d[\\d,]*(?:\\.\\d+)?)'
  + '(?:\\s?(?<unit>\\$|%|r(?![a-z])|usdt?|דולר(?:ים)?|אחוז(?:ים)?|נקודות|שעות|שעה|דקות|ימים)(?![א-ת]))?'
  + `|(?<![א-ת])(?:[ושהבלמכ]{1,2}-?)?(?<word>${Object.keys(COUNT_WORDS).join('|')}) (?=ה?(?:${NOUNS})(?![א-ת]))`,
  'g',
);
const NOUN = new RegExp(`^\\s?ה?(${NOUNS})(?: (מנצחות|מרוויחות|רווחיות|מוצלחות|שהרוויחו|מפסידות|הפסדיות|שהפסידו))?(?![א-ת])`);
const MONEY = ['money', 'cost'];

/** Every number of the text with its sign, its unit and what is counted. */
function readNumbers(masked) {
  return [...masked.matchAll(NUMBER)].map((match) => {
    const { sign, dollar, inner, size, unit, word: spelled } = match.groups;
    const end = match.index + match[0].length;
    const [, noun, kind] = NOUN.exec(masked.slice(end)) || [];
    let units = ['count', 'ratio'];
    if (dollar || /^(?:\$|usdt?|דולר)/.test(unit)) units = MONEY;
    else if (/^(?:%|אחוז|נקודות)/.test(unit)) units = ['percent'];
    else if (unit === 'r') units = ['r'];
    else if (unit === 'ימים') units = ['count', 'time'];
    else if (unit) units = ['time'];
    return {
      index: match.index, end, text: match[0].trim(), units, sign: sign || inner,
      noun: unit === 'ימים' ? unit : noun, kind,
      value: spelled ? COUNT_WORDS[spelled] : Number(size.replace(/,/g, '')),
    };
  });
}

/** Where the sentence around a place starts and ends. A dot inside a number is not its end. */
function sentenceAt(text, index) {
  const start = text.lastIndexOf('. ', index - 1);
  const stop = text.slice(index).search(/\.(?:\s|$)/);
  return { start: start < 0 ? 0 : start + 1, end: stop < 0 ? text.length : index + stop };
}

/* ---------- a number has to be the number of what it stands beside ---------- */

const AVERAGE = /ממוצע|תוחלת|לעסקה|לכל עסקה|פר עסקה/;
const RUN = /רצף|ברציפות|רצופ/;
// What the sentence has to say for each number to mean what it is.
const NEEDS = {
  avg: AVERAGE, expectancy: AVERAGE, avgR: AVERAGE, avgFees: AVERAGE, winRate: /הצלחה|האחוז|מנצח|מצליח|הצליח|מוצלח|הרוו?יח|ניצח|ברווח|רווחיות/,
  profitFactor: /מקדם/, drawdown: /ירידה|ירד|שיא/, fees: /עמל/, risk: /סיכון|מסכן|סטופ/, perDay: /יום/,
  gain: /רווחים|מנצח/, loss: /הפסדים|מפסיד/, best: /גדול|גבוה|טוב|הכי|מקסימל/, worst: /גדול|גרוע|הכי|מקסימל/, forDollar: /על כל/, lossStreak: RUN, winStreak: RUN, streak: /כרגע|עכשיו|נוכחי/,
};
// The same, in the few words around the number itself.
const BESIDE = {
  avgWin: /מנצח|רווח ה?ממוצע|ממוצע הרווח/, avgLoss: /מפסיד|הפסד ה?ממוצע|ממוצע ההפסד/, needed: /איזון|מאוזן|צריך|נדרש|דרוש/,
  lossStreak: /הפסד|מפסיד/, winStreak: /רווח|מנצח|ניצח/,
};
// And what must not be there: a total beside the word "average" is a wrong number, even
// when it is in the facts.
const NEVER = {
  net: AVERAGE, totalR: AVERAGE, gain: /נטו|ממוצע|לעסקה/, loss: /נטו|ממוצע|לעסקה/, best: /ממוצע/, worst: /ממוצע/, fees: /ממוצע|לעסקה/,
  avg: /מנצח|מפסיד(?:ה|ות)/, perDollar: /רווח/, forDollar: /על כל/,
  winRate: /צריך|נדרש|דרוש/,
};
const SHARE = /מה(?:עסקאות|רווחים|הפסדים|רווח|הפסד|תיק)/;
const WINNING = /מצליח|הצליח|הצלח|מוצלח|מנצח|ניצח|מרוויח|הרוויח|הרווחת|רווחיות|ברווח/;
const MEASURE = /רווח|הפסד|נטו|אחוז|הצלחה|מקדם|ממוצע|תוחלת|עמל|ירידה|סיכון|רצף/;
const COUNTS = {
  days: /^ימ/, wins: /^(?:מנצחות|רווחים|ניצחונות)/, losses: /^(?:מפסידות|הפסדים)/, even: /^באיזון/,
  lossStreak: /^(?:עסקאות|הפסדים|מפסידות)/, winStreak: /^(?:עסקאות|רווחים|מנצחות|ניצחונות)/, streak: /./, withR: /^עסק/, count: /^(?:עסק|פעמים|הערות)/,
};
const LOSS = /(?:(?:הפסד|הפסיד|מפסיד|מינוס|איבד|מאבד|עול(?:ה|ות) לך)[א-ת]*[^.\d]{0,24}|על(?:ה|תה|ו)(?: לך)?\s?)$/;
const SIDE = /רווח|הרוויח|מנצח|ניצח|הפסד|מפסיד/;
const EARNED = /רווח|מרוויח|הרוויח|מנצח|ניצח|מצליח|פלוס|חיובי/;
/** The words just before a number say that it is a loss: "הפסדת שם $860.65". */
const lossBefore = (lead) => { const [said] = LOSS.exec(lead) || []; return Boolean(said) && !EARNED.test(said); };
/** So does a sentence that is only about a loss: "ב-XAUUSD הפסדת $860.65, בממוצע $31.88 לעסקה". */
const onlyLoss = (text) => /הפסד|הפסיד|מפסיד|מינוס|איבד|מאבד/.test(text) && !EARNED.test(text.replace(/מקדם ה?רווח/g, ''));
const CHANGED = /שינוי|השתנ|הפרש|פער|פחות|יותר|נקודות|ב?עלי?י?ה|על[הו]|עלתה|יר[די]|גדל|גדול|קטן|קטנ|שיפור|השתפר|נחלש|התחזק|הידרדר/;

/** A counted noun fits what was counted: "27 עסקאות" are trades and "7 מפסידות" are losses. */
function countFits({ noun, kind }, id, { near, tail }) {
  // "39 עסקאות מנצחות", where that is the name of a group.
  if (!noun && id === 'count' && tail.trimStart().startsWith(HIDDEN)) return true;
  if (!noun) return /עסק|סגרת|מנצח|מפסיד|הפסד|רווח|רצף|ימ|פעמ|הער/.test(near) && !/מקדם|ממוצע/.test(near);
  if (/^עסק/.test(noun) && kind) return (/^(?:מנצח|מרוויח|רווחי|מוצלח|שהרוויח)/.test(kind) ? ['wins', 'winStreak'] : ['losses', 'lossStreak']).includes(id);
  return COUNTS[id]?.test(noun) ?? false;
}

function fits(number, fact, words) {
  const { lead, near, before } = words;
  if (!number.units.includes(fact.unit) || Math.abs(Math.abs(fact.value) - number.value) > 1e-9) return false;
  if (fact.unit === 'count' && !countFits(number, fact.id, words)) return false;
  if (NEEDS[fact.id] && !NEEDS[fact.id].test(before)) return false;
  // "הרווח הממוצע X, לעומת הפסד ממוצע של Y": the words before a number speak first.
  if (BESIDE[fact.id]?.test(SIDE.test(lead) ? lead : near) === false || NEVER[fact.id]?.test(near)) return false;
  // "46.7% מהעסקאות שלך היו בסשן Asia" is a share of the trades, and nobody counted it.
  if (fact.id === 'winRate' && SHARE.test(near) && !WINNING.test(near)) return false;
  if (fact.delta && !CHANGED.test(near)) return false;
  if (fact.delta) return !number.sign || fact.value === 0 || (number.sign === '-') === (fact.value < 0);
  if (!['money', 'r'].includes(fact.unit)) return number.sign !== '-';
  if (number.sign) return fact.value === 0 || (number.sign === '-') === (fact.value < 0);
  return fact.value < 0 ? lossBefore(lead) || onlyLoss(before) : !lossBefore(lead);
}

// What may stand between a number and the group it belongs to when the number is written
// first: "27 עסקאות בנכס XAUUSD", "40.6% בשאר העסקאות". There is one way to read each
// word here, so that a long run of them is still quick to check.
const LINK = /^(?:[\s"'(+$%.\d-]|ה?עסק(?:ה|אות)|נטו|בלבד|לעסקה|אחת|[בלשמ]?ה?(?:נכס|סשן|אסטרטגי(?:ה|ת)|טריגר|שעות|טווח|זמן|מצב|שוק|סוג|סטאפ|כיוון|צפוי|טעות|תגית|רגש|ימים|של|על|עם|אצל)(?![א-ת]))*$/;
const ABOUT_ALL = /(?<![א-ת])(?:שלך|אצלך|אתה|היית|סגרת|סחרת|הרווחת|הפסדת)(?![א-ת])/;
const ABOUT_LAST = /(?<![א-ת])(?:שם|בו|בה|בהם|בהן)(?![א-ת])/;

/** The groups a number can be about: the one named last, or the one named right after it. */
function ownersOf(number, { mentions, masked, entities }, sentence) {
  const earlier = mentions.filter((mention) => mention.end <= number.index);
  const last = earlier[earlier.length - 1];
  const next = mentions.find((mention) => mention.index >= number.end);
  const owners = last ? [...last.about] : [entities[0]];
  if (next && !next.another && next.index < sentence.end && LINK.test(masked.slice(number.end, next.index))) owners.push(...next.about);
  // A sentence of its own about "you" goes back to all of the trades.
  const own = masked.slice(sentence.start, number.index);
  if (last && last.index < sentence.start && ABOUT_ALL.test(own) && !ABOUT_LAST.test(own)) owners.push(entities[0]);
  return owners.filter(Boolean);
}

/** Now or then, in a comparison of two periods: "36.4% בחודש שעבר", "לעומת 36.4%", "מ-36.4% ל-50.0%". */
const AGAINST = /(?:לעומת|מול|במקום|אחרי|מאשר)(?![א-ת])[^.\d]*$/;
const FROM = /(?<![א-ת])מ(?:-|(?:נטו|הפסד|רווח|תוצאה)(?![א-ת])[^.\d]*)?\s?$/;
function isPast(number, { times, mentions, masked, entities, numbers }, sentence, lead) {
  const after = times.find((time) => time.index >= number.end);
  if (after && !after.another && after.index < sentence.end && LINK.test(masked.slice(number.end, after.index))) return after.about[0];
  if (AGAINST.test(lead) || FROM.test(lead)) return true;
  if (/(?<![א-ת])ל(?:-|נטו )?\s?$/.test(lead)) return false;
  // "24 עסקאות לעומת 33": the second one is the past.
  const next = numbers[numbers.indexOf(number) + 1];
  if (next && next.index < sentence.end && AGAINST.test(masked.slice(number.end, next.index))) return false;
  const before = times.filter((time) => time.end <= number.index).pop();
  if (!before) return false;
  // The period goes on to the next sentence, until a group of its own is named.
  const named = mentions.some(({ index, about }) => index >= sentence.start && index < sentence.end && !about.includes(entities[0]));
  return before.index >= sentence.start || !named ? before.about[0] : false;
}

function numberProblem(reading) {
  const { masked, numbers, known } = reading;
  for (const [i, number] of numbers.entries()) {
    const sentence = sentenceAt(masked, number.index);
    const from = Math.max(sentence.start, i ? numbers[i - 1].end : 0);
    const to = Math.min(sentence.end, numbers[i + 1]?.index ?? masked.length);
    // The words between two numbers belong to the first one up to the comma, and then to the second.
    const pieces = masked.slice(from, number.index).split(/(?<=[,;:()])|(?=\sו[א-ת])/);
    const lead = (from > sentence.start && pieces.length > 1 ? pieces.slice(1) : pieces).join('');
    const tail = masked.slice(number.end, to).split(/[,;:()]|\sו/)[0];
    const words = { lead, tail, near: lead + tail, before: contextBefore(masked, number.index, number.end + tail.length) };
    const past = reading.compared ? isPast(number, reading, sentence, lead) : null;
    const holds = ownersOf(number, reading, sentence).some((owner) => owner.numbers.some((fact) => (
      fits(number, fact, words) && (fact.delta || past === null || Boolean(fact.past) === past)
    )));
    // What the trader wrote themselves can be said again: "30 הימים האחרונים".
    const repeated = known.some((said) => said.value === number.value && said.noun && said.noun === number.noun && !number.kind);
    if ((holds && !LIMIT.test(lead)) || repeated) continue;
    return `המספר ${number.text} לא תואם לנתונים של מה שכתוב לידו. כל מספר צריך להופיע מיד אחרי השם שהוא שייך לו, בדיוק כמו בנתונים`;
  }
  return '';
}

/* ---------- "the best", "more than" and "went up" have to be what the code found ---------- */

const MEASURED = [
  ['winRate', /הצלחה/], ['profitFactor', /מקדם/], ['fees', /עמל/], ['drawdown', /ירידה ה?מקסימלית/], ['hours', /משך|זמן|ארוכ/],
  ['count', /נפוצ|נפוץ|שכיח|פעיל|סוחר|סחרת|חוזר|הרבה עסקאות|מספר העסקאות/],
];
const BAD = /הפסד|מפסיד|גרוע|חלש|חלשה|יקר|בעייתי|פוגע|נמוך|נמוכ/;
const GOOD = /רווח|מרוויח|טוב|חזק|מוצלח|גבוה|מצליח|עובד/;
const LITTLE = /קטן|קטנ|מעט|פחות/;

/** What a claim measures, and whether it says that it is high. Null when it cannot be told. */
function readClaim(phrase, sentence, above = '') {
  const measured = (text) => MEASURED.find(([, pattern]) => pattern.test(text));
  // "והנמוך ביותר" is about the number that was named before it.
  const [id] = measured(phrase) || (/גבוה|נמוכ|נמוך/.test(phrase) && measured(above)) || [];
  if (id) return { ids: [id], up: !(LITTLE.test(phrase) || /נמוכ|נמוך|חלש|גרוע|קצר/.test(phrase)) };
  if (!BAD.test(phrase) && !GOOD.test(phrase)) return null;
  const ids = AVERAGE.test(phrase) ? ['avg'] : ['net', ...(AVERAGE.test(sentence) ? ['avg'] : [])];
  return { ids, up: !BAD.test(phrase) !== LITTLE.test(phrase) };
}

/** The sentence up to a place, with the one before it when no number is named in it. */
function contextBefore(text, index, end = index) {
  const { start } = sentenceAt(text, index);
  const own = text.slice(start, end);
  return MEASURE.test(own) || !start ? own : text.slice(sentenceAt(text, start - 2).start, end);
}

const TOP = /הכי [א-ת]+(?: [א-ת]+)?|(?<![א-ת])[א-ת]+ ביותר/g;
const ENDS = ['best', 'worst', 'lossStreak', 'winStreak', 'streak', 'drawdown'];

function topProblem({ masked, mentions, numbers, entities, moved }) {
  for (const match of masked.matchAll(TOP)) {
    const { start, end } = sentenceAt(masked, match.index);
    const stop = match.index + match[0].length;
    const [last] = mentions.filter((mention) => mention.end <= match.index && mention.index >= start).slice(-1);
    const next = mentions.find((mention) => mention.index >= stop && mention.index < end);
    // "רצף ההפסדים הארוך ביותר הוא 8" is a number that is an end by itself.
    const first = numbers.find((number) => number.index >= stop && number.index < end);
    if (first && entities.some((entity) => entity.numbers.some((fact) => ENDS.includes(fact.id) && Math.abs(fact.value) === first.value))) continue;
    const from = Math.max(start, last?.end ?? 0, masked.slice(0, match.index).search(/(?:\S+\s+){0,3}$/));
    const phrase = masked.slice(from, stop).split(/[,;:()]/).pop();
    const about = (next || last || [...mentions].reverse().find((mention) => mention.end <= match.index))?.about || [];
    if (/שינוי|השתנ|פער/.test(phrase) && moved) {
      if (about.some((entity) => entity.moved)) continue;
      return `"${phrase.trim()}" לא מתאים למסקנות שבנתונים`;
    }
    const claim = readClaim(phrase, masked.slice(start, end), contextBefore(masked, match.index));
    const holds = claim
      ? about.some((entity) => claim.ids.some((id) => entity[claim.up ? 'highest' : 'lowest'].includes(id)))
      : about.some((entity) => [...entity.highest, ...entity.lowest].length);
    if (!holds) return `"${phrase.trim()}" לא מתאים למסקנות שבנתונים`;
  }
  return '';
}

const numberIn = (entity, id) => entity.numbers.find((fact) => fact.id === id && !fact.past && !fact.delta)?.value;
const MORE = new RegExp(`(?<![א-ת])[א-ת]+ יותר (?=[במ]|לעומת|${HIDDEN})|(?<![א-ת])יותר [א-ת]+ (?=[במ]|לעומת|${HIDDEN})`, 'g');

/** "X חזק יותר מ-Y": the two groups are compared again. */
function moreProblem({ masked, mentions }) {
  for (const match of masked.matchAll(MORE)) {
    const { start, end } = sentenceAt(masked, match.index);
    const [last] = mentions.filter((mention) => mention.end <= match.index && mention.index >= start).slice(-1);
    const next = mentions.find((mention) => mention.index >= match.index && mention.index < end);
    if (!last || !next) continue;
    const claim = readClaim(masked.slice(last.end, match.index + match[0].length), masked.slice(start, end));
    if (!claim) continue;
    const holds = claim.ids.some((id) => last.about.some((a) => next.about.some((b) => {
      const [x, y] = [numberIn(a, id), numberIn(b, id)];
      return x !== undefined && y !== undefined && (claim.up ? x > y : x < y);
    })));
    if (!holds) return `"${match[0]}" לא מתאים למספרים שבנתונים`;
  }
  return '';
}

const ALONE = new RegExp(`(?<![א-ת])(?:ה?יחיד(?:ה|ים|ות)?|רק ${HIDDEN}+)(?![א-ת])([^.,;]*)`, 'g');

/** "הסשן היחיד שברווח", "רק בלונדון אתה ברווח": the code counted how many there are. */
function aloneProblem({ masked, mentions, answer }) {
  for (const match of masked.matchAll(ALONE)) {
    const { start, end } = sentenceAt(masked, match.index);
    const [, side] = /(רווח|הפסד)/.exec(match[1]) || [];
    const here = mentions.filter((mention) => mention.index >= start && mention.index < end);
    const about = here[0]?.about || [...mentions].reverse().find((mention) => mention.end <= match.index)?.about || [];
    const wanted = { רווח: 'profit', הפסד: 'loss' }[side];
    const holds = wanted ? about.some((entity) => entity.alone === wanted) : match[0].startsWith('רק') || normalize(answer).includes('יחיד');
    if (!holds) return `"${match[0].replaceAll(HIDDEN, '').trim()}" לא מתאים למסקנות שבנתונים`;
  }
  return '';
}

const MOVED = /(?<![א-ת])ו?(?:(עלה|עלתה|עלו|עלייה|גדל|גדלה|גדלו|השתפרת|השתפר|השתפרה|השתפרו|שיפור|התחזק|התחזקה|התחזקו)|(ירד|ירדה|ירדו|ירידה(?! ה?מקסימלית)|קטן|קטנה|קטנו|נחלש|נחלשה|נחלשו|נחלשת|הידרדר|הידרדרה|הידרדרו|התדרדר|התדרדרה|התדרדרו))(?![א-ת])/g;
const TRENDS = [
  ['winRate', /הצלחה/], ['profitFactor', /מקדם/], ['avgR', /r ה?ממוצע/], ['avg', /ממוצע|תוחלת/], ['fees', /עמל/],
  ['drawdown', /ירידה ה?מקסימלית/], ['count', /מספר העסקאות|כמות העסקאות/], ['net', /נטו|רווח|הפסד|תוצא/],
];

/** "אחוז ההצלחה עלה": every number that is named has to have moved that way. */
function trendProblem({ masked, mentions, entities, compared }) {
  if (!compared) return '';
  const moves = [...masked.matchAll(MOVED)];
  for (const [i, match] of moves.entries()) {
    const { start, end } = sentenceAt(masked, match.index);
    const from = Math.max(start, i ? moves[i - 1].index + moves[i - 1][0].length : 0);
    const stop = match.index + match[0].length;
    const read = (text) => TRENDS.filter(([, pattern]) => pattern.test(text)).map(([id]) => id).filter((id, j, all) => id !== 'net' || all.length === 1 || !/ממוצע|מקדם/.test(text));
    const before = read(masked.slice(from, match.index));
    const ids = before.length ? before : read(masked.slice(stop, Math.min(end, moves[i + 1]?.index ?? end)));
    const last = mentions.filter((mention) => mention.end <= match.index && mention.index >= start).pop();
    const [entity] = last?.about || entities;
    const shrunk = /הפסד/.test(masked.slice(from, match.index)) && !/הצלחה|מקדם|ממוצע/.test(masked.slice(from, match.index));
    for (const id of ids.length ? ids : ['avg']) {
      const delta = entity.numbers.find((fact) => fact.id === id && fact.delta)?.value;
      if (delta === undefined) continue;
      if (match[1] ? (shrunk ? delta > 0 : delta < 0) : (shrunk ? delta < 0 : delta > 0)) return `"${match[0].trim()}" לא מתאים לשינוי שבנתונים`;
    }
  }
  return '';
}

/* ---------- all together ---------- */

function groupNames(entities) {
  const names = new Map();
  for (const entity of entities) {
    const own = entity.names.includes(normalize(TOTAL)) ? [...entity.names, ...TOTAL_NAMES] : entity.names;
    for (const name of new Set(own)) names.set(name, [...(names.get(name) || []), entity]);
  }
  return names;
}

/**
 * What is wrong with an answer, in words the AI can fix. '' when it holds.
 *
 * @param {string} raw the answer
 * @param {{ question: string, answer?: string, entities: object[], facts: string[], excerpts?: string[],
 *   basis?: string[], caveats?: string[], times?: { now: string[], past: string[] }|null }} data
 *   the facts it was written from. `answer` is the one that was written in code, `times` is
 *   what two compared periods are called, and `caveats` is what the screen says under the
 *   answer in any case.
 */
export function answerProblem(raw, { question, answer = '', entities, facts, excerpts = [], basis = [], caveats = [], times = null }) {
  const notes = normalize([question, ...excerpts].join(' '));
  const names = groupNames(entities);
  const text = normalize(plainAnswer(raw).replace(/([^.!?:])\n/g, '$1. '))
    .replace(/(\d{1,2}:\d{2}) ?(?:-|ל-?|עד(?: ה?-?)?) ?(\d{1,2}:\d{2})/g, '$1-$2')
    // The trader's own words, quoted, are not a claim about the numbers.
    .replace(/"([^"]{3,})"/g, (match, quoted) => (notes.includes(quoted) && !names.has(quoted) ? blank(match) : match))
    .replace(/[!?]/g, '.');
  if (text.length < 15) return 'התשובה ריקה';
  if (text.length > MAX_LENGTH) return 'התשובה ארוכה מדי, מספיקים 2-4 משפטים קצרים';
  if ((text.match(/[א-ת]/g) || []).length < (text.match(/[a-z]/g) || []).length) return 'התשובה לא בעברית';

  for (const pattern of [NOT_COUNTED, TIMES_MORE, ALL_OF, FORECAST, ADVICE]) {
    const [found] = pattern.exec(text) || [];
    if (found && !notes.includes(found)) return `"${found.trim()}" לא מופיע בנתונים`;
  }
  const given = normalize([...facts, ...basis].join(' '));
  const missing = [...text.matchAll(DATE), ...text.matchAll(TIME)].find(([found]) => !`${given} ${notes}`.includes(found));
  if (missing) return `"${missing[0]}" לא מופיע בנתונים`;

  const { masked: named, mentions } = hideNames(text, names);
  const spoken = new Map(times ? [...times.now.map((name) => [name, [false]]), ...times.past.map((name) => [name, [true]])] : []);
  const { masked: timed, mentions: moments } = hideNames(named, spoken);
  const masked = timed.replace(DATE, blank).replace(TIME, blank).replace(RULE, blank);
  const latin = new Set(`${given} ${notes} usd net ai pnl stop loss tradeos`.match(/[a-z][a-z0-9]*/g));
  const stranger = (masked.match(/(?<!\w)[a-z][a-z0-9]+/g) || []).find((name) => !latin.has(name));
  if (stranger) return `"${stranger}" לא מופיע בנתונים`;

  const reading = {
    masked, mentions, entities, answer, times: moments, compared: Boolean(times), moved: entities.some((entity) => entity.moved),
    numbers: readNumbers(masked), known: readNumbers(normalize(question).replace(DATE, blank)),
  };
  const problem = numberProblem(reading) || topProblem(reading) || moreProblem(reading) || aloneProblem(reading) || trendProblem(reading);
  if (problem) return problem;
  // How many trades there were is a fact with any number of them. What they earned is not.
  const concludes = reading.numbers.some(({ units }) => !units.includes('count'));
  if (concludes && mentions.some(({ about }) => about.every((entity) => entity.small)) && !SMALL_SAID.test([text, ...caveats].join(' '))) {
    return 'יש בתשובה קבוצה עם מדגם קטן, וצריך לכתוב לידה שזה מדגם קטן';
  }
  return '';
}
