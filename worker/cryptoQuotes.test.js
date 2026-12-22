import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import {
  BYBIT_SPOT_URL,
  quoteFromYahooChart,
  quotesFromBybit,
  resolveCryptoQuotes,
  yahooBatchUrl,
  yahooCryptoUrl,
} from './cryptoQuotes';

const BYBIT = {
  result: {
    list: [
      { symbol: 'BTCUSDT', lastPrice: '70000', price24hPcnt: '0.01' },
      { symbol: 'ETHUSDT', lastPrice: '2000', price24hPcnt: '-0.02' },
    ],
  },
};

const CANDLE = 15 * 60;
const NOW = 1797948900; // 2026-12-22 14:15 UTC
const DAY_AGO = NOW - 24 * 3600;

// One coin as Yahoo returns it. Candles are [start, close].
function yahooResult(price, candles, meta = {}) {
  return {
    meta: { regularMarketPrice: price, regularMarketTime: NOW, ...meta },
    timestamp: candles.map(([start]) => start),
    indicators: { quote: [{ close: candles.map(([, close]) => close) }] },
  };
}

// The usual case: a candle that ended exactly 24h before the quote.
const candlesFrom = (dayAgo, price) => [[DAY_AGO - CANDLE, dayAgo], [NOW, price]];

function yahoo(price, dayAgo) {
  return { chart: { result: [yahooResult(price, candlesFrom(dayAgo, price))] } };
}

describe('crypto quotes', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads Bybit spot rows into the ticker shape', () => {
    expect(quotesFromBybit(BYBIT, ['BTC', 'ETH'])).toEqual({
      BTC: { price: 70000, change24h: 1 },
      ETH: { price: 2000, change24h: -2 },
    });
    expect(quotesFromBybit({ result: { list: [] } }, ['BTC'])).toBeNull();
  });

  it('reads a Yahoo chart candle into the same shape', () => {
    expect(quoteFromYahooChart(yahoo(110, 100))).toEqual({ price: 110, change24h: 10 });
    expect(quoteFromYahooChart({})).toBeNull();
  });

  describe('24h change from Yahoo', () => {
    const change = (price, candles, meta) => quoteFromYahooChart({
      chart: { result: [yahooResult(price, candles, meta)] },
    }).change24h;

    // Real SHIB numbers. Yahoo rounds the previous close to 6 decimals, so the
    // app showed +4%. The candle from 24h before the quote says +0.97%.
    it('is not thrown off by the rounded previous close of a coin under a cent', () => {
      const candles = [[1797860700, 3.13e-6], [1797862500, 3.09e-6], [1797863400, 3.08e-6], [1797948900, 3.12e-6]];
      const meta = { regularMarketTime: 1797949401, chartPreviousClose: 3e-6 };
      expect(change(3.12e-6, candles, meta)).toBeCloseTo(0.97, 2);
    });

    // Just after midnight UTC the previous close is minutes old, not a day.
    it('covers 24 hours, not the time since midnight UTC', () => {
      const candles = [[DAY_AGO - CANDLE, 44000], [NOW - CANDLE, 45100], [NOW, 45100]];
      expect(change(45100, candles, { chartPreviousClose: 45095 })).toBeCloseTo(2.5, 5);
    });

    it('takes the candle that ended 24h ago, not the one that started then', () => {
      const candles = [[DAY_AGO - 2 * CANDLE, 50], [DAY_AGO - CANDLE, 100], [DAY_AGO, 200], [NOW, 110]];
      expect(change(110, candles)).toBeCloseTo(10, 5);
    });

    it('uses the nearest candle that has a price when one is missing', () => {
      const candles = [[DAY_AGO - 4 * CANDLE, 50], [DAY_AGO - CANDLE, null], [DAY_AGO, 100], [NOW, 110]];
      expect(change(110, candles)).toBeCloseTo(10, 5);
    });

    it('keeps the price and shows no change when Yahoo sends no candles', () => {
      const result = { meta: { regularMarketPrice: 110, regularMarketTime: NOW, chartPreviousClose: 100 } };
      expect(quoteFromYahooChart({ chart: { result: [result] } })).toEqual({ price: 110, change24h: 0 });
    });

    it('asks Yahoo for 15-minute candles in both the batch and the per-coin call', () => {
      for (const url of [yahooBatchUrl(['BTC-USD']), yahooCryptoUrl('BTC')]) {
        const params = new URL(url).searchParams;
        expect([params.get('interval'), params.get('range')]).toEqual(['15m', '2d']);
      }
    });
  });

  it('keeps Bybit when it answers', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(BYBIT), { status: 200 }));
    const result = await resolveCryptoQuotes(['BTC'], fetchImpl);
    expect(result.source).toBe('bybit');
    expect(result.quotes.BTC.price).toBe(70000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('falls back to Yahoo when Bybit returns 403', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url === BYBIT_SPOT_URL) return new Response('blocked', { status: 403 });
      if (url === yahooCryptoUrl('BTC')) return new Response(JSON.stringify(yahoo(74000, 73000)), { status: 200 });
      throw new Error(`unexpected ${url}`);
    });
    const result = await resolveCryptoQuotes(['BTC'], fetchImpl);
    expect(result).toMatchObject({ source: 'yahoo' });
    expect(result.quotes.BTC.price).toBe(74000);
    expect(JSON.stringify(result)).not.toContain('blocked');
  });

  it('asks Yahoo for the real coin when the plain ticker is another coin', () => {
    expect(yahooCryptoUrl('TON')).toContain('/chart/GRAM-USD?');
    expect(yahooCryptoUrl('ARB')).toContain('/chart/ARB11841-USD?');
    expect(yahooCryptoUrl('JUP')).toContain('/chart/JUP29210-USD?');
    expect(yahooCryptoUrl('BTC')).toContain('/chart/BTC-USD?');
  });

  it('keys the Yahoo fallback by the symbol asked for, never the wrong coin', async () => {
    const asked = [];
    const fetchImpl = vi.fn(async (url) => {
      if (url === BYBIT_SPOT_URL) return new Response('blocked', { status: 403 });
      asked.push(url);
      if (url.includes('/GRAM-USD?')) return new Response(JSON.stringify(yahoo(0.7, 0.7)), { status: 200 });
      if (url.includes('/ARB11841-USD?')) return new Response(JSON.stringify(yahoo(0.098, 0.1)), { status: 200 });
      if (url.includes('/TON-USD?') || url.includes('/ARB-USD?')) {
        return new Response(JSON.stringify(yahoo(0.0014, 0.0014)), { status: 200 });
      }
      throw new Error(`unexpected ${url}`);
    });
    const result = await resolveCryptoQuotes(['TON', 'ARB'], fetchImpl);
    expect(result.source).toBe('yahoo');
    expect(result.quotes).toEqual({
      TON: { price: 0.7, change24h: 0 },
      ARB: { price: 0.098, change24h: expect.closeTo(-2, 5) },
    });
    expect(asked.some((u) => u.includes('/TON-USD?') || u.includes('/ARB-USD?'))).toBe(false);
  });

  it('answers GET /cx/quotes with Yahoo and does not forward a 403', async () => {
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
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (String(url).includes('bybit.com')) return new Response('no', { status: 403 });
      if (String(url).includes('BTC-USD')) return new Response(JSON.stringify(yahoo(74100, 73000)), { status: 200 });
      throw new Error(`unexpected ${url}`);
    }));
    const res = await worker.fetch(new Request('https://trade-os-staging.tradeos.workers.dev/cx/quotes?symbols=BTC'), {});
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Quote-Source')).toBe('yahoo');
    const body = await res.json();
    expect(body.BTC.price).toBe(74100);
    expect(body.BTC.change24h).toBeCloseTo(((74100 - 73000) / 73000) * 100, 5);
  });

  it('answers GET /cx/quotes?symbols=TON with Toncoin, not TON Token', async () => {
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
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (String(url).includes('bybit.com')) return new Response('no', { status: 403 });
      if (String(url).includes('/GRAM-USD?')) return new Response(JSON.stringify(yahoo(0.7035, 0.7)), { status: 200 });
      if (String(url).includes('/TON-USD?')) return new Response(JSON.stringify(yahoo(0.0014, 0.0014)), { status: 200 });
      throw new Error(`unexpected ${url}`);
    }));
    const res = await worker.fetch(new Request('https://trade-os-staging.tradeos.workers.dev/cx/quotes?symbols=TON'), {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['TON']);
    expect(body.TON.price).toBe(0.7035);
  });

  describe('many coins with Bybit blocked', () => {
    const SPARK = 'https://query1.finance.yahoo.com/v7/finance/spark?';
    const coins = (n) => Array.from({ length: n }, (_, i) => `C${i}`);
    const tickersOf = (url) => new URL(url).searchParams.get('symbols').split(',');
    const spark = (tickers, price = 110, dayAgo = 100) => new Response(JSON.stringify({
      spark: {
        result: tickers.map((symbol) => ({
          symbol,
          response: [yahooResult(price, candlesFrom(dayAgo, price), { symbol })],
        })),
      },
    }), { status: 200 });

    // Cloudflare refuses the 51st subrequest of one request. Cache API calls
    // count too, so a fan-out per coin leaves none for the cache write.
    function stubWorkerWithLimit(upstream, limit = 50) {
      let used = 0;
      const spend = () => {
        used += 1;
        if (used > limit) throw new Error('Too many subrequests by single Worker invocation.');
      };
      vi.stubGlobal('caches', {
        default: {
          async match() { spend(); return undefined; },
          async put() { spend(); },
        },
      });
      vi.stubGlobal('fetch', vi.fn(async (url) => { spend(); return upstream(String(url)); }));
      return () => used;
    }

    const quotesRoute = (symbols) => worker.fetch(
      new Request(`https://trade-os-staging.tradeos.workers.dev/cx/quotes?symbols=${symbols.join(',')}`), {},
    );

    it('prices 60 coins in one request without passing the subrequest limit', async () => {
      const used = stubWorkerWithLimit((url) => {
        if (url === BYBIT_SPOT_URL) return new Response('no', { status: 403 });
        if (url.startsWith(SPARK)) return spark(tickersOf(url));
        return new Response(JSON.stringify(yahoo(110, 100)), { status: 200 });
      });
      const res = await quotesRoute(coins(60));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(Object.keys(body)).toHaveLength(60);
      expect(body.C59).toEqual({ price: 110, change24h: 10 });
      expect(used()).toBeLessThan(10);
    });

    it('still answers when Yahoo refuses the batch call', async () => {
      stubWorkerWithLimit((url) => {
        if (url === BYBIT_SPOT_URL || url.startsWith(SPARK)) return new Response('no', { status: 403 });
        return new Response(JSON.stringify(yahoo(110, 100)), { status: 200 });
      });
      const res = await quotesRoute(coins(60));
      expect(res.status).toBe(200);
      expect(Object.keys(await res.json())).toHaveLength(40);
    });

    it('never asks Yahoo for more than 20 tickers at once', async () => {
      const sizes = [];
      await resolveCryptoQuotes(coins(45), async (url) => {
        if (url === BYBIT_SPOT_URL) return new Response('no', { status: 403 });
        sizes.push(tickersOf(url).length);
        return spark(tickersOf(url));
      });
      expect(sizes).toEqual([20, 20, 5]);
    });

    it('leaves out a coin Yahoo does not know and keeps the rest', async () => {
      const asked = [];
      const { quotes } = await resolveCryptoQuotes(['BTC', 'NOPE', 'TON', 'GRAM'], async (url) => {
        asked.push(url);
        if (url === BYBIT_SPOT_URL) return new Response('no', { status: 403 });
        return spark(tickersOf(url).filter((t) => t !== 'NOPE-USD'));
      });
      // TON and GRAM are the same Yahoo ticker, so it is asked for once.
      expect(Object.keys(quotes).sort()).toEqual(['BTC', 'GRAM', 'TON']);
      expect(tickersOf(asked[1])).toEqual(['BTC-USD', 'NOPE-USD', 'GRAM-USD']);
      expect(asked).toHaveLength(2);
    });

    it('retries only the coins of the batch that failed', async () => {
      const charts = [];
      const { quotes } = await resolveCryptoQuotes(coins(25), async (url) => {
        if (url === BYBIT_SPOT_URL) return new Response('no', { status: 403 });
        if (url.startsWith(SPARK)) {
          if (tickersOf(url).includes('C20-USD')) throw new Error('network');
          return spark(tickersOf(url));
        }
        charts.push(url);
        return new Response(JSON.stringify(yahoo(110, 100)), { status: 200 });
      });
      expect(Object.keys(quotes)).toHaveLength(25);
      expect(charts).toEqual(coins(25).slice(20).map(yahooCryptoUrl));
    });
  });
});
