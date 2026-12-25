import { describe, expect, it } from 'vitest';
import { detectCoinFromText } from './technicals';

const coin = (text) => detectCoinFromText(text)?.symbol ?? null;

describe('the coin a question is about', () => {
  it('is found by its name in Hebrew and in English', () => {
    expect(coin('מה דעתך על ביטקוין?')).toBe('BTC');
    expect(coin('What about Ethereum today')).toBe('ETH');
    expect(coin('תנתח לי את sol בבקשה')).toBe('SOL');
    expect(coin('מה המצב עם בינאנס קוין')).toBe('BNB');
  });

  it('is found with the letters Hebrew puts in front of a word', () => {
    expect(coin('מה עם הביטקוין?')).toBe('BTC');
    expect(coin('כדאי להיכנס לאתריום עכשיו')).toBe('ETH');
    expect(coin('מה קורה בסולנה')).toBe('SOL');
    expect(coin('והריפל?')).toBe('XRP');
    expect(coin('מה עם הזהב')).toBe('XAU');
    expect(coin('ומהזהב אפשר להרוויח?')).toBe('XAU');
    expect(coin('ה-BTC חזק')).toBe('BTC');
    expect(coin('ה־BTC חזק')).toBe('BTC');
    expect(coin('הBTC חזק')).toBe('BTC');
  });

  it('is found as a pair', () => {
    expect(coin('ניתוח ל BTCUSDT')).toBe('BTC');
    expect(coin('SOL/USDT לונג או שורט')).toBe('SOL');
    expect(coin('מה עם XAUUSD')).toBe('XAU');
    expect(coin('(ETHUSDC)')).toBe('ETH');
  });

  it('is not seen where there is none', () => {
    for (const text of ['', null, 'איפה אני מפסיד הכי הרבה', 'לדוג אם אני נכנס בלונדון', 'מה זה usdt', 'בלי סולם ובלי ביטוח', 'המטרה שלי החודש']) {
      expect(coin(text), String(text)).toBeNull();
    }
  });
});
