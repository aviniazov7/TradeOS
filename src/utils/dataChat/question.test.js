import { describe, expect, it } from 'vitest';
import { knownNames } from './names';
import { planQuestion } from './question';
import { readRows } from './rows';

const NOW = new Date(2026, 11, 24, 14, 0);
const PAIRS = ['BTCUSDT', 'ETHUSDT', 'XAUUSD', 'NAS100', 'MNQ', 'EURUSD'];
const trades = Array.from({ length: 60 }, (_, i) => ({
  id: `t${i}`, status: 'closed', pair: PAIRS[i % 6], strategy: ['Wyckoff', 'Order Block', 'פריצה'][i % 3],
  direction: i % 2 ? 'long' : 'short', timeframe: ['15m', '1H'][i % 2], result: i % 3 ? 'win' : 'loss', pnl: i % 3 ? 50 : -60,
  entryDate: new Date(2026, 10, 1 + (i % 28), 8 + (i % 12), 10), exitDate: new Date(2026, 10, 1 + (i % 28), 9 + (i % 12), 10),
  mistakes: i % 5 === 0 ? ['fomo_entry'] : [], tags: i % 7 === 0 ? ['fomo', 'planned'] : [], emotionBefore: i % 4 ? 'confident' : 'fomo',
  marketRegime: i % 2 ? 'Trending' : 'Range',
}));
// AMD is a strategy the trader wrote down and has no trades with yet.
const known = knownNames(readRows(trades), ['Wyckoff', 'Order Block', 'AMD']);
const plan = (question, previous = null) => planQuestion(question, { now: NOW, known, previous });

/** A plan in one line: 'rank strategy best'. Only what is not empty is written. */
const read = (question, previous) => {
  const { topic, dims, metric, order, period, before, filters, only, limit, latest, why, terms, missing } = plan(question, previous);
  return [
    topic, ...dims, metric && `(${metric})`, order, only && `only ${only.join('/')}`,
    ...filters.map(({ dimension, keys }) => `${dimension}=${keys.join('/')}`), ...terms.map(({ said }) => `"${said}"`),
    period.from && `[${period.name}${before ? ` < ${before.name}` : ''}]`, limit, latest && 'latest', why && 'why', missing.length && `no ${missing}`,
  ].filter(Boolean).join(' ');
};
const reads = (rows) => it.each(rows)('"%s"', (question, expected) => expect(read(question)).toBe(expected));

describe('the three questions of the request', () => {
  reads([
    ['איפה אני מפסיד הכי הרבה', 'lose worst'],
    ['איזו אסטרטגיה הכי טובה שלי', 'rank strategy best'],
    ['מה השתנה החודש', 'change [החודש < חודש שעבר]'],
  ]);
});

describe('what goes well and what does not', () => {
  reads([
    ['איפה אני הכי מפסיד', 'lose worst'],
    ['מה הכי דופק אותי', 'lose worst'],
    ['על מה אני שורף כסף', 'lose worst'],
    ['מה כדאי לי לשפר', 'lose worst'],
    ['תן לי 3 דברים לשפר', 'lose worst 3'],
    ['מה אתה ממליץ לי לעשות', 'lose worst'],
    ['למה אני מפסיד?', 'lose worst why'],
    ['למה אני מפסיד בזהב', 'lose worst asset=XAUUSD why'],
    ['למה הפסדתי החודש', 'lose worst [החודש] why'],
    ['מה עובד לי', 'win best'],
    ['מה עובד לי בלונדון', 'win best session=London'],
    ['מה החוזקות והחולשות שלי', 'both both'],
    ['איפה אני מרוויח ואיפה אני מפסיד', 'both both'],
    ['מתי אני מפסיד', 'when worst'],
    ['מתי הכי כדאי לי לסחור', 'when best'],
    ['מתי אני סוחר הכי הרבה', 'when most'],
  ]);
});

describe('one group against another', () => {
  reads([
    ['מה האסטרטגיה הכי גרועה שלי?', 'rank strategy worst'],
    ['באיזה סשן אני הכי חזק?', 'rank session best'],
    ['באילו שעות אני סוחר הכי טוב?', 'rank hour best'],
    ['באיזה יום אני מפסיד הכי הרבה?', 'rank weekday worst'],
    ['באיזה זוג הכי הרבה הפסדים', 'rank asset worst'],
    ['באיזה נכס כדאי לי להפסיק לסחור?', 'rank asset worst'],
    ['על איזה נכס אני סוחר הכי הרבה', 'rank asset most'],
    ['איזה טריגר הכי עובד', 'rank setup best'],
    ['איזה טיימפריים הכי טוב לי', 'rank timeframe best'],
    ['באיזה מצב שוק אני הכי טוב', 'rank marketRegime best'],
    ['מה הטעות הכי יקרה שלי?', 'rank mistake worst'],
    ['מה 3 הטעויות שחוזרות אצלי?', 'rank mistake most 3'],
    ['האם הרגש משפיע עליי', 'rank emotion'],
    ['האם אני עומד בתוכנית המסחר שלי?', 'rank plan'],
    ['איזה נכס הכי טוב לי בלונדון', 'rank asset best session=London'],
    ['באיזה נכס ובאיזה סשן אני הכי חזק', 'rank session asset best'],
    ['מה הנכס הכי חלש שלי החודש ולמה', 'rank asset worst [החודש] why'],
    ['באיזה נכס אני משלם הכי הרבה עמלות?', 'rank asset (fees) most'],
    ['לאיזו אסטרטגיה יש אחוז הצלחה הכי גבוה', 'rank strategy (winRate) best'],
    ['כמה הרווחתי בכל אסטרטגיה', 'rank strategy (net) best'],
    ['איזה חודש היה הכי טוב', 'rank month best'],
    ['מה היה היום הכי גרוע שלי', 'rank date worst'],
    ['what is my best strategy', 'rank strategy best'],
  ]);
});

describe('two names in one question', () => {
  reads([
    ['לונג או שורט, מה עובד לי יותר טוב?', 'rank direction best only לונג/שורט'],
    ['השוואה בין לונדון לניו יורק', 'rank session only London/New York'],
    ['BTC או ETH?', 'rank asset only BTCUSDT/ETHUSDT'],
    ['האם wyckoff יותר טוב מ order block', 'rank strategy best only Wyckoff/Order Block'],
    ['איך אני בטרנד לעומת דשדוש?', 'rank marketRegime only Trending/Range'],
    // Nasdaq is two of the assets in this journal.
    ['מה עדיף לי, זהב או נאסדק', 'rank asset best only XAUUSD/MNQ/NAS100'],
  ]);
});

describe('a single number', () => {
  reads([
    ['כמה הרווחתי החודש?', 'metric (net) best [החודש]'],
    ['כמה הפסדתי השבוע?', 'metric (net) worst [השבוע]'],
    ['כמה עסקאות עשיתי ב-BTC החודש', 'metric (count) asset=BTCUSDT [החודש]'],
    ['מה אחוז ההצלחה שלי?', 'metric (winRate)'],
    ['כמה אחוזי הצלחה יש לי בשורט', 'metric (winRate) direction=שורט'],
    ['מה ה-profit factor שלי', 'metric (profitFactor)'],
    ['מה התוחלת שלי', 'metric (expectancy)'],
    ['מה ה-R הממוצע שלי?', 'metric (avgR)'],
    ['כמה R עשיתי החודש', 'metric (totalR) [החודש]'],
    ['מה הדראודאון שלי', 'metric (drawdown)'],
    ['מה הרצף הפסדים הכי ארוך שלי?', 'metric (lossStreak) worst'],
    ['מה הרצף הנוכחי שלי', 'metric (streak)'],
    ['כמה עמלות שילמתי?', 'metric (fees)'],
    ['כמה סוואפ שילמתי החודש', 'metric (fees) [החודש]'],
    ['כמה זמן אני מחזיק עסקה בממוצע?', 'metric (hours)'],
    ['מה הסיכון הממוצע שלי לעסקה', 'metric (risk)'],
    ['מה הרווח הממוצע לעסקה', 'metric (avg) best'],
    ['מה הרווח הממוצע בעסקה מנצחת', 'metric (avgWin) best'],
    ['מה הגודל הממוצע של הפסד', 'metric (avgLoss) worst'],
    ['כמה ימי מסחר היו לי החודש', 'metric (days) [החודש]'],
    ['כמה פעמים הזזתי סטופ', 'metric (count) mistake=הזזת סטופ לוס'],
    ['כמה עולה לי פומו', 'metric (net) worst mistake=כניסה מפומו'],
  ]);
});

describe('the whole picture, or one part of it', () => {
  reads([
    ['איך אני סוחר?', 'overview'],
    ['תסכם לי את החודש', 'overview [החודש]'],
    ['איך הלך לי אתמול', 'overview [אתמול]'],
    ['איך אני בזהב?', 'overview asset=XAUUSD'],
    ['BTC', 'overview asset=BTCUSDT'],
    ['לונג בזהב', 'overview direction=לונג asset=XAUUSD'],
    ['איך אני עם AMD?', 'overview strategy=AMD'],
    ['איך אני ביום שני?', 'overview weekday=יום שני'],
    ['איך אני כשאני לחוץ', 'overview emotion=חרד'],
    ['איך אני בעסקאות מתוכננות', 'overview tag=מתוכננת'],
    ['how am i doing', 'overview'],
    // Nothing in this journal is called that, and the answer says so.
    ['איך אני ב-DOGE?', 'overview no DOGE'],
  ]);
});

describe('changes, habits, single trades and notes', () => {
  reads([
    ['איך אני ביחס לחודש שעבר?', 'change [החודש < חודש שעבר]'],
    ['האם השתפרתי?', 'change [30 הימים האחרונים < 30 הימים שלפני כן]'],
    ['נובמבר לעומת אוקטובר', 'change [חודש שעבר < אוקטובר 2026]'],
    ['מה השתנה ב-30 הימים האחרונים', 'change [30 הימים האחרונים < 30 הימים שלפני כן]'],
    ['מה קורה לי אחרי הפסד?', 'afterLoss worst'],
    ['האם אני עושה overtrading?', 'frequency'],
    ['כמה עסקאות ביום אני עושה?', 'frequency (count)'],
    ['מה העסקה הכי טובה שלי?', 'trades best 1'],
    ['מה 5 העסקאות האחרונות שלי?', 'trades 5 latest'],
    ['תראה לי את ההפסדים הגדולים שלי', 'trades worst'],
    ['איזה עסקאות הפסדתי השבוע', 'trades worst [השבוע]'],
    ['נתח לי את העסקה האחרונה', 'trades 1 latest'],
    ['כמה עסקאות פתוחות יש לי', 'open (count)'],
    ['מה כתבתי על FOMO?', 'notes "FOMO"'],
    ['מה כתבתי על סבלנות', 'notes "סבלנות"'],
    ['מה כתבתי בהערות על BTC?', 'notes asset=BTCUSDT'],
    ['מה כתבתי בעסקאות המפסידות', 'notes worst'],
  ]);
});

describe('what is not a question about the trades', () => {
  reads([
    ['היי', 'help'], ['תודה!', 'thanks'], ['מה אתה יודע לעשות?', 'help'], ['', 'help'],
    ['מה מחיר הביטקוין', 'market'], ['האם לקנות עכשיו BTC', 'market'], ['האם ביטקוין יעלה', 'market'],
    ['מה הבקטסט שלי מראה', 'backtest'],
  ]);

  // It gets the general picture, and the answer says that the question was not clear.
  it.each(['בננה', 'מה דעתך עליי', 'מה הסגנון שלי', 'מה המינוף הממוצע שלי', 'האם אני עקבי'])('is not sure about "%s"', (question) => {
    expect(plan(question)).toMatchObject({ topic: 'overview', clear: false });
  });

  it('is sure about everything else', () => {
    for (const question of ['איפה אני מפסיד הכי הרבה', 'איך אני סוחר?', 'BTC', 'החודש', 'איך אני ב-DOGE?']) expect(plan(question).clear).toBe(true);
  });
});

describe('a question that goes on from the last one', () => {
  const after = (first, ...questions) => {
    let last = plan(first);
    return questions.map((question) => {
      const line = read(question, last);
      last = plan(question, last);
      return line;
    });
  };

  it('keeps what it does not say', () => {
    expect(after('איך אני בזהב?', 'ובחודש שעבר?', 'ובשורט?', 'ולפי סשן?')).toEqual([
      'overview asset=XAUUSD [חודש שעבר]',
      'overview direction=שורט [חודש שעבר]',
      'rank session direction=שורט [חודש שעבר]',
    ]);
    expect(after('מה החוזקות והחולשות שלי', 'ומה עם ETH?')).toEqual(['both both asset=ETHUSDT']);
    expect(after('למה הפסדתי החודש', 'ומה עם נובמבר?')).toEqual(['lose worst [חודש שעבר]']);
  });

  it('asks why about the group the last answer was about', () => {
    const focus = { dimension: 'strategy', keys: ['Order Block'] };
    expect(read('ולמה?', { ...plan('איזו אסטרטגיה הכי טובה שלי'), focus })).toBe('win best strategy=Order Block why');
    expect(read('ולמה?', { ...plan('איזו אסטרטגיה הכי גרועה שלי'), focus })).toBe('lose worst strategy=Order Block why');
    // Not about a profit or a loss, so the result decides which of them to explain.
    expect(read('למה?', { ...plan('איך אני בזהב?'), focus: null })).toBe('why asset=XAUUSD why');
    expect(read('ולמה אני מפסיד?', { ...plan('איך אני בזהב?'), focus: null })).toBe('lose worst asset=XAUUSD why');
  });

  it('starts over with a full question', () => {
    const last = plan('איך אני בזהב החודש?');
    expect(read('איזו אסטרטגיה הכי טובה שלי', last)).toBe('rank strategy best');
    expect(read('היי', last)).toBe('help');
    expect(plan('איזו אסטרטגיה הכי טובה שלי', last).goesOn).toBe(false);
    expect(plan('ומה עם ETH?', last).goesOn).toBe(true);
  });

  it('does not take a question that is not clear for more of the same', () => {
    expect(plan('בננה', plan('איך אני בזהב?'))).toMatchObject({ topic: 'overview', filters: [], clear: false });
  });
});
