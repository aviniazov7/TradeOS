import { describe, expect, it } from 'vitest';
import { NOW, sampleTrades } from './dataChatFixtures';
import { answerFromData } from './facts';
import { knownNames } from './names';
import { planQuestion } from './question';
import { readRows } from './rows';

const SAMPLE = sampleTrades();
/** The answer to a question, and to the ones that go on from it. */
function ask(trades, ...questions) {
  const known = knownNames(readRows(trades), ['Order Block', 'AMD']);
  let previous = null;
  let pack = null;
  for (const question of questions) {
    const plan = planQuestion(question, { now: NOW, known, previous });
    pack = answerFromData(trades, plan, { now: NOW, journalName: 'ראשי' });
    previous = { ...plan, focus: pack.focus };
  }
  return pack;
}
const trade = (day, netPnl, extra = {}) => ({
  status: 'closed', pair: 'BTCUSDT', direction: 'long', result: netPnl > 0 ? 'win' : 'loss', netPnl,
  entryDate: new Date(2026, 11, day, 10, 5), exitDate: new Date(2026, 11, day, 12), ...extra,
});
const many = (count, day, netPnl, extra) => Array.from({ length: count }, () => trade(day, netPnl, extra));
const cells = ({ table }) => table.rows.map((row) => row.map(({ text }) => text));

describe('the questions of the request', () => {
  it('says where the money is lost', () => {
    const { answer, basis, focus, ai } = ask(SAMPLE, 'איפה אני מפסיד הכי הרבה');
    expect(answer).toBe('ההפסד הגדול ביותר שלך הוא בנכס XAUUSD: נטו -$860.65 ב-27 עסקאות, בממוצע -$31.88 לעסקה, אחוז הצלחה 25.9%.'
      + ' אחריו באסטרטגיה Wyckoff (-$711.26 ב-26 עסקאות) ובשורט (-$470.76 ב-38 עסקאות).');
    expect(basis).toEqual(['96 עסקאות סגורות', '24/09/2026 - 23/12/2026', 'יומן ראשי']);
    expect(focus).toEqual({ dimension: 'asset', keys: ['XAUUSD'] });
    expect(ai).toBe(true);
  });

  it('says which strategy is the best, with all of them in the table', () => {
    const pack = ask(SAMPLE, 'איזו אסטרטגיה הכי טובה שלי');
    expect(pack.answer).toBe('התוצאה הטובה ביותר שלך היא באסטרטגיה Order Block: נטו +$369.21 ב-39 עסקאות, בממוצע +$9.47 לעסקה, אחוז הצלחה 46.2%.');
    expect(pack.table.head).toEqual(['אסטרטגיה', 'עסקאות', 'נטו', 'ממוצע לעסקה', 'אחוז הצלחה', 'מקדם רווח']);
    expect(cells(pack)).toEqual([
      ['Order Block', '39', '+$369.21', '+$9.47', '46.2%', '1.29'],
      ['פריצה', '18', '-$50.70', '-$2.82', '38.9%', '0.92'],
      ['Wyckoff', '26', '-$711.26', '-$27.36', '26.9%', '0.47'],
    ]);
    expect(pack.table.rows[0][2].tone).toBe('profit');
    expect(pack.table.rows[2][2].tone).toBe('loss');
    // 13 trades have no strategy, and the answer does not make one up.
    expect(pack.caveats).toEqual(['ב-13 עסקאות השדה "אסטרטגיה" ריק, ולכן הן לא נכללות בטבלה']);
  });

  it('says what changed this month', () => {
    const { answer, basis, caveats, table } = ask(SAMPLE, 'מה השתנה החודש');
    expect(answer).toBe('החודש: נטו +$365.34 ב-24 עסקאות, בממוצע +$15.22 לעסקה, אחוז הצלחה 50.0%.'
      + ' בחודש שעבר: נטו -$383.54 ב-33 עסקאות, בממוצע -$11.62 לעסקה, אחוז הצלחה 36.4%.'
      + ' השתפרת: הממוצע לעסקה, אחוז ההצלחה ומקדם הרווח עלו. השינוי הגדול ביותר הוא בשורט: נטו +$382.17 לעומת -$557.15.');
    expect(basis).toEqual(['24 עסקאות סגורות', '01/12/2026 - 24/12/2026', 'לעומת 33 עסקאות סגורות, 01/11/2026 - 30/11/2026', 'יומן ראשי']);
    expect(caveats).toEqual(['החודש עוד לא הסתיים, וההשוואה היא לתקופה מלאה']);
    expect(table.head).toEqual(['מדד', 'החודש', 'חודש שעבר', 'שינוי']);
    expect(table.rows.find(([label]) => label.text === 'אחוז הצלחה').map(({ text }) => text)).toEqual(['אחוז הצלחה', '50.0%', '36.4%', '+13.6%']);
  });
});

describe('the first column of a table', () => {
  const names = ({ table }) => table.rows.map(([{ text, note }]) => `${text}${note ? ` (${note})` : ''}`);

  it('says what each row is when they are not all of one kind', () => {
    expect(names(ask(SAMPLE, 'איפה אני מפסיד הכי הרבה'))).toEqual(['XAUUSD (נכס)', 'Wyckoff (אסטרטגיה)', 'שורט (כיוון)', 'יום שבת (יום בשבוע)']);
  });

  it('does not repeat what its title already says', () => {
    expect(names(ask(SAMPLE, 'איזו אסטרטגיה הכי טובה שלי'))).toEqual(['Order Block', 'פריצה', 'Wyckoff']);
  });

  it('marks a small sample too', () => {
    const trades = [...many(12, 3, -20, { strategy: 'AMD' }), ...many(4, 4, -30, { strategy: 'Order Block' })];
    expect(names(ask(trades, 'איזו אסטרטגיה הכי טובה שלי'))).toEqual(['AMD', 'Order Block (מדגם קטן)']);
  });
});

describe('only what was asked', () => {
  it('keeps to the group and the period of the question', () => {
    const { answer, basis } = ask(SAMPLE, 'מה אחוז ההצלחה שלי ב-BTC?');
    expect(answer).toContain('בנכס BTCUSDT הוא 55.3%: 21 מנצחות ו-17 מפסידות.');
    expect(basis[0]).toBe('38 עסקאות סגורות');
    expect(basis).toContain('נכס: BTCUSDT');
    expect(ask(SAMPLE, 'כמה הרווחתי החודש?').basis.slice(0, 2)).toEqual(['24 עסקאות סגורות', '01/12/2026 - 24/12/2026']);
  });

  it('goes on from the last question', () => {
    expect(ask(SAMPLE, 'איך אני בזהב?', 'ובחודש שעבר?').basis).toEqual(expect.arrayContaining(['01/11/2026 - 30/11/2026', 'נכס: XAUUSD']));
  });

  // "And why?" after the best strategy is about where its profit comes from.
  it('explains a profit when the last answer was about a profit', () => {
    const best = ask(SAMPLE, 'איזו אסטרטגיה הכי טובה שלי', 'ולמה?');
    expect(best.topic).toBe('win');
    expect(best.answer).toMatch(/^באסטרטגיה Order Block, הרווח הגדול ביותר שלך הוא בנכס BTCUSDT/);
    expect(best.answer).not.toContain('הטעות היקרה');
    expect(ask(SAMPLE, 'איזו אסטרטגיה הכי גרועה שלי', 'ולמה?').answer).toMatch(/^באסטרטגיה Wyckoff, ההפסד הגדול ביותר שלך הוא בנכס XAUUSD/);
    expect(ask(SAMPLE, 'איך אני בזהב?', 'למה?').topic).toBe('lose');
    expect(ask(SAMPLE, 'איך אני בביטקוין?', 'למה?').topic).toBe('win');
  });

  it('answers "why" from the numbers and the notes, and gives no reason of its own', () => {
    const { answer, excerpts } = ask(SAMPLE, 'למה אני מפסיד בזהב?');
    expect(answer).toContain('במספרים כאלה אתה צריך אחוז הצלחה של 48.2% כדי להיות מאוזן, ואחוז ההצלחה שלך הוא 25.9%.');
    expect(answer).toContain('הטעות היקרה ביותר שסימנת היא "כניסה מפומו": נטו -$358.94 ב-5 עסקאות (מדגם קטן).');
    expect(excerpts.length).toBeGreaterThan(0);
    for (const line of excerpts) expect(line).toMatch(/^- \d{2}\/\d{2}\/2026 XAUUSD (?:לונג|שורט) \(-\$[\d.]+\): ./);
  });

  it('finds the notes with a word, and shows them as they were written', () => {
    const pack = ask(SAMPLE, 'מה כתבתי על FOMO?');
    expect(pack.answer).toMatch(/^"FOMO" מופיע בהערות של 11 עסקאות: נטו -\$176\.56, בממוצע -\$16\.05 לעסקה/);
    expect(pack.excerpts).toHaveLength(11);
    expect(pack.table.rows[0][3].text).toBe('נכנסתי מפומו אחרי תנועה חזקה');
  });

  it('lists single trades from the newest', () => {
    const pack = ask(SAMPLE, 'מה 5 העסקאות האחרונות שלי?');
    expect(pack.answer).toBe('5 העסקאות האחרונות שלך: נטו +$289.30 ביחד, 4 מנצחות ומפסידה אחת.');
    expect(cells(pack)).toHaveLength(5);
    expect(cells(pack)[0].slice(0, 3)).toEqual(['23/12/2026', 'SOLUSDT', 'שורט']);
  });

  it('says that a question was not clear', () => {
    expect(ask(SAMPLE, 'בננה').answer).toMatch(/^לא היה ברור מהשאלה מה לבדוק, ולכן זו התמונה הכללית\. אתה בהפסד/);
  });
});

describe('not enough data', () => {
  const few = sampleTrades(14);

  it('concludes nothing from fewer than 10 trades', () => {
    expect(ask(few, 'איזו אסטרטגיה הכי טובה שלי').answer).toBe('אין עדיין אסטרטגיה עם 10 עסקאות ומעלה, ולכן מוקדם להסיק.'
      + ' האסטרטגיה הנפוצה ביותר היא Wyckoff: 8 עסקאות, נטו -$205.39, בממוצע -$25.67 לעסקה (מדגם קטן).');
    expect(ask(few, 'איפה אני מפסיד הכי הרבה').answer).toMatch(/^כדי להשוות צריך לפחות 10 עסקאות בכל קבוצה/);
    expect(ask(few, 'כמה הרווחתי ב-Order Block').caveats).toContain('מדגם קטן: פחות מ-10 עסקאות, ולכן אין להסיק מזה');
  });

  it('starts to conclude at 10', () => {
    const trades = (count) => [...many(count, 3, 20, { strategy: 'AMD' }), ...many(10, 4, -20, { strategy: 'Order Block' })];
    expect(ask(trades(10), 'איזו אסטרטגיה הכי טובה שלי').answer).toMatch(/^התוצאה הטובה ביותר שלך היא באסטרטגיה AMD/);
    expect(ask(trades(9), 'איזו אסטרטגיה הכי טובה שלי').answer).not.toContain('הטובה ביותר שלך היא באסטרטגיה AMD');
  });

  it.each([
    [[], 'איפה אני מפסיד הכי הרבה', 'אין עדיין עסקאות סגורות ביומן הזה, ולכן אין נתונים לענות מהם.'],
    [[trade(3, 10, { status: 'open' })], 'מה השתנה החודש', 'אין עדיין עסקאות סגורות ביומן הזה, ולכן אין נתונים לענות מהם.'],
    [SAMPLE, 'איך אני ב-DOGE?', 'אין ביומן הזה עסקאות סגורות ב-DOGE, ולכן אין נתונים לענות מהם.'],
    [SAMPLE, 'איך אני עם AMD?', 'אין עסקאות סגורות באסטרטגיה AMD.'],
    [SAMPLE, 'כמה הרווחתי בינואר', 'אין עסקאות סגורות בינואר 2026. העסקה האחרונה שנסגרה היא מ-23/12/2026.'],
  ])('says so, and asks no AI about it (%#)', (trades, question, expected) => {
    const pack = ask(trades, question);
    expect(pack.answer).toContain(expected);
    expect(pack).toMatchObject({ ai: false, table: null, facts: [] });
  });

  it('does not compare with an empty month', () => {
    const { answer, caveats } = ask(few, 'מה השתנה החודש');
    expect(answer).toMatch(/בחודש שעבר לא נסגרו עסקאות\. לכן אין עם מה להשוות\.$/);
    expect(caveats).toEqual([]);
  });

  it('does not call a small month a change', () => {
    const { answer, caveats } = ask([...many(12, 3, 20), ...many(4, -20, -30)], 'מה השתנה החודש');
    expect(answer).not.toContain('השתפרת');
    expect(caveats[0]).toBe('באחת התקופות יש פחות מ-10 עסקאות, ולכן אין להסיק מההשוואה');
  });
});

describe('special cases', () => {
  it('has one strategy only', () => {
    expect(ask(many(12, 3, -20, { strategy: 'AMD' }), 'איזו אסטרטגיה הכי טובה שלי').answer)
      .toBe('האסטרטגיה היחידה היא AMD: נטו -$240.00 ב-12 עסקאות, בממוצע -$20.00 לעסקה, אחוז הצלחה 0.0%.');
  });

  it('names every group of a tie', () => {
    const trades = [...many(3, 3, -20, { mistakes: ['fomo_entry'] }), ...many(3, 4, -20, { mistakes: ['moved_sl'] })];
    expect(ask(trades, 'מה הטעות הנפוצה שלי').answer).toContain('כניסה מפומו והזזת סטופ לוס: 3 עסקאות כל אחת.');
  });

  it('says what commission and swap came to, on either side', () => {
    const charged = many(12, 3, 40, { fees: 3, commission: 1, swap: 2 });
    expect(ask(charged, 'כמה עמלות שילמתי?').answer).toBe('שילמת $36.00 על עמלות וסוואפ ב-12 עסקאות, בממוצע $3.00 לעסקה.');
    const paid = many(12, 3, 40, { fees: 0, commission: 1, swap: -2 });
    expect(ask(paid, 'כמה סוואפ שילמתי?').answer).toBe('קיבלת $12.00 מסוואפ, אחרי העמלות, ב-12 עסקאות, בממוצע $1.00 לעסקה.');
  });

  it('says when an amount is in another currency', () => {
    const { answer, caveats } = ask([...many(10, 3, 20), ...many(2, 4, 9000, { contract: { currency: 'JPY' } })], 'כמה הרווחתי החודש?');
    expect(answer).toContain('נטו +$200.00');
    expect(caveats).toContain('ב-2 עסקאות הסכום במטבע אחר, ולכן הן נספרות בלי הסכום');
  });

  it('reads the market fields only where they were filled', () => {
    const trades = [...many(10, 3, 20, { marketRegime: 'Trending' }), ...many(10, 4, -20, { marketRegime: 'Range' }), ...many(5, 5, 20)];
    const pack = ask(trades, 'באיזה מצב שוק אני הכי טוב');
    expect(pack.answer).toMatch(/במצב השוק Trending: נטו \+\$200\.00 ב-10 עסקאות/);
    expect(pack.caveats).toContain('ב-5 עסקאות השדה "מצב שוק" ריק, ולכן הן לא נכללות בטבלה');
    // Nobody filled the field, so there is nothing to explain and nothing to guess.
    expect(ask(SAMPLE, 'באיזה מצב שוק אני הכי טוב')).toMatchObject({
      answer: 'השדה "מצב שוק" ריק בכל העסקאות, ולכן אי אפשר לענות על זה מהנתונים.', ai: false, table: null,
    });
  });

  it('does not work out a number that needs what is missing', () => {
    expect(ask(many(12, 3, 20), 'מה ה-R הממוצע שלי')).toMatchObject({ answer: 'אין עסקאות עם סטופ לוס, ולכן אי אפשר לחשב R.', ai: false });
    expect(ask(many(12, 3, 20), 'מה מקדם הרווח שלי')).toMatchObject({ answer: 'אין עסקאות מפסידות, ולכן אי אפשר לחשב מקדם רווח.', ai: false });
  });

  it('counts open trades apart', () => {
    const pack = ask(SAMPLE, 'כמה עסקאות פתוחות יש לי');
    expect(pack.answer).toMatch(/^יש לך עסקה פתוחה אחת: ETHUSDT לונג\./);
    expect(pack.ai).toBe(false);
  });

  it.each(['היי', 'מה מחיר הביטקוין', 'האם לקנות עכשיו BTC', 'מה הבקטסט שלי מראה'])('has no numbers and no AI for "%s"', (question) => {
    const pack = ask(SAMPLE, question);
    expect(pack.answer).not.toMatch(/\d/);
    expect(pack).toMatchObject({ ai: false, basis: [], facts: [] });
  });
});

describe('the trades that are passed in, and nothing else', () => {
  it('changes no trade', () => {
    const trades = sampleTrades();
    const before = JSON.stringify(trades);
    for (const question of ['איפה אני מפסיד הכי הרבה', 'מה השתנה החודש', 'מה כתבתי על FOMO?', 'מה 5 העסקאות האחרונות שלי?', 'בננה']) ask(trades, question);
    expect(JSON.stringify(trades)).toBe(before);
  });

  it('writes every number of the answer in the facts too', () => {
    for (const question of ['איפה אני מפסיד הכי הרבה', 'איזו אסטרטגיה הכי טובה שלי', 'מה השתנה החודש', 'למה אני מפסיד בזהב?', 'כמה עמלות שילמתי?']) {
      const { answer, facts } = ask(SAMPLE, question);
      const text = facts.join('\n');
      for (const [, number] of answer.matchAll(/(?:^|\s|\(|ב-|מ-)([+-]?\$?\d[\d,.]*\d(?:%|R)?)/g)) expect(text).toContain(number);
    }
  });
});
