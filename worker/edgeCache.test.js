import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { BYBIT_SPOT_URL } from './cryptoQuotes.js';

const PRODUCTION = 'https://trade-os.tradeos.workers.dev';
const STAGING = 'https://trade-os-staging.tradeos.workers.dev';

// Cloudflare's Cache API as the Workers of this account see it: one
// caches.default for all of them, and a separate store per opened name.
function stubCaches() {
  const stores = {};
  const keyOf = (key) => (typeof key === 'string' ? key : key.url);
  const cacheNamed = (name) => {
    const store = (stores[name] ??= new Map());
    return {
      match: async (key) => store.get(keyOf(key))?.clone(),
      put: async (key, response) => { store.set(keyOf(key), response.clone()); },
      delete: async (key) => store.delete(keyOf(key)),
    };
  };
  vi.stubGlobal('caches', { default: cacheNamed('default'), open: async (name) => cacheNamed(name) });
  return stores;
}

describe('edge cache of staging and production', () => {
  let stores;
  let price;

  beforeEach(() => {
    stores = stubCaches();
    price = 100;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (String(url) !== BYBIT_SPOT_URL) return new Response('no', { status: 404 });
      return new Response(JSON.stringify({
        retCode: 0,
        result: { list: [{ symbol: 'BTCUSDT', lastPrice: String(price), price24hPcnt: '0.01' }] },
      }), { status: 200 });
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  const quote = async (base) => {
    const res = await worker.fetch(new Request(`${base}/cx/quotes?symbols=BTC`), {});
    return [res.headers.get('X-Cache'), (await res.json()).BTC.price];
  };

  it('does not serve production a price that staging saved', async () => {
    expect(await quote(STAGING)).toEqual(['MISS', 100]);
    price = 200;
    expect(await quote(PRODUCTION)).toEqual(['MISS', 200]);
  });

  it('lets each of them reuse its own saved price', async () => {
    await quote(PRODUCTION);
    price = 200;
    expect(await quote(STAGING)).toEqual(['MISS', 200]);
    price = 300;
    expect(await quote(PRODUCTION)).toEqual(['HIT', 100]);
    expect(await quote(STAGING)).toEqual(['HIT', 200]);
  });

  it('does not serve production the news brief of staging', async () => {
    const brief = async (base, headline) => {
      const digest = { market: 'crypto', updatedAt: 1, stories: [{ headline }] };
      const env = { ALERTS_KV: { get: async () => digest, put: async () => {} } };
      const res = await worker.fetch(new Request(`${base}/news/digest?market=crypto`), env);
      return (await res.json()).stories[0].headline;
    };
    expect(await brief(STAGING, 'תקציר ניסיון')).toBe('תקציר ניסיון');
    expect(await brief(PRODUCTION, 'תקציר אמיתי')).toBe('תקציר אמיתי');
  });

  // tradeos-alerts and trade-os share locks through caches.default, so
  // production must not move to a cache of its own.
  it('keeps production on the default cache', async () => {
    await quote(PRODUCTION);
    expect(Object.keys(stores)).toEqual(['default']);
    expect(stores.default.size).toBeGreaterThan(0);
  });

  it('deletes only from the cache of the Worker that asked', async () => {
    const { edgeCache, setEdgeCacheHost } = await import('./edgeCache.js');
    const key = 'https://internal.tradeos/lock';
    for (const base of [PRODUCTION, STAGING]) {
      setEdgeCacheHost(new URL(base).hostname);
      await edgeCache.put(key, new Response('1'));
    }
    expect(await edgeCache.delete(key)).toBe(true);
    expect(await edgeCache.match(key)).toBeUndefined();
    setEdgeCacheHost(new URL(PRODUCTION).hostname);
    expect(await (await edgeCache.match(key)).text()).toBe('1');
  });
});
