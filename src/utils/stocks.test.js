import { describe, expect, it } from 'vitest';
import { stockLogoUrls, usMarketHoliday, usMarketSession } from './stocks';

describe('stockLogoUrls', () => {
  it('prefers the local official mark for ticker names', () => {
    expect(stockLogoUrls('QQQ')[0]).toBe('/logos/stocks/qqq.png');
    expect(stockLogoUrls('spy')[0]).toBe('/logos/stocks/spy-5eda66be.png');
    expect(stockLogoUrls('AAPL')[0]).toBe('/logos/stocks/aapl.svg');
    expect(stockLogoUrls('NVDA')[0]).toBe('/logos/stocks/nvda.png');
    expect(stockLogoUrls('TSLA')[0]).toBe('/logos/stocks/tsla.svg');
    expect(stockLogoUrls('MSFT')[0]).toBe('/logos/stocks/msft.svg');
    expect(stockLogoUrls('AMZN')[0]).toBe('/logos/stocks/amzn.svg');
    expect(stockLogoUrls('META')[0]).toBe('/logos/stocks/meta.svg');
  });

  it('never appends a third-party URL after a local official file', () => {
    for (const sym of ['SPY', 'QQQ', 'AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'META']) {
      const urls = stockLogoUrls(sym);
      expect(urls).toHaveLength(1);
      expect(urls[0].startsWith('/logos/stocks/')).toBe(true);
      expect(urls.join(' ')).not.toMatch(/parqet|financialmodelingprep/);
    }
    expect(stockLogoUrls('spy')).toEqual(['/logos/stocks/spy-5eda66be.png']);
    expect(stockLogoUrls('SPY.TA')).toEqual(['/logos/stocks/spy-5eda66be.png']);
    for (const sym of ['XLK', 'XLC', 'XLY', 'XLP', 'XLE', 'XLF', 'GLD', 'DIA']) {
      expect(stockLogoUrls(sym)).toEqual(['/logos/stocks/spy-5eda66be.png']);
    }
  });

  it('does not invent a local file for an unlisted ticker', () => {
    const urls = stockLogoUrls('GOOGL');
    expect(urls[0]).toContain('financialmodelingprep.com');
    expect(urls.some((u) => u.includes('parqet.com'))).toBe(true);
    expect(stockLogoUrls('')).toEqual([]);
  });
});

describe('usMarketSession', () => {
  const session = (when) => usMarketSession(new Date(`${when}Z`));

  it('follows the day in New York', () => {
    expect(['2026-12-14T08:59', '2026-12-14T12:22', '2026-12-14T14:30', '2026-12-14T20:59', '2026-12-14T21:00', '2026-12-15T01:00'].map(session))
      .toEqual(['CLOSED', 'PRE', 'REGULAR', 'REGULAR', 'POST', 'CLOSED']);
    // In summer the bell is an hour earlier here.
    expect(['2026-07-14T13:30', '2026-07-14T20:00'].map(session)).toEqual(['REGULAR', 'POST']);
    expect(session('2026-12-19T15:00')).toBe('CLOSED');
  });

  it('is closed on a holiday, and says which', () => {
    expect(['2026-12-25T12:22', '2026-12-25T15:00', '2026-11-26T15:00', '2027-01-01T15:00'].map(session)).toEqual(['CLOSED', 'CLOSED', 'CLOSED', 'CLOSED']);
    expect(usMarketHoliday(new Date('2026-12-25T12:22Z'))).toBe('כריסמס');
    expect(usMarketHoliday(new Date('2026-12-24T12:22Z'))).toBeNull();
  });

  it('closes at 13:00 on a short day', () => {
    expect(['2026-12-24T17:59', '2026-12-24T18:00', '2026-12-24T21:59', '2026-12-24T22:00'].map(session)).toEqual(['REGULAR', 'POST', 'POST', 'CLOSED']);
  });
});
