const CG_BASE = 'https://api.coingecko.com/api/v3';
// Default to the deployed worker (same as exchangeService/NewsPage) so CI builds
// without VITE_WORKER_URL still proxy through the worker instead of hitting
// Binance/CoinGecko directly from the browser (which caused 503/408 on prices).
const WORKER_URL = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
// Use worker proxy for CoinGecko (details/charts) and Binance (prices/klines)
const BASE_URL = WORKER_URL ? `${WORKER_URL}/cg` : CG_BASE;
// Binance through worker proxy to avoid CORS / geo-restriction issues in browser
const BINANCE_BASE = WORKER_URL ? `${WORKER_URL}/bnb` : 'https://api.binance.com/api/v3';

const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// simple/price is the CoinGecko call that 429s. Several mounts (the journal
// hook polls every 10s, the ticker polls gold, a second hook may be mounted)
// used to each fire their own request. One batch per turn, then a short
// per-id TTL, so they share a single worker call. On 429 we keep the last
// price and wait out Retry-After instead of hammering the shared IP.
export const SIMPLE_PRICE_TTL_MS = 45_000;
const priceById = new Map();
const activeWait = new Map();
let priceBackoffUntil = 0;
let openPriceBatch = null;

export function resetSimplePriceCache() {
  priceById.clear();
  activeWait.clear();
  priceBackoffUntil = 0;
  openPriceBatch = null;
}

function normalizePriceIds(ids) {
  return [...new Set(
    (ids || []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean),
  )];
}

function freshPrice(id, now) {
  const row = priceById.get(id);
  if (!row || now - row.ts > SIMPLE_PRICE_TTL_MS) return null;
  return row.data;
}

function rememberPrices(json, ts) {
  const out = {};
  for (const [id, v] of Object.entries(json || {})) {
    if (v && typeof v.usd === 'number') {
      const data = { usd: v.usd, usd_24h_change: v.usd_24h_change ?? 0 };
      priceById.set(id, { data, ts });
      out[id] = data;
    }
  }
  return out;
}

function stalePrices(ids) {
  const out = {};
  for (const id of ids) {
    const row = priceById.get(id);
    if (row) out[id] = row.data;
  }
  return out;
}

async function fetchPriceBatch(slot) {
  if (openPriceBatch === slot) openPriceBatch = null;
  const ids = [...slot.ids].sort();
  try {
    const now = slot.nowFn();
    if (now < priceBackoffUntil) return stalePrices(ids);
    const params = new URLSearchParams({
      ids: ids.join(','),
      vs_currencies: 'usd',
      include_24hr_change: 'true',
    });
    const res = await slot.fetchImpl(`${BASE_URL}/simple/price?${params}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.status === 429 || res.status === 503) {
      const retry = Number(res.headers?.get?.('retry-after'));
      const waitMs = Number.isFinite(retry) && retry > 0 ? Math.min(retry, 300) * 1000 : 60_000;
      priceBackoffUntil = Math.max(priceBackoffUntil, slot.nowFn() + waitMs);
      return stalePrices(ids);
    }
    if (!res.ok) return {};
    return rememberPrices(await res.json(), slot.nowFn());
  } catch {
    return stalePrices(ids);
  } finally {
    for (const id of ids) {
      if (activeWait.get(id) === slot.done) activeWait.delete(id);
    }
  }
}

/**
 * CoinGecko simple/price, deduped across callers.
 * Ids already in a fresh batch or an in-flight batch are not requested again.
 * @param {string[]} ids
 * @param {{ fetchImpl?: typeof fetch, now?: () => number }} [opts]
 * @returns {Promise<Record<string, { usd: number, usd_24h_change: number }>>}
 */
export function fetchSimplePrices(ids, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const nowFn = opts.now || Date.now;
  const now = nowFn();
  const ready = {};
  const pending = [];
  const need = [];
  for (const id of normalizePriceIds(ids)) {
    const hit = freshPrice(id, now);
    if (hit) ready[id] = hit;
    else if (activeWait.has(id)) pending.push(id);
    else need.push(id);
  }
  if (need.length) {
    if (!openPriceBatch) {
      const slot = { ids: new Set(), fetchImpl, nowFn };
      slot.done = Promise.resolve().then(() => fetchPriceBatch(slot));
      openPriceBatch = slot;
    }
    for (const id of need) {
      openPriceBatch.ids.add(id);
      activeWait.set(id, openPriceBatch.done);
    }
  }
  if (!need.length && !pending.length) return Promise.resolve(ready);
  const waits = new Set();
  for (const id of need) waits.add(activeWait.get(id));
  for (const id of pending) waits.add(activeWait.get(id));
  return Promise.all([...waits]).then((maps) => {
    const merged = Object.assign({}, ...maps);
    const out = { ...ready };
    for (const id of [...need, ...pending]) {
      if (merged[id]) out[id] = merged[id];
      else if (priceById.get(id)) out[id] = priceById.get(id).data;
    }
    return out;
  });
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) { cache.delete(key); return null; }
  return entry.data;
}

function setCache(key, data) {
  cache.set(key, { data, ts: Date.now() });
}

// ── Prices via the Worker's /cx/quotes (Bybit, then Yahoo) ───────────────────
const CX_QUOTES_URL = WORKER_URL ? `${WORKER_URL}/cx/quotes` : null;
// The Worker accepts at most 60 symbols of [A-Z0-9]{1,15} per request.
const CX_MAX_SYMBOLS = 60;
const CX_SYMBOL_RE = /^[A-Z0-9]{1,15}$/;
// Gold is priced as PAX Gold (the `pax-gold` id the app already uses);
// Yahoo has no XAU-USD crypto pair and answers 0 for it.
const CX_SYMBOL_ALIAS = { XAU: 'PAXG' };

function cxSymbolOf(coin) {
  const sym = String(coin.symbol || '').trim().toUpperCase();
  return CX_SYMBOL_ALIAS[sym] || sym;
}

/**
 * Prices for coins from the Worker's /cx/quotes route.
 * Returns { coingeckoId: { usd, usd_24h_change } } for the coins it priced.
 * A failed request, a missing symbol, or a price that is not above 0 is skipped.
 * @param {{ symbol: string, coingeckoId: string }[]} coins
 * @param {AbortSignal} [signal]
 */
export async function fetchCxPrices(coins, signal) {
  if (!CX_QUOTES_URL || !coins?.length) return {};
  const idsBySymbol = new Map();
  for (const coin of coins) {
    const sym = cxSymbolOf(coin);
    if (!coin.coingeckoId || !CX_SYMBOL_RE.test(sym)) continue;
    if (!idsBySymbol.has(sym)) idsBySymbol.set(sym, new Set());
    idsBySymbol.get(sym).add(coin.coingeckoId);
  }
  const symbols = [...idsBySymbol.keys()].sort();
  const chunks = [];
  for (let i = 0; i < symbols.length; i += CX_MAX_SYMBOLS) chunks.push(symbols.slice(i, i + CX_MAX_SYMBOLS));

  const settled = await Promise.allSettled(chunks.map(async (chunk) => {
    const res = await fetch(`${CX_QUOTES_URL}?symbols=${chunk.join(',')}`, { signal });
    if (!res.ok) throw new Error(`cx quotes: ${res.status}`);
    return res.json();
  }));

  const result = {};
  for (const s of settled) {
    if (s.status !== 'fulfilled' || !s.value || typeof s.value !== 'object') continue;
    for (const [sym, row] of Object.entries(s.value)) {
      const price = Number(row?.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const change = Number(row?.change24h);
      for (const id of idsBySymbol.get(sym) || []) {
        result[id] = { usd: price, usd_24h_change: Number.isFinite(change) ? change : 0 };
      }
    }
  }
  return result;
}

// ── Prices (Binance — no rate limits) ────────────────────────────────────────
// Accepts full coin objects [{symbol, coingeckoId}]; returns { coingeckoId: { usd, usd_24h_change } }
export async function fetchPrices(coinsOrIds, signal) {
  if (!coinsOrIds?.length) return {};

  const coins = coinsOrIds.filter(c => typeof c === 'object' && c.symbol);
  if (!coins.length) return {};

  // Binance covers most coins; XAU (gold) has no Binance USDT pair and is
  // sourced from /cx/quotes (as PAXG) or the CoinGecko fallback below.
  const binanceCoins = coins.filter(c => c.symbol !== 'XAU');

  // Split into chunks — Binance returns 503/408 for very long `symbols=[...]`
  // lists, so request ~25 at a time and merge (a short request returns 200).
  const CHUNK = 25;
  const chunks = [];
  for (let i = 0; i < binanceCoins.length; i += CHUNK) {
    chunks.push(binanceCoins.slice(i, i + CHUNK));
  }

  // allSettled — Binance rejects the WHOLE batch with 400 if a single symbol
  // isn't a valid pair, so one bad chunk must not drop prices for the others.
  const settled = await Promise.allSettled(chunks.map(async (chunk) => {
    const symbolsParam = JSON.stringify(chunk.map(c => `${c.symbol}USDT`));
    const url = `${BINANCE_BASE}/ticker/24hr?symbols=${encodeURIComponent(symbolsParam)}`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Binance API error: ${response.status}`);
    return response.json();
  }));

  if (signal?.aborted) return {};
  const responses = settled.filter(s => s.status === 'fulfilled').map(s => s.value);

  const result = {};
  for (const data of responses) {
    if (!Array.isArray(data)) continue;
    for (const item of data) {
      const sym = item.symbol?.replace('USDT', '');
      const coin = coins.find(c => c.symbol === sym);
      if (coin && item.lastPrice) {
        result[coin.coingeckoId] = {
          usd: parseFloat(item.lastPrice),
          usd_24h_change: parseFloat(item.priceChangePercent ?? 0),
        };
      }
    }
  }

  // Worker /cx/quotes for any coin Binance did not price. The Worker's
  // Binance and Bybit egress can both be blocked (403) while CoinGecko is
  // rate-limited (429); /cx falls back to Yahoo and keeps prices flowing.
  if (!signal?.aborted) {
    const missing = coins.filter(c => c.coingeckoId && !result[c.coingeckoId]);
    if (missing.length) {
      const cx = await fetchCxPrices(missing, signal);
      if (!signal?.aborted) Object.assign(result, cx);
    }
  }

  // CoinGecko fallback for any coin still missing a price — covers XAU (no
  // Binance pair) and the case where Binance is geo-blocked (HTTP 451) at a
  // Cloudflare colo and returns nothing. The worker edge-caches the proxy
  // and this module coalesces callers. Same return shape: { coingeckoId: { usd, … } }.
  if (!signal?.aborted) {
    const missingIds = [...new Set(
      coins.map(c => c.coingeckoId).filter(id => id && !result[id])
    )];
    if (missingIds.length) {
      try {
        // signal is intentionally not forwarded: this fetch is shared with
        // every other mounted caller, and one unmount must not cancel it.
        const cg = await fetchSimplePrices(missingIds);
        if (!signal?.aborted) Object.assign(result, cg);
      } catch { /* keep whatever we have (possibly empty) */ }
    }
  }

  return result;
}

// ── Coin search (CoinGecko proxy) ─────────────────────────────────────────────
export async function searchCoins(query) {
  if (!query) return [];
  const url = `${BASE_URL}/search?query=${encodeURIComponent(query)}`;
  try {
    const response = await fetch(url);
    if (!response.ok) return [];
    const data = await response.json();
    return (data.coins || []).slice(0, 10).map((c) => ({
      symbol: c.symbol?.toUpperCase(),
      name: c.name,
      coingeckoId: c.id,
      thumb: c.thumb,
    }));
  } catch { return []; }
}

// ── Coin chart: Binance klines first, CoinGecko fallback ─────────────────────
// Binance's public market-data mirror. CORS-enabled, so the browser can ask it
// directly when the Worker's /bnb proxy is blocked (403).
const BINANCE_VISION_BASE = 'https://data-api.binance.vision/api/v3';

async function fetchBinanceKlines(symbol, days, base = BINANCE_BASE) {
  const limit = Math.min(days + 2, 1000);
  const res = await fetch(`${base}/klines?symbol=${symbol}USDT&interval=1d&limit=${limit}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Binance klines: ${res.status}`);
  const klines = await res.json();
  return {
    prices: klines.map(k => [k[0], parseFloat(k[4])]),
    total_volumes: klines.map(k => [k[0], parseFloat(k[5])]),
    market_caps: [],
  };
}

// Klines for an explicit time window [startMs, endMs]. Binance natively
// supports startTime/endTime; the worker forwards them, and the Bybit
// fallback maps them to start/end. Returns Binance 12-col arrays (oldest-first).
export async function fetchKlinesRange(pair, interval, startMs, endMs, limit = 500) {
  const s = Math.floor(startMs);
  const e = Math.floor(endMs);
  const qs = `symbol=${encodeURIComponent(pair)}&interval=${interval}&startTime=${s}&endTime=${e}&limit=${limit}`;
  // The data actually overlaps the requested window (detects a proxy that
  // ignored the time window and returned only the most-recent candles).
  const covers = (rows) =>
    Array.isArray(rows) && rows.length >= 3 &&
    Number(rows[0][0]) <= e && Number(rows[rows.length - 1][0]) >= s;

  // 1) Worker proxy (preferred — avoids CORS / geo issues).
  try {
    const r = await fetch(`${BINANCE_BASE}/klines?${qs}`);
    if (r.ok) {
      const d = await r.json();
      if (covers(d)) return d;
    }
  } catch { /* fall through */ }

  // 2) Binance public data mirror (CORS-enabled, honours startTime/endTime).
  try {
    const r = await fetch(`${BINANCE_VISION_BASE}/klines?${qs}`);
    if (r.ok) {
      const d = await r.json();
      if (Array.isArray(d) && d.length) return d;
    }
  } catch { /* fall through */ }

  throw new Error('klines range unavailable');
}

export async function fetchCoinChart(coinId, days = 30, symbol = null) {
  const key = `chart:${coinId}:${days}`;
  const cached = getCached(key);
  if (cached) return cached;

  // Try Binance klines first (no rate limits): the Worker proxy, then the
  // public mirror straight from the browser.
  if (symbol && symbol !== 'XAU') {
    for (const base of [BINANCE_BASE, BINANCE_VISION_BASE]) {
      try {
        const data = await fetchBinanceKlines(symbol, days, base);
        if (!data.prices.length) continue;
        setCache(key, data);
        return data;
      } catch { /* try the next source */ }
    }
  }

  // Fallback: CoinGecko proxy
  const url = `${BASE_URL}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`;
  // Bounded: a slow/rate-limited CoinGecko must never leave a caller waiting.
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`CoinGecko error: ${response.status}`);
  const data = await response.json();
  setCache(key, data);
  return data;
}

// ── Transform price data ──────────────────────────────────────────────────────
export function transformPriceData(data, coins) {
  const result = {};
  for (const coin of coins) {
    const geckoData = data[coin.coingeckoId];
    if (geckoData) {
      result[coin.symbol] = {
        price: geckoData.usd,
        change24h: geckoData.usd_24h_change ?? 0,
      };
    }
  }
  return result;
}
