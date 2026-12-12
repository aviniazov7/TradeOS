import { tickerCoinKey, tickerCoinUrls, tickerMarkUrls } from '../utils/tickerMarks';
import { TOP_COIN_LOGOS } from '../data/topCoinLogos';

const CACHE_KEY = 'tradeos_coin_images';
// 9: the stored map no longer holds the hardcoded URLs (several had the wrong
// CoinGecko image id), only lookups that resolved over the network.
const CACHE_VERSION = 9;
const CACHE_DURATION = 7 * 24 * 60 * 60 * 1000; // 7 days (image URLs are stable)
const MISS_DURATION = 24 * 60 * 60 * 1000; // re-ask CoinGecko about an unknown symbol once a day
const SEARCH_BACKOFF_MS = 5 * 60 * 1000;
const SNAPSHOT_CDN = 'https://coin-images.coingecko.com/coins/images/';

// Non-crypto assets. XAU uses TradingView's official commodity logo (the gold
// icon users know from the charts) — the previous hand-drawn local SVG read
// as fake. Same CDN family the app already hotlinks for TV snapshot images;
// if it ever fails, CoinIcon falls back to the gold-tinted "XA" letter badge.
const MANUAL_ICONS = {
  XAU: '/logos/marks/gold.svg',
  // Official Solana bars, same file as the ticker. Checked before the
  // CoinGecko map, so a cached 4128/small/solana.png cannot replace it.
  SOL: tickerCoinUrls('SOL')[0],
};

// Exchange tickers that name a coin by another symbol.
const ALIASES = {
  LUNA2: 'LUNA', // Bybit's Terra 2.0 perpetual
  MIOTA: 'IOTA',
  MVX: 'EGLD',
};

// Coins that dropped out of the top ~1000 on CoinGecko (so they are not in
// src/data/coinLogoSnapshot.js) but still trade on exchanges.
const STATIC_ICONS = {
  MATIC:  'https://assets.coingecko.com/coins/images/4713/small/polygon.png',
  FTM:    'https://assets.coingecko.com/coins/images/4001/small/Fantom_round.png',
  RNDR:   'https://assets.coingecko.com/coins/images/11636/small/rndr.png',
  MKR:    'https://assets.coingecko.com/coins/images/1364/small/Mark_Maker.png',
  ORDER:  'https://coin-images.coingecko.com/coins/images/38501/small/Orderly_Network_Coingecko_200%2A200.png',
  HMSTR:  'https://coin-images.coingecko.com/coins/images/39102/small/hamster-removebg-preview.png',
  MAJOR:  'https://coin-images.coingecko.com/coins/images/51362/small/PW838Bvn_400x400.jpg',
  BLUR:   'https://assets.coingecko.com/coins/images/28453/small/blur.png',
  // Additional commonly-traded coins
  EOS:    'https://assets.coingecko.com/coins/images/738/small/eos-eos-logo.png',
  VGX:    'https://assets.coingecko.com/coins/images/794/small/Voyager-vgx.png',
  ACH:    'https://assets.coingecko.com/coins/images/13119/small/ACH_token_logo.png',
  // Large-cap & well-known
  // DeFi
  BAL:    'https://assets.coingecko.com/coins/images/11683/small/Balancer.png',
  LRC:    'https://assets.coingecko.com/coins/images/1558/small/loopring.png',
  REN:    'https://assets.coingecko.com/coins/images/6825/small/Ren.png',
  STORJ:  'https://assets.coingecko.com/coins/images/949/small/storj.png',
  PERP:   'https://assets.coingecko.com/coins/images/12381/small/60d18e06844a844ad75901a9_mark_only_03.png',
  // Exchange tokens & ecosystem
  ALICE:  'https://assets.coingecko.com/coins/images/14375/small/alice_logo.jpg',
  TLM:    'https://assets.coingecko.com/coins/images/14676/small/kY-C4o7RThfiy7haAF_WGw.png',
  REEF:   'https://assets.coingecko.com/coins/images/13504/small/Group_10572.png',
  QUICK:  'https://assets.coingecko.com/coins/images/13970/small/1_pOU6pBMEmiL-ZJVb0CYRjQ.png',
  C98:    'https://assets.coingecko.com/coins/images/17117/small/logo.png',
  // Old-gen layer-1
  NANO:   'https://assets.coingecko.com/coins/images/756/small/nano-coin-logo.png',
  XEM:    'https://assets.coingecko.com/coins/images/241/small/nem-logo-100x100.jpg',
  WAN:    'https://assets.coingecko.com/coins/images/3277/small/Wanchain-circle.png',
  ICX:    'https://assets.coingecko.com/coins/images/1060/small/icon-icx-logo.png',
  DENT:   'https://assets.coingecko.com/coins/images/1152/small/gLCEA4D.png',
  BTG:    'https://assets.coingecko.com/coins/images/1043/small/bitcoin-gold-logo.png',
  // Newer popular coins
  PONKE:  'https://coin-images.coingecko.com/coins/images/33929/small/ponke-logo.png',
  AI16Z:  'https://coin-images.coingecko.com/coins/images/51090/small/AI16Z.jpg',
  GOAT:   'https://coin-images.coingecko.com/coins/images/50717/small/GOAT_LOGO_NEW.jpg',
  // 2024-2025 popular coins
  OMNI:   'https://coin-images.coingecko.com/coins/images/36465/small/Symbol-Color.png',
  PIXEL:  'https://coin-images.coingecko.com/coins/images/35100/small/pixel-icon.png',
  SAGA:   'https://coin-images.coingecko.com/coins/images/25691/small/zcPXETKs_400x400.jpg',
  BB:     'https://coin-images.coingecko.com/coins/images/37144/small/bb.jpeg',
  DYM:    'https://assets.coingecko.com/coins/images/31911/small/dym.png',
  MYRO:   'https://coin-images.coingecko.com/coins/images/33832/small/myro.jpeg',
  SLERF:  'https://coin-images.coingecko.com/coins/images/35777/small/slerf.jpeg',
};

// Symbol -> "<id>/<file>" for the top coins by market cap. Loaded lazily so
// the map stays out of the main bundle; TOP_COIN_LOGOS (the first 120) is
// bundled so common coins draw on the first render. Regenerate with
// scripts/build-coin-logo-snapshot.mjs.
let snapshot = null;
let snapshotPromise = null;

// Lookups that resolved over the network (search fallback and coins picked in
// the pair search), persisted for a week. Misses are kept for a day.
let memoryCache = null;
let misses = null;
const brokenUrls = new Set();
const listeners = new Set();
const searching = new Map();
let searchBlockedUntil = 0;

function notify() {
  for (const fn of listeners) {
    try { fn(); } catch { /* a listener must not break the others */ }
  }
}

/** Calls fn whenever a coin image becomes available. Returns an unsubscribe. */
export function subscribeCoinImages(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function loadCoinLogoSnapshot() {
  if (snapshot) return Promise.resolve(snapshot);
  if (!snapshotPromise) {
    snapshotPromise = import('../data/coinLogoSnapshot.js')
      .then((mod) => {
        snapshot = mod.COIN_LOGO_SNAPSHOT || {};
        notify();
        return snapshot;
      })
      .catch(() => {
        snapshotPromise = null;
        return null;
      });
  }
  return snapshotPromise;
}

function loadFromStorage() {
  memoryCache = {};
  misses = {};
  try {
    const stored = localStorage.getItem(CACHE_KEY);
    if (!stored) return;
    const { data, miss, ts, v } = JSON.parse(stored);
    if (v === CACHE_VERSION && Date.now() - ts < CACHE_DURATION && data) {
      memoryCache = data;
      const now = Date.now();
      for (const [key, at] of Object.entries(miss || {})) {
        if (now - at < MISS_DURATION) misses[key] = at;
      }
      return;
    }
    // Stale version: drop it so wrong URLs from an older build are not reused.
    localStorage.removeItem(CACHE_KEY);
  } catch { /* ignore */ }
}

function ensureLoaded() {
  if (!memoryCache) loadFromStorage();
}

function saveToStorage() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data: memoryCache, miss: misses, ts: Date.now(), v: CACHE_VERSION }));
  } catch { /* ignore */ }
}

/** Normalized key: BTCUSDT -> BTC, 1000PEPEUSDT -> PEPE, LUNA2 -> LUNA. */
function coinKeys(symbol) {
  const key = tickerCoinKey(symbol);
  if (!key) return [];
  const keys = [key];
  if (ALIASES[key]) keys.push(ALIASES[key]);
  // Bybit and Binance list cheap coins per 1000 / 10000 / 1000000 units.
  const unscaled = key.replace(/^(?:1000000|100000|10000|1000|1M)(?=[A-Z])/, '');
  if (unscaled !== key) keys.push(unscaled, ...(ALIASES[unscaled] ? [ALIASES[unscaled]] : []));
  return keys;
}

function snapshotUrl(key) {
  const path = snapshot?.[key] || TOP_COIN_LOGOS[key];
  return path ? `${SNAPSHOT_CDN}${path.replace('/', '/small/')}` : null;
}

function candidates(symbol) {
  const keys = coinKeys(symbol);
  if (!keys.length) return [];
  const [key] = keys;
  // 1. Bundled files (always correct).
  if (MANUAL_ICONS[key]) return [MANUAL_ICONS[key]];
  // Futures and CFD marks (gold, silver, nasdaq) — the same files the ticker uses.
  const mark = tickerMarkUrls(key)[0];
  if (mark) return [mark];
  if (!snapshot) loadCoinLogoSnapshot();
  ensureLoaded();
  const out = [];
  for (const k of keys) {
    // 2. The generated top-coins map, 3. network lookups, 4. old hardcoded URLs.
    out.push(snapshotUrl(k), memoryCache[k], STATIC_ICONS[k]);
  }
  return out.filter(Boolean);
}

export function hasKnownIcon(symbol) {
  const [key] = coinKeys(symbol);
  if (!key) return false;
  if (!snapshot) loadCoinLogoSnapshot();
  return coinKeys(symbol).some((k) => MANUAL_ICONS[k] || STATIC_ICONS[k] || TOP_COIN_LOGOS[k] || snapshot?.[k]);
}

/** Best image URL for a symbol right now, or null. Never returns a URL that failed to load. */
export function getCachedImage(symbol) {
  return candidates(symbol).find((url) => !brokenUrls.has(url)) || null;
}

/**
 * Records that an image URL failed to load and returns the next one to try,
 * or null when nothing else is known yet.
 */
export function markImageBroken(symbol, url) {
  if (url && !brokenUrls.has(url)) {
    brokenUrls.add(url);
    notify();
  }
  return getCachedImage(symbol);
}

export function cacheImage(symbol, url) {
  const [key] = coinKeys(symbol);
  if (!key || !url) return;
  ensureLoaded();
  memoryCache[key] = url;
  delete misses[key];
  saveToStorage();
  notify();
}

export function clearCachedImage(symbol) {
  const [key] = coinKeys(symbol);
  if (!key) return;
  ensureLoaded();
  delete memoryCache[key];
  saveToStorage();
}

function searchUrl(query) {
  const workerUrl = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
  return `${workerUrl}/cg/search?query=${encodeURIComponent(query)}`;
}

// One /cg/search call per unknown symbol, through the Worker (which caches
// it). Picks the best-ranked coin whose symbol matches exactly.
async function searchCoinImage(key) {
  if (Date.now() < searchBlockedUntil) return null;
  let res;
  try {
    res = await fetch(searchUrl(key));
  } catch {
    return null;
  }
  if (res.status === 429 || res.status === 503) {
    searchBlockedUntil = Date.now() + SEARCH_BACKOFF_MS;
    return null;
  }
  if (!res.ok) return null;
  let body;
  try { body = await res.json(); } catch { return null; }
  const coins = Array.isArray(body?.coins) ? body.coins : [];
  const match = coins
    .filter((c) => String(c?.symbol || '').toUpperCase() === key && (c.large || c.thumb))
    .sort((a, b) => (a.market_cap_rank ?? Infinity) - (b.market_cap_rank ?? Infinity))[0];
  ensureLoaded();
  const raw = match ? (match.large || match.thumb) : '';
  const url = raw && !/missing/i.test(raw) ? raw.replace(/\/(?:large|thumb)\//, '/small/') : null;
  if (url) {
    memoryCache[key] = url;
    delete misses[key];
  } else {
    misses[key] = Date.now();
  }
  saveToStorage();
  return url;
}

/**
 * Resolves an image for a symbol: the bundled map first, then one CoinGecko
 * search through the Worker for coins outside it. Listeners are notified
 * when a new image is found. Resolves to the URL or null.
 */
const FIAT_PAIR = /^(?:USD|EUR|GBP|JPY|CHF|AUD|CAD|NZD){2}$/;
const INDEX_CFDS = new Set(['US30', 'NAS100', 'US500', 'GER40', 'UK100']);

export async function resolveCoinImage(symbol) {
  const keys = coinKeys(symbol);
  const [key] = keys;
  if (!key) return null;
  await loadCoinLogoSnapshot();
  const known = getCachedImage(symbol);
  if (known) return known;
  // Only plain coin tickers. "EURUSD.R" or a typed note is not a coin.
  const query = keys[keys.length - 1];
  if (!/^[A-Z0-9]{2,15}$/.test(query)) return null;
  // Forex pairs and index CFDs are not coins: a search would only cost a
  // Worker call and cache a miss.
  if (FIAT_PAIR.test(query) || INDEX_CFDS.has(query)) return null;
  ensureLoaded();
  if (misses[query]) return null;
  if (!searching.has(query)) {
    searching.set(query, searchCoinImage(query).finally(() => searching.delete(query)));
  }
  const url = await searching.get(query);
  if (url) {
    if (query !== key) {
      memoryCache[key] = url;
      saveToStorage();
    }
    notify();
  }
  return url ? getCachedImage(symbol) : null;
}

// Kept for callers that warm the cache on page open (Whales). The bundled map
// replaces the CoinGecko /coins/markets download, which ran into the free
// tier's rate limit and left most coins on letter badges.
export async function prefetchCoinImages() {
  await loadCoinLogoSnapshot();
  return snapshot || {};
}

// Cached image URL for a trading pair's coin (e.g. "BTCUSDT" -> BTC's image),
// or undefined when it has not been fetched yet.
export function getCoinIcon(pair) {
  return getCachedImage(tickerCoinKey(pair));
}
