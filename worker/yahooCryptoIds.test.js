import { describe, expect, it } from 'vitest';
import { YAHOO_CRYPTO_IDS, yahooCryptoTicker } from './yahooCryptoIds.js';

describe('yahooCryptoTicker', () => {
  it('uses the numbered ticker where the plain one is another coin', () => {
    expect(yahooCryptoTicker('ARB')).toBe('ARB11841-USD');
    expect(yahooCryptoTicker('JUP')).toBe('JUP29210-USD');
    expect(yahooCryptoTicker('M')).toBe('M35491-USD');
  });

  it('prices Toncoin on GRAM-USD, its live ticker since the rename', () => {
    expect(yahooCryptoTicker('TON')).toBe('GRAM-USD');
    expect(yahooCryptoTicker('GRAM')).toBe('GRAM-USD');
  });

  it('uses the numbered ticker where the plain one does not exist', () => {
    expect(yahooCryptoTicker('SUI')).toBe('SUI20947-USD');
    expect(yahooCryptoTicker('HYPE')).toBe('HYPE32196-USD');
    expect(yahooCryptoTicker('TRUMP')).toBe('TRUMP35336-USD');
  });

  it('keeps SYMBOL-USD for every other coin, in any case', () => {
    expect(yahooCryptoTicker('BTC')).toBe('BTC-USD');
    expect(yahooCryptoTicker('eth')).toBe('ETH-USD');
    expect(yahooCryptoTicker(' arb ')).toBe('ARB11841-USD');
  });

  it('maps each symbol to a numbered ticker of that same symbol, or a rename', () => {
    const RENAMED = { TON: 'GRAM' };
    for (const [sym, id] of Object.entries(YAHOO_CRYPTO_IDS)) {
      if (RENAMED[sym]) expect(id).toBe(RENAMED[sym]);
      else expect(id).toMatch(new RegExp(`^${sym}\\d+$`));
    }
    expect(Object.isFrozen(YAHOO_CRYPTO_IDS)).toBe(true);
  });
});
