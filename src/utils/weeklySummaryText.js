import { formatCurrency } from './formatters';
import { israelClock, shiftDay, weekStartOf, weekdayOf, weeksBetween } from './israelClock';
import { SESSION_LABELS_HE } from './marketSessions';
import { setupLabel } from './setupStats';
import { mistakeLabel } from './tagMistakeStats';
import { WEEKLY_MIN_TRADES, WEEKLY_WINDOW } from './weeklySummary';

// The weekly summary in words. One place, so the page, the line on the home
// page and the notification on the phone say the same thing. They speak about
// the week that is summed up, often not the current one, so it is "בשבוע הזה"
// and never "השבוע" on its own.

export const WEEKDAY_NAMES = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'];
export const WEEKDAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const NAME_LENGTH = 40;

// A name the trader typed, in either language, stays in one piece inside a
// Hebrew sentence, and is short enough for one.
function named(name) {
  const letters = [...String(name).replace(/\s+/g, ' ')];
  return `\u2068${letters.length > NAME_LENGTH ? `${letters.slice(0, NAME_LENGTH - 1).join('')}…` : letters.join('')}\u2069`;
}

const count = (n) => (n === 1 ? 'עסקה אחת' : `${n} עסקאות`);
const inTrades = (n) => (n === 1 ? 'בעסקה אחת' : `ב-${n} עסקאות`);
export const tradesCount = count;

/** "13/12" */
export const dayMonth = (dayKey) => `${dayKey.slice(8, 10)}/${dayKey.slice(5, 7)}`;

/** "13/12 עד 19/12", with the years when they are not this year's. */
export function weekRange(from, to, today = to) {
  const year = today.slice(0, 4);
  const full = from.slice(0, 4) !== year || to.slice(0, 4) !== year;
  const write = (dayKey) => (full ? `${dayMonth(dayKey)}/${dayKey.slice(0, 4)}` : dayMonth(dayKey));
  return from === to ? write(from) : `${write(from)} עד ${write(to)}`;
}

/** How far back a week is: "השבוע", "השבוע שעבר", "לפני 5 שבועות". */
export function weekName(week, today) {
  const back = weeksBetween(week, weekStartOf(today));
  if (back <= 0) return 'השבוע';
  if (back === 1) return 'השבוע שעבר';
  return back === 2 ? 'לפני שבועיים' : `לפני ${back} שבועות`;
}

/** The next planned sending, and what it will be about. */
export function nextSendText({ day, time, week }) {
  const end = shiftDay(week, 6);
  return `הבא: ${WEEKDAY_NAMES[weekdayOf(day)]} ${dayMonth(day)} ב-${time}. יסכם את ${weekRange(week, day < end ? day : end)}.`;
}

const KIND_NAMES = {
  strategy: 'אסטרטגיה',
  setup: 'טריגר',
  pair: 'נכס',
  session: 'סשן',
  direction: 'כיוון',
  mistake: 'טעות שסימנת',
  trade: 'עסקה אחת',
};

/** '' for a trade with no direction. */
export const directionName = (direction) => ({ long: 'לונג', short: 'שורט' }[direction] || '');

function valueName(by, value) {
  if (by === 'setup') return setupLabel(value);
  if (by === 'session') return SESSION_LABELS_HE[value] || value;
  if (by === 'direction') return directionName(value);
  if (by === 'mistake') return mistakeLabel(value);
  return value || 'ללא שם';
}

/** One row of "what worked" or "what cost money": its name, what it is, and how many trades. */
export function rowLabel({ by, value, trades }) {
  return { name: valueName(by, value), kind: KIND_NAMES[by], count: by === 'trade' ? '' : count(trades) };
}

// The trader's own words for a mistake are in quotes. They can start with "לא".
const quoted = (mistake) => `"${named(mistakeLabel(mistake))}"`;

function rowPhrase(row, money) {
  const value = valueName(row.by, row.value);
  if (row.by === 'trade') return `עסקה אחת ב-${named(value)}, ${money(row.net)}`;
  if (row.by === 'mistake') return `הטעות ${quoted(row.value)}, ${money(row.net)} ${inTrades(row.trades)}`;
  const lead = { strategy: 'האסטרטגיה ', setup: 'הטריגר ', session: 'סשן ' }[row.by] || '';
  return `${lead}${named(value)}, ${money(row.net)} ${inTrades(row.trades)}`;
}

const MISTAKE_ADVICE = {
  early_exit: 'לא לצאת לפני היעד',
  moved_sl: 'לא להזיז את הסטופ',
  oversized: 'להקטין את הפוזיציה',
  no_plan: 'להיכנס רק עם תוכנית',
  fomo_entry: 'לא להיכנס מפומו',
  revenge_trade: 'לא לפתוח עסקת נקמה',
};

/** The one thing, as something to do. */
export function improveTitle({ kind, value }) {
  switch (kind) {
    case 'mistake': return MISTAKE_ADVICE[value] || `לא לחזור על הטעות ${quoted(value)}`;
    case 'stop': return 'לצאת בסטופ שתכננת';
    case 'noStop': return 'להיכנס רק עם סטופ';
    case 'afterLosses': return `לעצור את היום אחרי ${value} הפסדים ברצף`;
    case 'overtrading': return `לעצור אחרי ${value} עסקאות ביום`;
    case 'pair': return `להקטין סיכון ב-${named(value)}`;
    case 'session': return `להקטין סיכון בסשן ${named(valueName('session', value))}`;
    case 'strategy': return `להקטין סיכון באסטרטגיה ${named(value)}`;
    case 'missingStop': return 'לרשום סטופ בכל עסקה';
    case 'missingStrategy': return 'לרשום אסטרטגיה בכל עסקה';
    case 'early': return 'עוד מוקדם לחפש הרגלים';
    default: return 'אין הרגל אחד שחוזר ועולה כסף';
  }
}

/** Which trades it is about, or why there is nothing to point at. */
export function improveReason({ improve, trades, weeks, windowTrades }) {
  const { kind, value, week, window } = improve;
  const bad = window && `ב-${window.badWeeks} מתוך ${window.activeWeeks} שבועות`;
  const of = week.trades === trades ? 'לכל העסקאות בשבוע הזה' : `ל-${week.trades} מתוך ${trades} העסקאות בשבוע הזה`;
  switch (kind) {
    case 'mistake': return `${window.trades === 1 ? 'עסקה שסימנת בה' : 'עסקאות שסימנת בהן'} ${quoted(value)}.`;
    case 'stop': return 'עסקאות שהפסידו יותר ממה שתכננת בסטופ. הסכום הוא רק ההפסד הנוסף.';
    case 'noStop': return 'עסקאות שנפתחו בלי סטופ.';
    case 'afterLosses': return `עסקאות שנפתחו אחרי ${value} הפסדים ברצף באותו יום.`;
    case 'overtrading': return `עסקאות מעבר ל-${value} הראשונות באותו יום.`;
    case 'pair': return `כל העסקאות ב-${named(value)}. הפסדת בו ${bad}.`;
    case 'session': return `כל העסקאות בסשן ${named(valueName('session', value))}. הפסדת בו ${bad}.`;
    case 'strategy': return `כל העסקאות באסטרטגיה ${named(value)}. הפסדת בה ${bad}.`;
    case 'missingStop': return `${of} לא רשום סטופ. בלי סטופ אי אפשר לדעת כמה סיכנת וכמה R הרווחת.`;
    case 'missingStrategy': return `${of} לא רשומה אסטרטגיה או טריגר. בלי זה אי אפשר לדעת מה עובד.`;
    case 'early': return `מ-${WEEKLY_MIN_TRADES} עסקאות ב-${WEEKLY_WINDOW} שבועות אפשר לחפש מה חוזר ועולה כסף. כרגע יש ${windowTrades}.`;
    default: return `נבדקו ${weeks} שבועות, ולא נמצא הרגל שחזר גם בשבוע הזה ועלה כסף. תמשיך לתעד.`;
  }
}

/** A line on last week's one thing: did it happen again. */
export function followUpText({ kind, trades, money: amount }, money = formatCurrency) {
  const group = kind === 'pair' || kind === 'session' || kind === 'strategy';
  if (!trades) return group ? 'הפעם לא היו עסקאות כאלה.' : 'הפעם זה לא קרה.';
  return `${group ? 'בשבוע הזה' : 'זה קרה שוב'}: ${count(trades)}, ${money(amount)}.`;
}

const shortDay = (weekday) => `יום ${WEEKDAY_LETTERS[weekday]}`;

/**
 * When a trade in the list was opened, in Israel time: "יום ג׳ 14:30". A trade
 * counts on the day it closed, so one that closed on another day says that too:
 * "יום ג׳ 21:45 עד יום ד׳", or "10/12 עד יום ד׳" from an earlier week.
 */
export function tradeWhen({ at, timed, closed }) {
  const { day, weekday, minute } = israelClock(at);
  const time = timed ? ` ${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}` : '';
  const opened = `${shortDay(weekday)}${time}`;
  if (!closed || closed <= day) return opened;
  return `${day < weekStartOf(closed) ? dayMonth(day) : opened} עד ${shortDay(weekdayOf(closed))}`;
}

/** True when there is something to do, not only a note that nothing was found. */
export const hasAdvice = (improve) => !!improve && improve.kind !== 'early' && improve.kind !== 'none';

/**
 * The notification. Every line starts with a Hebrew word, so a phone lays it
 * out right to left. Null when there is nothing to tell: no trade closed in
 * any of the weeks. `tooMany` is a week the server could not read whole.
 */
export function weeklyPushText(summary, { money = formatCurrency, tooMany = false } = {}) {
  const title = `📊 סיכום שבועי: ${weekRange(summary.week, summary.through)}`;
  if (tooMany) return { title, body: 'נסגרו מאות עסקאות בשבוע הזה. הסיכום המלא מחכה באתר.' };
  if (!summary.windowTrades) return null;
  if (!summary.trades) return { title, body: 'לא נסגרו עסקאות בשבוע הזה.' };
  const rate = summary.wins + summary.losses > 0 ? `, ${Math.round(summary.winRate)}% הצלחה` : '';
  const lines = [`נטו ${money(summary.net)} ${inTrades(summary.trades)}${rate}`];
  if (summary.worked.length) lines.push(`עבד: ${rowPhrase(summary.worked[0], money)}`);
  if (summary.cost.length) lines.push(`עלה כסף: ${rowPhrase(summary.cost[0], money)}`);
  if (hasAdvice(summary.improve)) lines.push(`לשפר: ${improveTitle(summary.improve)}`);
  return { title, body: lines.join('\n') };
}
