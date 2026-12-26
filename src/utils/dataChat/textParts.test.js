import { describe, expect, it } from 'vitest';
import { answerFromData } from './facts';
import { NOW, sampleTrades } from './dataChatFixtures';
import { knownNames } from './names';
import { planQuestion } from './question';
import { readRows } from './rows';
import { namesInText, textParts } from './textParts';

const runs = (text, names) => textParts(text, names).filter(({ kind }) => kind !== 'text').map((part) => part.text);

describe('textParts', () => {
  it.each([
    ['נטו -$860.65 ב-27 עסקאות', ['-$860.65']],
    ['ממוצע +$1,204.50, אחוז הצלחה 25.9%', ['+$1,204.50', '25.9%']],
    ['בסך הכל -1.25R', ['-1.25R']],
    ['בין 24/09/2026 - 23/12/2026', ['24/09/2026 - 23/12/2026']],
    ['בשעות 23:00-00:00 ההפסד גדול', ['23:00-00:00']],
    ['נכנסת ב-16:30', ['16:30']],
    ['בנכס XAUUSD ובאסטרטגיה Order Block', ['XAUUSD', 'Order Block']],
    ['נטו $120-', ['-$120']],
  ])('%s', (text, expected) => {
    expect(runs(text)).toEqual(expected);
  });

  it('keeps every word that is not a run of its own', () => {
    const text = 'ההפסד הגדול ביותר שלך הוא בנכס XAUUSD: נטו -$860.65 ב-27 עסקאות.';
    expect(textParts(text).map((part) => part.text).join('')).toBe(text);
  });

  it('keeps a name in one piece, whatever is in it', () => {
    const names = ['A+ Setup', 'EMA 200', 'פריצה 15m'];
    expect(runs('באסטרטגיה A+ Setup נטו +$20 ובאסטרטגיה EMA 200 נטו -$5', names)).toEqual(['A+ Setup', '+$20', 'EMA 200', '-$5']);
    expect(textParts('באסטרטגיה פריצה 15m', names)).toEqual([
      { text: 'באסטרטגיה ', kind: 'text' }, { text: 'פריצה 15m', kind: 'name' },
    ]);
  });

  it('reads a text with nothing to split, and no text at all', () => {
    expect(textParts('אין עדיין עסקאות סגורות')).toEqual([{ text: 'אין עדיין עסקאות סגורות', kind: 'text' }]);
    expect(textParts('')).toEqual([]);
    expect(textParts(undefined)).toEqual([]);
  });

  it('never loses a letter of an answer', () => {
    const trades = sampleTrades();
    const known = knownNames(readRows(trades), []);
    for (const question of ['איפה אני מפסיד הכי הרבה?', 'איזו אסטרטגיה הכי טובה שלי?', 'מה השתנה החודש?', 'באילו שעות אני סוחר הכי טוב?', 'מה כתבתי בהערות על זהב?']) {
      const pack = answerFromData(trades, planQuestion(question, { now: NOW, known }), { now: NOW });
      const names = namesInText(pack.answer, pack.entities);
      expect(textParts(pack.answer, names).map((part) => part.text).join('')).toBe(pack.answer);
    }
  });
});

describe('namesInText', () => {
  const entities = [{ names: ['EMA', 'ema'] }, { names: ['EMA 200', 'EMA200'] }, { names: ['פריצה'] }, { names: ['Range'] }];

  it('gives the names with an English letter that are in the text, longest first', () => {
    expect(namesInText('באסטרטגיה EMA 200 ובאסטרטגיה פריצה', entities)).toEqual(['EMA 200', 'EMA', 'ema']);
  });

  it('has no names for an answer without groups', () => {
    expect(namesInText('שאל אותי על העסקאות שלך', [])).toEqual([]);
    expect(namesInText('שאל אותי על העסקאות שלך', undefined)).toEqual([]);
  });
});
