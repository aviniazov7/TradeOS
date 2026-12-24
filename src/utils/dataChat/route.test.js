import { describe, expect, it } from 'vitest';
import { knownNames } from './names';
import { routeQuestion } from './route';
import { readRows } from './rows';

const NOW = new Date(2026, 11, 24, 14, 0);
const trades = Array.from({ length: 24 }, (_, i) => ({
  id: `t${i}`, status: 'closed', pair: ['BTCUSDT', 'ETHUSDT', 'XAUUSD'][i % 3], strategy: ['Wyckoff', 'Order Block'][i % 2], trigger: ['Spring', 'LPS'][i % 2],
  direction: i % 2 ? 'long' : 'short', timeframe: '15m', result: i % 3 ? 'win' : 'loss', pnl: i % 3 ? 50 : -60,
  entryDate: new Date(2026, 11, 1 + (i % 20), 10), exitDate: new Date(2026, 11, 1 + (i % 20), 12), mistakes: i % 5 ? [] : ['fomo_entry'],
}));
const known = knownNames(readRows(trades), ['Wyckoff', 'Order Block']);
const way = (question, options = {}) => routeQuestion(question, { now: NOW, known, ...options }).way;
const goes = (to, questions) => it.each(questions)(`"%s" is ${to}`, (question) => expect(way(question)).toBe(to));

describe('questions about the trader', () => {
  goes('data', [
    'איפה אני מפסיד הכי הרבה?', 'איזו אסטרטגיה הכי טובה שלי?', 'מה השתנה החודש?', 'באילו שעות אני סוחר הכי טוב?',
    'איזו טעות עולה לי הכי הרבה?', 'איך אני סוחר אחרי הפסד?', 'מה 3 הטעויות שחוזרות אצלי?', 'איזה מטבע אני הכי הרבה לוקח עליו עסקאות',
    'מה אחוז ההצלחה שלי בזהב?', 'מהו מקדם הרווח שלי', 'מהי האסטרטגיה הכי טובה שלי', 'כמה עמלות שילמתי?', 'כמה הרווחתי החודש', 'כמה הפסדתי השבוע?',
    'איך אני סוחר?', 'איך אני בזהב?', 'איך הלך לי אתמול', 'תסכם לי את החודש', 'BTC', 'BTC או ETH?', 'לונג או שורט, מה עובד לי יותר טוב?',
    'מה כדאי לי לשפר', 'איך אני יכול להשתפר', 'איך לשפר את התוצאות', 'למה אני מפסיד?', 'למה הפסדתי החודש', 'מתי הכי כדאי לי לסחור', 'האם השתפרתי?',
    'מה העסקה הכי טובה שלי?', 'מה 5 העסקאות האחרונות שלי?', 'תראה לי את ההפסדים הגדולים שלי', 'כמה עסקאות פתוחות יש לי', 'מה כתבתי על FOMO?',
    'מה אתה ממליץ לי לעשות', 'איך להפסיק להפסיד בזהב', 'מה הסיכון הממוצע שלי לעסקה', 'איך אני ב-DOGE?', 'what is my best strategy', 'how am i doing', 'where do i lose the most',
    // Not clear what to check, but it is about the trader. The numbers still come from the code.
    'מה דעתך עליי', 'מה הסגנון שלי', 'האם אני עקבי',
    // These have a ready answer that costs nothing.
    'היי', 'תודה!', 'מה אתה יודע לעשות?', 'מה הבקטסט שלי מראה',
  ]);
});

describe('the risk and the plan', () => {
  goes('check', [
    'האם הסיכון שלי כרגע סביר?', 'מה הסיכון שלי עכשיו', 'בדוק את הסיכון שלי', 'בדיקת סיכון ותוכנית', 'תבדוק אם אני עומד בתוכנית',
    'האם אני עומד בתוכנית המסחר שלי?', 'האם אני שומר על הכללים', 'מה אומר האנליסט', 'דוח סיכון',
  ]);
});

describe('everything else', () => {
  goes('talk', [
    // Names from the journal, in a question that is not about the trader.
    'מה זה Spring?', 'מה זה LPS בשיטת ויקוף', 'תסביר לי על Order Block', 'מה ההבדל בין LPS ל-Spring', 'מהי שיטת ויקוף', 'מהו פער מחירים',
    'מה זה אחוז הצלחה', 'מה זה מקדם רווח?', 'תסביר לי מה זה ירידה מקסימלית', 'איך מזהים Spring', 'איך סוחרים בסשן לונדון?', 'איך להציב סטופ לוס',
    'איך אני יכול לזהות איסוף', 'מתי כדאי לצאת מעסקה?', 'מתי כדאי לי להזיז סטופ', 'איפה נכון לשים סטופ בזהב', 'what is a liquidity sweep', 'how do i set a stop loss',
    'מה מחיר הביטקוין', 'האם לקנות עכשיו BTC', 'האם ביטקוין יעלה', 'בננה', 'ספר לי בדיחה', 'תן דוגמה',
  ]);
});

it('says when a question speaks of the trader', () => {
  const personal = (question) => routeQuestion(question, { now: NOW, known }).personal;
  expect(personal('מתי כדאי לי להזיז סטופ')).toBe(true);
  expect(personal('איך אני יכול לזהות איסוף')).toBe(true);
  expect(personal('תסביר לי מה זה Spring')).toBe(false);
  expect(personal('איך מזהים Spring')).toBe(false);
});

describe('words that go on from the last answer', () => {
  it('stay with the one who gave it', () => {
    expect(way('ולמה?', { talked: true })).toBe('talk');
    expect(way('תן דוגמה', { talked: true })).toBe('talk');
    const { plan } = routeQuestion('איזו אסטרטגיה הכי טובה שלי', { now: NOW, known });
    const next = routeQuestion('ולמה?', { now: NOW, known, previous: { ...plan, focus: { dimension: 'strategy', keys: ['Wyckoff'] } } });
    expect(next).toMatchObject({ way: 'data', plan: { goesOn: true, topic: 'win' } });
  });

  it('do not hold back a new question about the trader', () => {
    expect(way('למה אני מפסיד?', { talked: true })).toBe('data');
    expect(way('ומה עם ETH?', { talked: true })).toBe('data');
  });
});
