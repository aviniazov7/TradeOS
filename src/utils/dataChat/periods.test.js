import { describe, expect, it } from 'vitest';
import { comparedNames, findPeriods, isRunning, nextPeriod, periodDates, previousPeriod, whenText } from './periods';

const NOW = new Date(2026, 11, 24, 14, 0); // a Thursday
/** 'החודש [01/12/2026 - 24/12/2026]' for every date the question names. */
const read = (text) => findPeriods(text, NOW).periods.map((period) => [period.name, periodDates(period, NOW)].filter(Boolean).join(' | ')).join(' ; ');

describe('dates in a question', () => {
  it.each([
    ['מה עשיתי היום', 'היום | 24/12/2026'],
    ['מה היה אתמול', 'אתמול | 23/12/2026'],
    ['מה היה שלשום', '22/12/2026 | 22/12/2026'],
    ['כמה הרווחתי השבוע', 'השבוע | 20/12/2026 - 24/12/2026'],
    ['בשבוע הזה', 'השבוע | 20/12/2026 - 24/12/2026'],
    ['השבוע שעבר', 'שבוע שעבר | 13/12/2026 - 19/12/2026'],
    ['מה השתנה החודש', 'החודש | 01/12/2026 - 24/12/2026'],
    ['מתחילת החודש', 'החודש | 01/12/2026 - 24/12/2026'],
    ['בחודש הקודם', 'חודש שעבר | 01/11/2026 - 30/11/2026'],
    ['הרבעון', 'הרבעון | 01/10/2026 - 24/12/2026'],
    ['רבעון שלישי', 'רבעון שעבר | 01/07/2026 - 30/09/2026'],
    ['ב-q3', 'רבעון שעבר | 01/07/2026 - 30/09/2026'],
    ['רבעון 2 של 2025', 'רבעון 2 של 2025 | 01/04/2025 - 30/06/2025'],
    ['מתחילת השנה', 'השנה | 01/01/2026 - 24/12/2026'],
    ['בשנה שעברה', 'שנה שעברה | 01/01/2025 - 31/12/2025'],
    ['שנת 2024', 'שנת 2024 | 01/01/2024 - 31/12/2024'],
  ])('reads "%s"', (text, expected) => expect(read(text)).toBe(expected));

  it.each([
    ['בנובמבר 2025', 'נובמבר 2025 | 01/11/2025 - 30/11/2025'],
    ["באפריל '25", 'אפריל 2025 | 01/04/2025 - 30/04/2025'],
    ['בינואר', 'ינואר 2026 | 01/01/2026 - 31/01/2026'],
    ['בדצמבר', 'החודש | 01/12/2026 - 24/12/2026'],
    ['ב-11/2026', 'חודש שעבר | 01/11/2026 - 30/11/2026'],
    ['מאז נובמבר', '01/11/2026 - 24/12/2026 | 01/11/2026 - 24/12/2026'],
  ])('reads the name of a month in "%s"', (text, expected) => expect(read(text)).toBe(expected));

  it.each([
    ['ב-30 הימים האחרונים', '30 הימים האחרונים | 25/11/2026 - 24/12/2026'],
    ['7 ימים אחרונים', '7 הימים האחרונים | 18/12/2026 - 24/12/2026'],
    ['לאחרונה', '30 הימים האחרונים | 25/11/2026 - 24/12/2026'],
    ['בשבועיים האחרונים', 'השבועיים האחרונים | 11/12/2026 - 24/12/2026'],
    ['בשלושת החודשים האחרונים', '3 החודשים האחרונים | 25/09/2026 - 24/12/2026'],
    ['בחצי שנה האחרונה', '6 החודשים האחרונים | 25/06/2026 - 24/12/2026'],
  ])('counts back from today in "%s"', (text, expected) => expect(read(text)).toBe(expected));

  it.each([
    ['ב-15/12', '15/12/2026 | 15/12/2026'],
    ['15/12/25', '15/12/2025 | 15/12/2025'],
    ['2026-12-15', '15/12/2026 | 15/12/2026'],
    ['בין 1/12 ל-15/12', '01/12/2026 - 15/12/2026 | 01/12/2026 - 15/12/2026'],
    ['1.12-15.12', '01/12/2026 - 15/12/2026 | 01/12/2026 - 15/12/2026'],
    // It ends after today, so what was checked ends today.
    ['מ-20/12 עד 10/1', '20/12/2026 - 10/01/2027 | 20/12/2026 - 24/12/2026'],
  ])('reads the dates in "%s"', (text, expected) => expect(read(text)).toBe(expected));

  it('reads two periods in one question', () => {
    expect(read('נובמבר לעומת אוקטובר')).toBe('חודש שעבר | 01/11/2026 - 30/11/2026 ; אוקטובר 2026 | 01/10/2026 - 31/10/2026');
  });

  // "My best month" asks which month, and "this month" is not in it.
  it.each([
    'החודש הכי טוב שלי', 'היום הכי טוב שלי', 'באיזה יום', 'ביום שני', 'כמה עסקאות ביום', 'כל הזמן אני מפסיד',
    '5 העסקאות האחרונות', 'עד היום', 'בשעה 10', '31/2', '32/13',
  ])('finds no dates in "%s"', (text) => expect(read(text)).toBe(''));

  it('leaves the rest of the question without the dates', () => {
    expect(findPeriods('איפה הפסדתי החודש הכי הרבה', NOW).rest.replace(/\s+/g, ' ')).toBe('איפה הפסדתי הכי הרבה');
  });
});

describe('the period before', () => {
  const before = (text) => {
    const period = previousPeriod(findPeriods(text, NOW).periods[0], NOW);
    return `${period.name} | ${periodDates(period, NOW)}`;
  };

  it.each([
    ['החודש', 'חודש שעבר | 01/11/2026 - 30/11/2026'],
    ['חודש שעבר', 'אוקטובר 2026 | 01/10/2026 - 31/10/2026'],
    ['השבוע', 'שבוע שעבר | 13/12/2026 - 19/12/2026'],
    ['היום', 'אתמול | 23/12/2026'],
    ['ב-30 הימים האחרונים', '30 הימים שלפני כן | 26/10/2026 - 24/11/2026'],
    ['1/12 עד 15/12', '15 הימים שלפני כן | 16/11/2026 - 30/11/2026'],
  ])('comes right before "%s"', (text, expected) => expect(before(text)).toBe(expected));

  it('goes forward too', () => {
    const [november] = findPeriods('בנובמבר', NOW).periods;
    expect(nextPeriod(november, NOW).name).toBe('החודש');
  });
});

describe('how a period is said', () => {
  const [month] = findPeriods('החודש', NOW).periods;
  const [november] = findPeriods('בנובמבר', NOW).periods;

  it('fits into a sentence', () => {
    expect(whenText(month)).toBe('החודש');
    expect(whenText(november)).toBe('בחודש שעבר');
  });

  it('knows whether it has ended', () => {
    expect(isRunning(month, NOW)).toBe(true);
    expect(isRunning(november, NOW)).toBe(false);
  });

  it('has more than one name when two are compared', () => {
    const { now, past } = comparedNames(month, november);
    expect(now).toEqual(expect.arrayContaining(['החודש']));
    expect(past).toEqual(expect.arrayContaining(['חודש שעבר', 'נובמבר', 'חודש קודם']));
    expect(now.filter((name) => past.includes(name))).toEqual([]);
  });
});
