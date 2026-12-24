import { describe, expect, it } from 'vitest';
import { buildWeeklySummary } from './weeklySummary';
import { nextWeeklySend } from './weeklySchedule';
import {
  followUpText, hasAdvice, improveReason, improveTitle, nextSendText, rowLabel, tradeWhen, weekName, weekRange, weeklyPushText,
} from './weeklySummaryText';

// Winter clock: Israel is UTC+2. The week is 13/12/2026 (Sunday) to 19/12/2026.
const WEEK = '2026-12-13';
const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
const plain = (s) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '');
let seq = 0;
function trade(day, pnl, more = {}) {
  seq += 1;
  const { open = '12:00', close = '12:30', ...fields } = more;
  return {
    id: `t${seq}`, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London', strategy: 'Breakout',
    stopLoss: 90, entryPrice: 100, riskAmount: 100, result: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'breakeven', netPnl: pnl,
    entryDate: il(day, open), exitDate: il(day, close), ...fields,
  };
}
const push = (trades, today = '2026-12-20') => {
  const text = weeklyPushText(buildWeeklySummary(trades, { week: WEEK, today }));
  return text && { title: plain(text.title), body: plain(text.body).split('\n') };
};

describe('dates', () => {
  it('writes the week without a year, unless it is not one year', () => {
    expect(weekRange('2026-12-13', '2026-12-19')).toBe('13/12 עד 19/12');
    expect(weekRange('2026-12-27', '2027-01-02')).toBe('27/12/2026 עד 02/01/2027');
    expect(weekRange('2025-12-14', '2025-12-20', '2026-12-20')).toBe('14/12/2025 עד 20/12/2025');
    expect(weekRange('2026-12-13', '2026-12-13')).toBe('13/12');
  });

  it('says how far back a week is', () => {
    const names = ['2026-12-20', '2026-12-13', '2026-12-06', '2026-11-29'].map((week) => weekName(week, '2026-12-23'));
    expect(names).toEqual(['השבוע', 'השבוע שעבר', 'לפני שבועיים', 'לפני 3 שבועות']);
  });

  it('says when the next summary comes, and which days it will cover', () => {
    const next = (day) => nextSendText(nextWeeklySend({ enabled: true, day, time: '08:00' }, il('2026-12-23').getTime()));
    expect(next(0)).toBe('הבא: יום ראשון 27/12 ב-08:00. יסכם את 20/12 עד 26/12.');
    // On a Friday the week is not over yet.
    expect(next(5)).toBe('הבא: יום שישי 25/12 ב-08:00. יסכם את 20/12 עד 25/12.');
    expect(next(6)).toBe('הבא: שבת 26/12 ב-08:00. יסכם את 20/12 עד 26/12.');
  });

  it('writes when a trade was opened, and leaves out an hour nobody knows', () => {
    expect(tradeWhen({ at: il('2026-12-15', '09:05').getTime(), timed: true })).toBe('יום ג׳ 09:05');
    expect(tradeWhen({ at: il('2026-12-19', '00:00').getTime(), timed: false })).toBe('יום ש׳');
  });

  // The chart has a trade on the day it closed. The list must not seem to say another day.
  it('writes both days of a trade that closed on another one', () => {
    const when = (day, time, closed, timed = true) => tradeWhen({ at: il(day, time).getTime(), timed, closed });
    expect(when('2026-12-15', '21:45', '2026-12-15')).toBe('יום ג׳ 21:45');
    expect(when('2026-12-15', '21:45', '2026-12-16')).toBe('יום ג׳ 21:45 עד יום ד׳');
    expect(when('2026-12-16', '00:00', '2026-12-17', false)).toBe('יום ד׳ עד יום ה׳');
    // A Thursday of an earlier week is not the Thursday on the screen.
    expect(when('2026-12-10', '14:30', '2026-12-17')).toBe('10/12 עד יום ה׳');
    expect(when('2026-12-12', '23:50', '2026-12-13')).toBe('12/12 עד יום א׳');
    // Israel's clock decides: 23:30 in UTC is already the next day.
    expect(tradeWhen({ at: Date.parse('2026-12-15T23:30:00Z'), timed: true, closed: '2026-12-16' })).toBe('יום ד׳ 01:30');
  });
});

describe('the notification', () => {
  it('has the week, the net, what worked, what cost money and one thing', () => {
    const fomo = { mistakes: ['fomo_entry'], pair: 'SOLUSDT', session: 'New York', strategy: 'News', direction: 'short' };
    expect(push([
      trade('2026-12-13', 150), trade('2026-12-14', 260, { strategy: 'Pullback', pair: 'ETHUSDT' }), trade('2026-12-15', 0.5, { session: 'Asia' }),
      trade('2026-12-16', -80, fomo), trade('2026-12-17', -100, fomo),
    ])).toEqual({
      title: '📊 סיכום שבועי: 13/12 עד 19/12',
      body: [
        'נטו +$230.50 ב-5 עסקאות, 60% הצלחה',
        'עבד: לונג, +$410.50 ב-3 עסקאות',
        'עלה כסף: הטעות "כניסה מפומו", -$180.00 ב-2 עסקאות',
        'לשפר: לא להיכנס מפומו',
      ],
    });
  });

  it('tells about the big loss, and quotes a mistake in the trader\'s own words', () => {
    expect(push([
      trade('2026-12-14', -80, { pair: 'ADAUSDT' }),
      trade('2026-12-15', -6, { pair: 'SOLUSDT', mistakes: ['לא חיכיתי לסגירת נר'] }),
    ]).body).toEqual([
      'נטו -$86.00 ב-2 עסקאות, 0% הצלחה',
      'עלה כסף: עסקה אחת ב-ADAUSDT, -$80.00',
      'לשפר: לא לחזור על הטעות "לא חיכיתי לסגירת נר"',
    ]);
  });

  it('starts every line with a Hebrew letter, so a phone lays it out right to left', () => {
    const name = 'Order Block + FVG';
    const { title, body } = weeklyPushText(buildWeeklySummary([
      trade('2026-12-13', 150, { strategy: name }), trade('2026-12-14', 100, { strategy: name }),
      trade('2026-12-15', -90, { mistakes: ['Late entry'] }), trade('2026-12-16', -20, { direction: 'short' }),
    ], { week: WEEK, today: '2026-12-20' }));
    for (const line of [title.replace('📊 ', ''), ...body.split('\n')]) expect(line).toMatch(/^[א-ת]/);
    // A name in Latin letters is closed in its own direction.
    expect(body).toContain(`\u2068${name}\u2069`);
    expect(body).toContain('\u2068Late entry\u2069');
  });

  it('counts one trade as one trade, and has no rate when nothing was won or lost', () => {
    expect(push([trade('2026-12-14', 50)]).body).toEqual(['נטו +$50.00 בעסקה אחת, 100% הצלחה', 'עבד: עסקה אחת ב-BTCUSDT, +$50.00']);
    expect(push([trade('2026-12-14', 0)]).body).toEqual(['נטו +$0.00 בעסקה אחת']);
  });

  it('ends on the last day it covers when the week is not over', () => {
    expect(push([trade('2026-12-14', 50)], '2026-12-17').title).toBe('📊 סיכום שבועי: 13/12 עד 17/12');
  });

  it('is one short line for a week without trades, and nothing for someone who stopped trading', () => {
    expect(push([trade('2026-12-01', 50)])).toEqual({ title: '📊 סיכום שבועי: 13/12 עד 19/12', body: ['לא נסגרו עסקאות בשבוע הזה.'] });
    expect(push([trade('2026-09-01', 50)])).toBeNull();
    expect(push([])).toBeNull();
  });

  it('does not give advice when there is none', () => {
    const wins = Array.from({ length: 10 }, (_, i) => trade('2026-12-14', 10, { open: `${10 + i}:00`, close: `${10 + i}:20` }));
    expect(push(wins).body.join()).not.toContain('לשפר');
  });
});

describe('the one thing in words', () => {
  const improve = (kind, value, more = {}) => ({
    kind, value, week: { trades: 2, money: -50 }, window: { trades: 9, money: -400, badWeeks: 3, activeWeeks: 4 }, ...more,
  });
  const about = (i, more = {}) => plain(improveReason({ improve: i, trades: 5, weeks: 8, windowTrades: 30, ...more }));

  it('has a title and a reason for every kind', () => {
    const kinds = [
      ['mistake', 'moved_sl'], ['mistake', 'my own mistake'], ['stop', null], ['noStop', null], ['afterLosses', 2], ['overtrading', 4],
      ['pair', 'XAUUSD'], ['session', 'New York'], ['strategy', 'Range'], ['missingStop', null], ['missingStrategy', null], ['early', null], ['none', null],
    ];
    const all = kinds.map(([kind, value]) => `${plain(improveTitle({ kind, value }))} | ${about(improve(kind, value))}`);
    expect(all).toEqual([
      'לא להזיז את הסטופ | עסקאות שסימנת בהן "הזזת סטופ לוס".',
      'לא לחזור על הטעות "my own mistake" | עסקאות שסימנת בהן "my own mistake".',
      'לצאת בסטופ שתכננת | עסקאות שהפסידו יותר ממה שתכננת בסטופ. הסכום הוא רק ההפסד הנוסף.',
      'להיכנס רק עם סטופ | עסקאות שנפתחו בלי סטופ.',
      'לעצור את היום אחרי 2 הפסדים ברצף | עסקאות שנפתחו אחרי 2 הפסדים ברצף באותו יום.',
      'לעצור אחרי 4 עסקאות ביום | עסקאות מעבר ל-4 הראשונות באותו יום.',
      'להקטין סיכון ב-XAUUSD | כל העסקאות ב-XAUUSD. הפסדת בו ב-3 מתוך 4 שבועות.',
      'להקטין סיכון בסשן ניו יורק | כל העסקאות בסשן ניו יורק. הפסדת בו ב-3 מתוך 4 שבועות.',
      'להקטין סיכון באסטרטגיה Range | כל העסקאות באסטרטגיה Range. הפסדת בה ב-3 מתוך 4 שבועות.',
      'לרשום סטופ בכל עסקה | ל-2 מתוך 5 העסקאות בשבוע הזה לא רשום סטופ. בלי סטופ אי אפשר לדעת כמה סיכנת וכמה R הרווחת.',
      'לרשום אסטרטגיה בכל עסקה | ל-2 מתוך 5 העסקאות בשבוע הזה לא רשומה אסטרטגיה או טריגר. בלי זה אי אפשר לדעת מה עובד.',
      'עוד מוקדם לחפש הרגלים | מ-10 עסקאות ב-8 שבועות אפשר לחפש מה חוזר ועולה כסף. כרגע יש 30.',
      'אין הרגל אחד שחוזר ועולה כסף | נבדקו 8 שבועות, ולא נמצא הרגל שחזר גם בשבוע הזה ועלה כסף. תמשיך לתעד.',
    ]);
  });

  it('speaks about one trade as one', () => {
    expect(about(improve('mistake', 'moved_sl', { window: { trades: 1, money: -5, badWeeks: 1, activeWeeks: 1 } }))).toBe('עסקה שסימנת בה "הזזת סטופ לוס".');
  });

  it('says "all" when it is about every trade of the week', () => {
    expect(about(improve('missingStop', null, { window: null }), { trades: 2 })).toMatch(/^לכל העסקאות בשבוע הזה לא רשום סטופ\./);
  });

  it('tells a thing to do from a note', () => {
    expect(hasAdvice({ kind: 'stop' })).toBe(true);
    expect(hasAdvice({ kind: 'missingStop' })).toBe(true);
    expect(hasAdvice({ kind: 'early' })).toBe(false);
    expect(hasAdvice({ kind: 'none' })).toBe(false);
    expect(hasAdvice(null)).toBe(false);
  });

  it('says whether last week\'s one thing came back', () => {
    const line = (more) => plain(followUpText({ kind: 'afterLosses', trades: 0, money: 0, ...more }));
    expect(line()).toBe('הפעם זה לא קרה.');
    expect(line({ trades: 1, money: -25 })).toBe('זה קרה שוב: עסקה אחת, -$25.00.');
    expect(line({ kind: 'pair' })).toBe('הפעם לא היו עסקאות כאלה.');
    expect(line({ kind: 'pair', trades: 3, money: 40 })).toBe('בשבוע הזה: 3 עסקאות, +$40.00.');
  });
});

describe('a row of the summary', () => {
  it('has a name in Hebrew, what it is, and a count', () => {
    expect(rowLabel({ by: 'session', value: 'New York', trades: 3 })).toEqual({ name: 'ניו יורק', kind: 'סשן', count: '3 עסקאות' });
    expect(rowLabel({ by: 'direction', value: 'short', trades: 1 })).toEqual({ name: 'שורט', kind: 'כיוון', count: 'עסקה אחת' });
    expect(rowLabel({ by: 'mistake', value: 'fomo_entry', trades: 2 })).toMatchObject({ name: 'כניסה מפומו', kind: 'טעות שסימנת' });
    expect(rowLabel({ by: 'trade', value: 'BTCUSDT', trades: 1 })).toEqual({ name: 'BTCUSDT', kind: 'עסקה אחת', count: '' });
    expect(rowLabel({ by: 'trade', value: '', trades: 1 }).name).toBe('ללא שם');
  });
});
