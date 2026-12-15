import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCoinChart, fetchPrices, fetchSimplePrices, resetSimplePriceCache, SIMPLE_PRICE_TTL_MS } from './coingeckoApi';

function priceResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

afterEach(() => {
  resetSimplePriceCache();
  vi.unstubAllGlobals();
});

describe('fetchSimplePrices', () => {
  it('batches same-turn callers into one sorted request', async () => {
    const fetchImpl = vi.fn(async () => priceResponse({
      bitcoin: { usd: 1, usd_24h_change: 0.5 },
      ethereum: { usd: 2, usd_24h_change: -1 },
    }));
    const [a, b] = await Promise.all([
      fetchSimplePrices(['ethereum'], { fetchImpl, now: () => 1_000 }),
      fetchSimplePrices(['Bitcoin'], { fetchImpl, now: () => 1_000 }),
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get('ids')).toBe('bitcoin,ethereum');
    expect(a.ethereum.usd).toBe(2);
    expect(b.bitcoin.usd).toBe(1);
  });

  it('joins an in-flight request instead of starting another', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const fetchImpl = vi.fn(async () => {
      await gate;
      return priceResponse({ bitcoin: { usd: 4, usd_24h_change: 0 }, ethereum: { usd: 5, usd_24h_change: 0 } });
    });
    const first = fetchSimplePrices(['bitcoin', 'ethereum'], { fetchImpl, now: () => 1_000 });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    const second = fetchSimplePrices(['ethereum'], { fetchImpl, now: () => 1_500 });
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a.bitcoin.usd).toBe(4);
    expect(b.ethereum.usd).toBe(5);
  });

  it('does not call again until the per-id ttl expires', async () => {
    const fetchImpl = vi.fn(async () => priceResponse({ bitcoin: { usd: 7, usd_24h_change: 1 } }));
    await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => 5_000 });
    const cached = await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => 5_000 + SIMPLE_PRICE_TTL_MS });
    expect(cached.bitcoin.usd).toBe(7);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => 5_000 + SIMPLE_PRICE_TTL_MS + 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('returns the last price on 429 and does not retry during backoff', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(priceResponse({ bitcoin: { usd: 9, usd_24h_change: 1 } }))
      .mockResolvedValueOnce(new Response('slow', { status: 429, headers: { 'retry-after': '30' } }));
    await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => 0 });
    const during = await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => SIMPLE_PRICE_TTL_MS + 1 });
    expect(during.bitcoin.usd).toBe(9);
    const again = await fetchSimplePrices(['bitcoin'], { fetchImpl, now: () => SIMPLE_PRICE_TTL_MS + 2 });
    expect(again.bitcoin.usd).toBe(9);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('fetchPrices simple/price throttle', () => {
  it('shares one simple/price call across repeated gold polls', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (String(url).includes('/simple/price')) {
        return priceResponse({ 'pax-gold': { usd: 2400, usd_24h_change: 0.2 } });
      }
      return new Response('no', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchImpl);
    const coins = [{ symbol: 'XAU', coingeckoId: 'pax-gold' }];
    const first = await fetchPrices(coins);
    const second = await fetchPrices(coins);
    const priceCalls = fetchImpl.mock.calls.filter((call) => String(call[0]).includes('/simple/price'));
    expect(priceCalls).toHaveLength(1);
    expect(first['pax-gold'].usd).toBe(2400);
    expect(second['pax-gold'].usd).toBe(2400);
  });
});

describe('fetchPrices /cx/quotes fallback', () => {
  const BTC = { symbol: 'BTC', coingeckoId: 'bitcoin' };
  const ETH = { symbol: 'ETH', coingeckoId: 'ethereum' };
  const GOLD = { symbol: 'XAU', coingeckoId: 'pax-gold' };

  // Routes by path. Each handler gets the URL; a missing handler is a 404.
  function stubRoutes(routes) {
    const fetchImpl = vi.fn(async (url) => {
      const u = new URL(String(url));
      for (const [prefix, handler] of Object.entries(routes)) {
        if (u.pathname.startsWith(prefix)) return handler(u);
      }
      return new Response('no', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchImpl);
    return fetchImpl;
  }
  const callsTo = (fetchImpl, prefix) => fetchImpl.mock.calls.filter((c) => new URL(String(c[0])).pathname.startsWith(prefix));

  it('prices coins from /cx when Binance is blocked and CoinGecko is rate-limited', async () => {
    const fetchImpl = stubRoutes({
      '/bnb/': () => priceResponse({ error: 403 }, 403),
      '/cx/quotes': () => priceResponse({ BTC: { price: 47679.23, change24h: 0.16 }, ETH: { price: 1472.39, change24h: 1.01 } }),
      '/cg/': () => new Response('slow', { status: 429, headers: { 'retry-after': '30' } }),
    });
    const prices = await fetchPrices([BTC, ETH]);
    expect(prices.bitcoin).toEqual({ usd: 47679.23, usd_24h_change: 0.16 });
    expect(prices.ethereum).toEqual({ usd: 1472.39, usd_24h_change: 1.01 });
    expect(callsTo(fetchImpl, '/cg/')).toHaveLength(0);
    expect(new URL(String(callsTo(fetchImpl, '/cx/quotes')[0][0])).searchParams.get('symbols')).toBe('BTC,ETH');
  });

  it('asks /cx for gold as PAXG and maps it back to pax-gold', async () => {
    const fetchImpl = stubRoutes({
      '/cx/quotes': () => priceResponse({ PAXG: { price: 3706.41, change24h: 0.05 } }),
    });
    const prices = await fetchPrices([GOLD]);
    expect(prices['pax-gold']).toEqual({ usd: 3706.41, usd_24h_change: 0.05 });
    expect(new URL(String(callsTo(fetchImpl, '/cx/quotes')[0][0])).searchParams.get('symbols')).toBe('PAXG');
    expect(callsTo(fetchImpl, '/bnb/')).toHaveLength(0);
    expect(callsTo(fetchImpl, '/cg/')).toHaveLength(0);
  });

  it('skips a zero or missing /cx price and asks CoinGecko only for those coins', async () => {
    const fetchImpl = stubRoutes({
      '/bnb/': () => priceResponse({ error: 403 }, 403),
      '/cx/quotes': () => priceResponse({ BTC: { price: 0, change24h: 0 }, ETH: { price: 1500, change24h: 2 } }),
      '/cg/': () => priceResponse({ bitcoin: { usd: 47000, usd_24h_change: 0.5 } }),
    });
    const prices = await fetchPrices([BTC, ETH, { symbol: 'NOPE', coingeckoId: 'nope-coin' }]);
    expect(prices.ethereum.usd).toBe(1500);
    expect(prices.bitcoin.usd).toBe(47000);
    expect(prices['nope-coin']).toBeUndefined();
    const ids = new URL(String(callsTo(fetchImpl, '/cg/')[0][0])).searchParams.get('ids');
    expect(ids).toBe('bitcoin,nope-coin');
  });

  it('falls through to CoinGecko when /cx fails', async () => {
    stubRoutes({
      '/bnb/': () => priceResponse({ error: 403 }, 403),
      '/cx/quotes': () => priceResponse({ error: 'upstream' }, 502),
      '/cg/': () => priceResponse({ bitcoin: { usd: 46000, usd_24h_change: -1 } }),
    });
    const prices = await fetchPrices([BTC]);
    expect(prices.bitcoin).toEqual({ usd: 46000, usd_24h_change: -1 });
  });

  it('does not call /cx when Binance priced every coin', async () => {
    const fetchImpl = stubRoutes({
      '/bnb/': () => priceResponse([
        { symbol: 'BTCUSDT', lastPrice: '48000', priceChangePercent: '1.5' },
        { symbol: 'ETHUSDT', lastPrice: '1480', priceChangePercent: '-0.5' },
      ]),
    });
    const prices = await fetchPrices([BTC, ETH]);
    expect(prices.bitcoin.usd).toBe(48000);
    expect(prices.ethereum.usd).toBe(1480);
    expect(callsTo(fetchImpl, '/cx/quotes')).toHaveLength(0);
  });

  it('leaves out symbols the Worker would reject', async () => {
    const fetchImpl = stubRoutes({
      '/cx/quotes': () => priceResponse({}),
      '/cg/': () => priceResponse({}),
    });
    await fetchPrices([{ symbol: 'BAD-SYM', coingeckoId: 'bad' }, GOLD]);
    const symbols = new URL(String(callsTo(fetchImpl, '/cx/quotes')[0][0])).searchParams.get('symbols');
    expect(symbols).toBe('PAXG');
  });
});

describe('fetchCoinChart sources', () => {
  // [openTime, open, high, low, close, volume, ...] as Binance returns them.
  const KLINES = [[1000, '1', '2', '0.5', '1.5', '10'], [2000, '1.5', '3', '1', '2.5', '20']];

  it('uses the Binance mirror when the Worker proxy is blocked', async () => {
    const urls = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      urls.push(String(url));
      if (String(url).includes('/bnb/')) return priceResponse({ error: 403 }, 403);
      if (String(url).startsWith('https://data-api.binance.vision/')) return priceResponse(KLINES);
      return new Response('no', { status: 404 });
    }));
    const data = await fetchCoinChart('chart-test-a', 30, 'SOL');
    expect(data.prices).toEqual([[1000, 1.5], [2000, 2.5]]);
    expect(data.total_volumes).toEqual([[1000, 10], [2000, 20]]);
    expect(urls.some((u) => u.includes('/cg/'))).toBe(false);
    expect(urls.find((u) => u.startsWith('https://data-api.binance.vision/'))).toContain('symbol=SOLUSDT&interval=1d&limit=32');
  });

  it('falls back to CoinGecko when both Binance sources fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (String(url).includes('/cg/coins/chart-test-b/market_chart')) return priceResponse({ prices: [[1, 7]], total_volumes: [], market_caps: [] });
      return priceResponse({ error: 403 }, 403);
    }));
    const data = await fetchCoinChart('chart-test-b', 30, 'ADA');
    expect(data.prices).toEqual([[1, 7]]);
  });

  it('does not call the mirror when the Worker proxy answers', async () => {
    const urls = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => { urls.push(String(url)); return priceResponse(KLINES); }));
    await fetchCoinChart('chart-test-c', 7, 'DOT');
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/bnb/klines?symbol=DOTUSDT');
  });
});
