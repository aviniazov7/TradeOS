import { describe, expect, it } from 'vitest';
import { countText, daysText, inTrades, positionsText, tradesText } from './hebrewCount';

describe('a count in Hebrew', () => {
  it('says one in words and the rest as a number', () => {
    expect(tradesText(1)).toBe('עסקה אחת');
    expect(tradesText(2)).toBe('2 עסקאות');
    expect(tradesText(0)).toBe('0 עסקאות');
    expect(tradesText(1250)).toBe('1,250 עסקאות');
    expect(tradesText(undefined)).toBe('0 עסקאות');
    expect(positionsText(1)).toBe('פוזיציה אחת');
    expect(countText(1, 'ממצא אחד', 'ממצאים')).toBe('ממצא אחד');
  });

  it('joins the letter before the count to the word, and to a number with a dash', () => {
    expect(inTrades(1)).toBe('בעסקה אחת');
    expect(inTrades(7)).toBe('ב-7 עסקאות');
  });

  it('has a word for two days', () => {
    expect([1, 2, 3].map(daysText)).toEqual(['יום אחד', 'יומיים', '3 ימים']);
  });
});
