import { getAuth } from 'firebase/auth';
import { SOURCE_ASSET, classifyNewsAssets, cleanNewsAssets } from '../utils/newsAssets';

const WORKER_BASE = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';

// AI news digest — a single cron-prepared brief for all users (see the
// worker's "AI News Digest" section). Returns { market, updatedAt, stories }
// where each story is { headline, why, impact, category, sources[] }.
export async function fetchNewsDigest(market = 'crypto') {
  const res = await fetch(`${WORKER_BASE}/news/digest?market=${encodeURIComponent(market)}`);
  if (!res.ok) throw new Error('טעינת התקציר נכשלה');
  return res.json();
}

// The article list. rss2json sits behind a Cloudflare challenge and answers
// 403 HTML to the browser, which made every source fail together. The Worker
// fetches the RSS feeds itself (same path as the digest) and returns items.
export async function fetchNewsFeed(market = 'crypto', { signal } = {}) {
  const key = market === 'stocks' ? 'stocks' : 'crypto';
  const res = await fetch(`${WORKER_BASE}/news/feed?market=${encodeURIComponent(key)}`, { signal });
  if (!res.ok) throw new Error('טעינת החדשות נכשלה');
  const data = await res.json().catch(() => null);
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) throw new Error('טעינת החדשות נכשלה');
  return items;
}

function timeOf(item) {
  const t = Date.parse(item?.pubDate);
  return Number.isFinite(t) ? t : -Infinity;
}

// Keep the Worker's tags. An item without them (a Worker deployed before the
// tags existed) is classified here with the same rules.
function withAssets(item, sourceAsset) {
  const tagged = cleanNewsAssets(item?.assets);
  if (tagged.length) return { ...item, assets: tagged };
  return { ...item, assets: classifyNewsAssets(`${item?.title || ''} ${item?.description || ''}`, sourceAsset) };
}

async function readFeed(market, signal) {
  const res = await fetch(`${WORKER_BASE}/news/feed?market=${market}`, { signal });
  if (!res.ok) throw new Error('טעינת החדשות נכשלה');
  const data = await res.json().catch(() => null);
  return {
    market: data?.market,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

// The whole-market article list for the news page: crypto, stocks,
// commodities, rates and forex in one feed, each item tagged with `assets`.
// A Worker that predates market=all answers it as crypto; then the stock feed
// is read too and both are merged here, so the page still works while Hosting
// and the Worker are on different versions (PR previews use the production
// Worker).
export async function fetchMarketNews({ signal } = {}) {
  const first = await readFeed('all', signal);
  let items;
  if (first.market === 'all') {
    items = first.items.map((item) => withAssets(item, SOURCE_ASSET.MARKETS));
  } else {
    const stocks = await readFeed('stocks', signal).catch(() => ({ items: [] }));
    const seen = new Set();
    items = [
      ...first.items.map((item) => withAssets(item, SOURCE_ASSET.CRYPTO)),
      ...stocks.items.map((item) => withAssets(item, SOURCE_ASSET.MARKETS)),
    ]
      .filter((item) => {
        if (!item.link || seen.has(item.link)) return false;
        seen.add(item.link);
        return true;
      })
      .sort((a, b) => timeOf(b) - timeOf(a));
  }
  if (!items.length) throw new Error('טעינת החדשות נכשלה');
  return items;
}

async function readDigest(market) {
  const res = await fetch(`${WORKER_BASE}/news/digest?market=${market}`);
  if (!res.ok) throw new Error('טעינת התקציר נכשלה');
  return res.json();
}

function taggedStories(digest, fallbackAsset) {
  return (Array.isArray(digest?.stories) ? digest.stories : []).map((story) => {
    const assets = cleanNewsAssets(story?.assets);
    return { ...story, assets: assets.length ? assets : (fallbackAsset ? [fallbackAsset] : []) };
  });
}

// One AI digest for the whole market. Stories carry `assets` so the page can
// filter them. An older Worker answers market=all with the crypto digest; the
// stock digest is then read too and the two are interleaved.
export async function fetchMarketDigest() {
  const first = await readDigest('all');
  if (first?.market === 'all') return { ...first, stories: taggedStories(first) };
  const stocks = await readDigest('stocks').catch(() => null);
  const crypto = taggedStories(first, 'crypto');
  const equities = taggedStories(stocks, 'stocks');
  const stories = [];
  for (let i = 0; i < Math.max(crypto.length, equities.length); i += 1) {
    if (crypto[i]) stories.push(crypto[i]);
    if (equities[i]) stories.push(equities[i]);
  }
  return {
    market: 'all',
    updatedAt: Math.max(Number(first?.updatedAt) || 0, Number(stocks?.updatedAt) || 0),
    stories,
  };
}

// News -> price attribution, prepared on the cron. Returns
// { updatedAt, findings[], loudest[] }; findings carry a ready Hebrew sentence.
export async function fetchNewsImpact() {
  const res = await fetch(`${WORKER_BASE}/news/impact`);
  if (!res.ok) throw new Error('טעינת ניתוח התנועות נכשלה');
  return res.json();
}

// Normalize a translateNews result. `items` is index-aligned with the request
// (null = keep the English original). `quotaExceeded` means stop: the TradeAI
// quota is spent, the worker did not call the model, and the caller must not
// show an error or fire more batches.
export function unpackNewsTranslations(result) {
  if (Array.isArray(result)) return { items: result, quotaExceeded: false };
  if (result && typeof result === 'object' && result.quotaExceeded) {
    return {
      items: Array.isArray(result.items) ? result.items : null,
      quotaExceeded: true,
    };
  }
  return { items: null, quotaExceeded: false };
}

// Batch-translate feed items to Hebrew. Returns an array aligned to the input
// (null entries = no translation, caller falls back to English), null when the
// call failed for a reason other than quota, or `{ quotaExceeded, items }` when
// the TradeAI quota is spent. Callers keep the original English and stay quiet
// in every non-success case — a spent quota is not an error banner.
export async function translateNews(items) {
  const user = getAuth().currentUser;
  if (!user || !items?.length) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${WORKER_BASE}/news/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ items }),
    });
    const data = await res.json().catch(() => null);
    if (data?.quotaExceeded) {
      return { quotaExceeded: true, items: Array.isArray(data.items) ? data.items : null };
    }
    if (!res.ok) return null;
    return Array.isArray(data?.items) ? data.items : null;
  } catch {
    return null;
  }
}
