import { describe, expect, it } from 'vitest';
import { findNames, knownNames, namesOfGroup } from './names';
import { readRows } from './rows';
import { nameWord, normalize } from './text';

const trades = ['BTCUSDT', 'BTCUSD_PERP', 'XAUUSD', 'EURUSD', 'MNQZ6'].map((pair, i) => ({
  status: 'closed', pair, direction: 'long', result: 'win', pnl: 10, strategy: i ? 'Order Block' : 'שבירת מבנה',
  entryDate: new Date(2026, 10, 3 + i, 10, 5), exitDate: new Date(2026, 10, 3 + i, 11),
}));
const known = knownNames(readRows(trades), ['Order Block', 'AMD']);
/** 'asset:XAUUSD' for every name that is found. */
const find = (text) => findNames(normalize(text), known).found.map(({ entries }) => entries.map(({ dimension, key }) => `${dimension}:${key}`).join('+'));
const missing = (text) => findNames(normalize(text), known).missing;

describe('names in a question', () => {
  it.each([
    ['כמה הפסדתי ב-XAUUSD', ['asset:XAUUSD']],
    ['כמה הפסדתי בזהב', ['asset:XAUUSD']],
    ['ומה עם הזהב?', ['asset:XAUUSD']],
    ['איך אני ב-eur/usd', ['asset:EURUSD']],
    ['איך אני בנאסד"ק', ['asset:MNQZ6']],
    ['איך אני עם order block', ['strategy:Order Block']],
    ['ובשבירת מבנה?', ['strategy:שבירת מבנה']],
    ['איך אני עם AMD', ['strategy:AMD']],
    ['לונג בלונדון', ['direction:לונג', 'session:London']],
    ['ביום ג\'', ['weekday:יום שלישי']],
  ])('"%s"', (question, expected) => expect(find(question)).toEqual(expected));

  // What is written on the trade comes first, and the name of the market takes them all.
  it('tells a symbol from the name of its market', () => {
    expect(find('ב-BTCUSD_PERP')).toEqual(['asset:BTCUSD_PERP']);
    expect(find('בביטקוין')).toEqual(['asset:BTCUSDT+asset:BTCUSD_PERP']);
  });

  it('finds whole words only', () => {
    expect(find('ההזהבה')).toEqual([]);
    expect(find('btcusdtx')).toEqual([]);
  });

  it('says which market has no trades', () => {
    expect(missing('איך אני ב-DOGE?')).toEqual(['DOGE']);
    expect(missing('איך אני בסולנה')).toEqual(['סולנה']);
    expect(missing('כמה הרווחתי ב-PEPEUSDT')).toEqual(['PEPEUSDT']);
    expect(missing('איפה אני מפסיד הכי הרבה')).toEqual([]);
  });
});

describe('what a group is called', () => {
  it('has the names people say', () => {
    expect(namesOfGroup('asset', 'XAUUSD')).toEqual(expect.arrayContaining(['xauusd', 'xau', 'זהב', 'gold']));
    expect(namesOfGroup('session', 'New York')).toEqual(expect.arrayContaining(['new york', 'ניו יורק']));
    expect(namesOfGroup('weekday', 'יום שלישי')).toEqual(expect.arrayContaining(['יום שלישי', 'שלישי']));
  });

  it('is only its own name when there is nothing else to call it', () => {
    expect(namesOfGroup('strategy', 'שבירת מבנה')).toEqual(['שבירת מבנה']);
  });

  it('can hold any character a trader types', () => {
    const name = 'ICT (2022) [v1.0]+';
    expect(nameWord(normalize(name)).test(normalize(`איך אני עם ${name}?`))).toBe(true);
    expect(nameWord('זהב').test('ובזהב')).toBe(true);
    expect(nameWord('זהב').test('זהבה')).toBe(false);
  });
});
