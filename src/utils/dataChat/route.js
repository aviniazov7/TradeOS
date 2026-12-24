import { ALL_TIME } from './periods';
import { planQuestion } from './question';
import { normalize } from './text';

// The chat has one box for every question, so each one has to find who answers it:
//
//   data   the trader's own trades. The code works out the numbers and the AI only puts
//          them into words, so a question about the trader must never end up in "talk".
//   check  the open risk and the trading plan, the card that needs no AI
//   talk   everything else: what a word means, how a method works, the market
//
// "מה אחוז ההצלחה שלי" is data, and "מה זה אחוז הצלחה" is not.

const word = (body) => new RegExp(`(?<![א-תa-z])(?:[ושהבלמכ]{1,3}-?)?(?:${body})(?![א-תa-z])`);

/** The question speaks of the one who asks. "תסביר לי" only looks like it. */
const ASIDE = /(?:תסביר(?:י)?|הסבר|הסבירי|ספר|תספר|תגיד|תן|תני|תראה|הראה|תלמד|למד|תעזור)(?: אותי| לי)/g;
const PERSONAL = word(
  'שלי|אצלי|עליי|עלי|אני|לי|ביומן|העסקאות|בעסקאות|הפסדתי|הרווחתי|סחרתי|לקחתי|עשיתי|סגרתי|פתחתי|יצאתי|נכנסתי|כתבתי|my|i|am|me|mine',
);

const CHECK = word(
  '(?:בדיק(?:ה|ת)|בדוק|בדקי?|תבדוק|תבדקי) (?:\\S+ ){0,3}ה?(?:סיכון|תו?כנית)|סיכון (?:\\S+ ){0,3}(?:כרגע|עכשיו|היום|סביר|גבוה מדי)|(?:כרגע|עכשיו) (?:\\S+ ){0,3}ה?סיכון'
  + '|עומד(?:ת)? ב(?:תו?כנית|כללים|חוקים)|שומר(?:ת)? על ה?(?:תו?כנית|כללים|חוקים)|מפקח ה?סיכון|אנליסט|דו"?ח (?:מלא|סיכון)',
);

// "מה זה LPS", "תסביר את ההבדל". What follows is a thing to explain and not a number to look up.
const EXPLAIN = /^(?:אז |ו)?(?:מה (?:זה|זאת|זו|אלה|ה?(?:הבדל|משמעות|הגדרה|פירוש))(?![א-ת])|(?:ה|ת)סביר|הסבר|ספר לי על|תלמד|למד אותי|what (?:is|are|does)|explain|teach|(?:tell|teach) me about)/;
const DEFINE = /^(?:אז |ו)?(?:מהו|מהי|מהם|מהן)(?![א-ת])/;
// "איך מזהים Spring", "מתי כדאי לצאת מעסקה": how it is done, by anyone.
const HOW = /(?:^|\s)(?:ו?איך|ו?כיצד) (?:אני )?(?:צריך |אפשר |כדאי |נכון |יכול )?(?:מזהי?ם|מזהה|סוחרים|נכנסים|יוצאים|משתמשים|מחשבים|קוראים|שמים|מציבים|בונים|עובד(?:ים|ת)?|עושים|מתחילים|לומדים|יודע(?:ים)?|ל(?!שפר|השתפר|הפסיק)[א-ת]{3,})(?![א-ת])|how (?:do|does|to|can)(?![a-z])/;
const ADVICE = word('(?:כדאי|צריך|אפשר|מותר|נכון|עדיף|טוב)(?: לי)? (?:לצאת|להיכנס|לסגור|לשים|להציב|להזיז|לקחת|להשתמש|לחכות|לממש|ללמוד|להתחיל)');

// Words that only go on from what was said: "ולמה?", "ואיפה?".
const bare = (plan) => !plan.dims.length && !plan.filters.length && !plan.metric && !plan.missing.length
  && plan.period === ALL_TIME && ['lose', 'win', 'both', 'why', 'overview'].includes(plan.topic);

/**
 * Who answers a question.
 *
 * @param {string} question as the trader wrote it
 * @param {{ now?: Date, known?: object[], previous?: object|null, talked?: boolean }} [options]
 *   as in planQuestion(). `talked` when the last answer was not about the trades.
 * @returns {{ way: 'data'|'check'|'talk', plan: object, personal: boolean }}
 */
export function routeQuestion(question, { talked = false, ...options } = {}) {
  const plan = planQuestion(question, options);
  const text = normalize(question).replace(/[?!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const personal = PERSONAL.test(text.replace(ASIDE, ' '));
  const way = (name) => ({ way: name, plan, personal });

  if (['help', 'thanks', 'backtest'].includes(plan.topic)) return way('data');
  if (CHECK.test(text)) return way('check');
  if (plan.topic === 'market') return way('talk');
  if (HOW.test(text) || ADVICE.test(text)) return way('talk');
  if (!personal && (EXPLAIN.test(text) || (DEFINE.test(text) && !plan.metric))) return way('talk');
  if (!personal && (!plan.clear || (talked && bare(plan)))) return way('talk');
  return way('data');
}
