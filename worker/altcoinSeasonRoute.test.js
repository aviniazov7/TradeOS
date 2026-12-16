import { describe, expect, it } from 'vitest';
import { handleAltcoinSeason } from './index.js';
import { ALT_SEASON_BTC, ALT_SEASON_UNIVERSE } from './altcoinSeason.js';

// Synthetic data only.
const DAY = 86400;
const END = 1_797_379_200;
const ninety = (base, last) => ({
  timestamp: Array.from({ length: 91 }, (_, i) => END - (90 - i) * DAY),
  close: Array.from({ length: 91 }, (_, i) => base + ((last - base) * i) / 90),
});
const cors = { 'Access-Control-Allow-Origin': '*' };

function memoryCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => { const r = store.get(req.url); return r ? r.clone() : undefined; },
    put: async (req, res) => { store.set(req.url, res.clone()); },
  };
}

// Yahoo answers with BTC +10% and the first `beat` coins at +30%, the rest -10%.
function yahoo({ beat = 30, blockchaincenter = null, yahooStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('blockchaincenter')) {
      return blockchaincenter == null ? new Response('blocked', { status: 403 }) : new Response(blockchaincenter);
    }
    if (yahooStatus !== 200) return new Response('no', { status: yahooStatus });
    const syms = decodeURIComponent(new URL(url).searchParams.get('symbols')).split(',');
    return new Response(JSON.stringify(Object.fromEntries(syms.map((s) => [
      s, s === ALT_SEASON_BTC ? ninety(100, 110) : ninety(100, ALT_SEASON_UNIVERSE.indexOf(s) < beat ? 130 : 90),
    ]))));
  };
  return { calls, fetchImpl };
}

describe('GET /market/altcoin-season', () => {
  it('computes the index from Yahoo and caches it for an hour', async () => {
    const cache = memoryCache();
    const y = yahoo({ beat: 30 });
    const res = await handleAltcoinSeason(cors, { fetchImpl: y.fetchImpl, cache });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(await res.json()).toEqual({ value: 59, source: 'yahoo', coins: 51, btcChangePct: 10 });
    expect(y.calls.every((u) => u.includes('query1.finance.yahoo.com'))).toBe(true);
    expect(y.calls).toHaveLength(3);
    expect(cache.store.size).toBe(1);

    const again = await handleAltcoinSeason(cors, { fetchImpl: y.fetchImpl, cache });
    expect((await again.json()).value).toBe(59);
    expect(y.calls).toHaveLength(3);
  });

  it('falls back to blockchaincenter when Yahoo has no data', async () => {
    const y = yahoo({ yahooStatus: 429, blockchaincenter: '"90":{"2026-12-15":"41"},"x"' });
    const res = await handleAltcoinSeason(cors, { fetchImpl: y.fetchImpl, cache: memoryCache() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ value: 41, source: 'blockchaincenter' });
  });

  it('answers 502 without caching when both sources fail', async () => {
    const cache = memoryCache();
    const y = yahoo({ yahooStatus: 503 });
    const res = await handleAltcoinSeason(cors, { fetchImpl: y.fetchImpl, cache });
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ value: null });
    expect(cache.store.size).toBe(0);
  });

  it('stays inside the free-plan subrequest budget', async () => {
    const y = yahoo({ yahooStatus: 503 });
    await handleAltcoinSeason(cors, { fetchImpl: y.fetchImpl, cache: memoryCache() });
    expect(y.calls.length).toBeLessThanOrEqual(4);
  });
});
