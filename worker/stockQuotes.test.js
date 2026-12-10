import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { MAX_STOCK_SYMBOLS, parseStockSymbols, stockQuoteFromChart } from './stockQuotes';

// Synthetic Yahoo chart response: daily closes, oldest first.
function chart({ price, closes, chartPreviousClose = 1, currency = 'USD', regular } = {}) {
  return {
    chart: {
      result: [{
        meta: {
          currency,
          regularMarketPrice: price,
          chartPreviousClose,
          shortName: 'Synthetic',
          fullExchangeName: 'Test',
          currentTradingPeriod: regular ? { regular } : {},
        },
        timestamp: closes.map((_, n) => 1_700_000_000 + n * 86_400),
        indicators: { quote: [{ close: closes }] },
      }],
    },
  };
}

describe('parseStockSymbols', () => {
  it('accepts Yahoo indices and yields with a leading ^', () => {
    expect(parseStockSymbols('^GSPC,^tnx,AAPL')).toEqual(['^GSPC', '^TNX', 'AAPL']);
  });

  it('keeps futures, currency and Tel Aviv tickers', () => {
    expect(parseStockSymbols('GC=F, ILS=X ,DX-Y.NYB,TEVA.TA,TA35.TA')).toEqual(['GC=F', 'ILS=X', 'DX-Y.NYB', 'TEVA.TA', 'TA35.TA']);
  });

  it('drops malformed symbols and duplicates', () => {
    expect(parseStockSymbols('AAPL,aapl,^^X,A^B,../etc,,https://x.com,TOOLONGSYMBOL12345')).toEqual(['AAPL']);
    expect(parseStockSymbols(null)).toEqual([]);
  });

  it('caps the list', () => {
    const many = Array.from({ length: 60 }, (_, n) => `S${n}`).join(',');
    expect(parseStockSymbols(many)).toHaveLength(MAX_STOCK_SYMBOLS);
  });
});

describe('stockQuoteFromChart', () => {
  it('compares with the session before the latest bar, not the close before the range', () => {
    // Before the US open: the last bar is yesterday's session; chartPreviousClose
    // is two sessions back and would flip the sign of the move.
    const q = stockQuoteFromChart(chart({ price: 7257.08, closes: [7300, 7222.54, 7257.08], chartPreviousClose: 7297.07 }), '^GSPC');
    expect(q.prevClose).toBe(7222.54);
    expect(q.change24h).toBeCloseTo(((7257.08 - 7222.54) / 7222.54) * 100, 6);
  });

  it('uses the last real close when the newest bar has none yet', () => {
    const q = stockQuoteFromChart(chart({ price: 101, closes: [99, 100, null] }), 'X');
    expect(q.prevClose).toBe(100);
  });

  it('falls back to Yahoo meta when there are no bars', () => {
    const q = stockQuoteFromChart(chart({ price: 101, closes: [], chartPreviousClose: 100 }), 'X');
    expect(q.prevClose).toBe(100);
    expect(q.change24h).toBeCloseTo(1, 6);
  });

  it('converts agorot to shekels', () => {
    const q = stockQuoteFromChart(chart({ price: 5000, closes: [4900, 5000], currency: 'ILA' }), 'TEVA.TA');
    expect(q).toMatchObject({ price: 50, prevClose: 49, currency: 'ILS' });
  });

  it('reads the market state from the trading window', () => {
    const regular = { start: 1000, end: 2000 };
    expect(stockQuoteFromChart(chart({ price: 1, closes: [1, 1], regular }), 'X', 1500).marketState).toBe('REGULAR');
    expect(stockQuoteFromChart(chart({ price: 1, closes: [1, 1], regular }), 'X', 2500).marketState).toBe('CLOSED');
  });

  it('returns null without a price', () => {
    expect(stockQuoteFromChart(chart({ price: undefined, closes: [1] }), 'X')).toBeNull();
    expect(stockQuoteFromChart({}, 'X')).toBeNull();
  });
});

describe('GET /stk/quotes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('serves index and yield symbols with the previous-session change', async () => {
    const store = new Map();
    vi.stubGlobal('caches', {
      default: {
        async match(request) {
          const body = store.get(request.url);
          return body == null ? undefined : new Response(body);
        },
        async put(request, response) {
          store.set(request.url, await response.text());
        },
      },
    });
    const fetchMock = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('%5EGSPC')) return new Response(JSON.stringify(chart({ price: 101, closes: [90, 100, 101], chartPreviousClose: 90 })));
      if (u.includes('%5ETNX')) return new Response(JSON.stringify(chart({ price: 4.25, closes: [4.2, 4.25] })));
      throw new Error(`unexpected ${u}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await worker.fetch(new Request('https://trade-os-staging.tradeos.workers.dev/stk/quotes?symbols=%5EGSPC,%5ETNX'), {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body['^GSPC']).toMatchObject({ price: 101, prevClose: 100 });
    expect(body['^GSPC'].change24h).toBeCloseTo(1, 6);
    expect(body['^TNX']).toMatchObject({ price: 4.25, prevClose: 4.2 });
    expect(fetchMock.mock.calls.every(([u]) => String(u).includes('range=5d'))).toBe(true);
  });
});
