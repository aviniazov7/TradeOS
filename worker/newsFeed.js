// Article list for the news page. The browser used to call api.rss2json.com
// directly; that host now answers with a Cloudflare challenge (HTTP 403 HTML),
// so every source failed and the list showed the permanent error state.
// The digest and the "why it moved" panel already pull these RSS feeds from
// the Worker, where they succeed. This module does the same for the full list.
import { decodeHtmlEntities } from '../src/utils/htmlEntities.js';
import { SOURCE_ASSET, classifyNewsAssets, cleanNewsAssets } from '../src/utils/newsAssets.js';

// Feeds the AI digest and the price-attribution fallback already trust.
// Kept as its own list so a richer article-list source set cannot change
// which headlines the digest sends to the model. `asset` says what a source
// covers (src/utils/newsAssets.js): crypto outlets stay crypto, general market
// outlets are classified per headline.
const CRYPTO_FEEDS = [
  { key: 'cointelegraph', label: 'CoinTelegraph', rss: 'https://cointelegraph.com/rss', asset: SOURCE_ASSET.CRYPTO },
  { key: 'coindesk', label: 'CoinDesk', rss: 'https://www.coindesk.com/arc/outboundfeeds/rss/', asset: SOURCE_ASSET.CRYPTO },
  { key: 'decrypt', label: 'Decrypt', rss: 'https://decrypt.co/feed', asset: SOURCE_ASSET.CRYPTO },
  { key: 'theblock', label: 'The Block', rss: 'https://www.theblock.co/rss.xml', asset: SOURCE_ASSET.CRYPTO },
  { key: 'beincrypto', label: 'BeInCrypto', rss: 'https://beincrypto.com/feed/', asset: SOURCE_ASSET.CRYPTO },
  { key: 'cryptoslate', label: 'CryptoSlate', rss: 'https://cryptoslate.com/feed/', asset: SOURCE_ASSET.CRYPTO },
];

const STOCK_FEEDS = [
  { key: 'yahoofinance', label: 'Yahoo Finance', rss: 'https://finance.yahoo.com/news/rssindex', asset: SOURCE_ASSET.MARKETS },
  { key: 'marketwatch', label: 'MarketWatch', rss: 'https://feeds.marketwatch.com/marketwatch/topstories/', asset: SOURCE_ASSET.MARKETS },
  { key: 'cnbc', label: 'CNBC', rss: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', asset: SOURCE_ASSET.MARKETS },
  { key: 'investing', label: 'Investing.com', rss: 'https://www.investing.com/rss/news_25.rss', asset: SOURCE_ASSET.MARKETS },
  { key: 'nasdaq', label: 'Nasdaq', rss: 'https://www.nasdaq.com/feed/rssoutbound?category=Markets', asset: SOURCE_ASSET.MARKETS },
];

// Desks for the asset classes the old two-tab page did not cover. Checked
// 09/12/2026: each returns RSS 2.0 with ~10 items.
const MACRO_FEEDS = [
  { key: 'investing-commodities', label: 'Investing.com', rss: 'https://www.investing.com/rss/news_11.rss', asset: SOURCE_ASSET.COMMODITIES },
  { key: 'investing-forex', label: 'Investing.com', rss: 'https://www.investing.com/rss/news_1.rss', asset: SOURCE_ASSET.FOREX },
  { key: 'investing-economy', label: 'Investing.com', rss: 'https://www.investing.com/rss/news_14.rss', asset: SOURCE_ASSET.ECONOMY },
];

export const NEWS_FEEDS = {
  crypto: CRYPTO_FEEDS,
  stocks: STOCK_FEEDS,
  // One page, one digest: every desk, filtered on the client by asset class.
  all: [...CRYPTO_FEEDS, ...STOCK_FEEDS, ...MACRO_FEEDS],
};

// The on-screen list also includes the two outlets the page showed before the
// rss2json outage. Digest stays on NEWS_FEEDS so its prompt input is unchanged.
const LIST_EXTRAS = {
  crypto: [
    { key: 'bitcoinmagazine', label: 'Bitcoin Magazine', rss: 'https://bitcoinmagazine.com/.rss/full/', asset: SOURCE_ASSET.CRYPTO },
    { key: 'utoday', label: 'U.Today', rss: 'https://u.today/rss', asset: SOURCE_ASSET.CRYPTO },
  ],
};

const CRYPTO_LIST = [
  CRYPTO_FEEDS[0],
  CRYPTO_FEEDS[1],
  CRYPTO_FEEDS[2],
  LIST_EXTRAS.crypto[0],
  CRYPTO_FEEDS[3],
  CRYPTO_FEEDS[4],
  CRYPTO_FEEDS[5],
  LIST_EXTRAS.crypto[1],
];

export const NEWS_LIST_SOURCES = {
  crypto: CRYPTO_LIST,
  stocks: STOCK_FEEDS,
  all: [...CRYPTO_LIST, ...STOCK_FEEDS, ...MACRO_FEEDS],
};

// Every market the routes accept. 'crypto' and 'stocks' stay for the home
// panel and for app builds still cached in a browser.
export const NEWS_MARKETS = ['crypto', 'stocks', 'all'];

// The cron builds one digest for the whole market. The old per-market keys
// expire on their own (2-day TTL); the route then falls back to headlines.
export const DIGEST_MARKETS = ['all'];

export function normalizeNewsMarket(value) {
  return NEWS_MARKETS.includes(value) ? value : 'crypto';
}

const DIGEST_ITEM_LIMIT = 20;
const FEED_ITEM_LIMIT = 30;
const PER_SOURCE_LIMIT = 15;
// 'all' reads 16 desks. A lower cap keeps the payload near the old size.
const ALL_PER_SOURCE_LIMIT = 12;
const FEED_XML_CAP = 1_000_000;
const FRESH_TTL = 180;
const STALE_TTL = 60 * 60;

// Feed links end up as <a href> / <img src> for every user, so a compromised
// feed must not be able to smuggle a javascript: or data: URL through.
const NEWS_LINK_RE = /^https?:\/\//i;

export function rssTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  const text = m[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(text).trim();
}

function openTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}\\b[^>]*>`, 'i'));
  return m ? m[0] : '';
}

function attr(tag, name) {
  if (!tag) return '';
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  if (!m) return '';
  return decodeHtmlEntities(m[2] ?? m[3] ?? '').trim();
}

function httpUrl(value) {
  const url = String(value || '').trim();
  return NEWS_LINK_RE.test(url) ? url : '';
}

function thumbnailFrom(block) {
  const tags = [
    openTag(block, 'media:content'),
    openTag(block, 'media:thumbnail'),
    openTag(block, 'enclosure'),
  ];
  for (const tag of tags) {
    if (!tag) continue;
    const type = attr(tag, 'type');
    const medium = attr(tag, 'medium');
    if (type && !/^image\//i.test(type)) continue;
    if (!type && medium && medium.toLowerCase() !== 'image') continue;
    const url = httpUrl(attr(tag, 'url'));
    if (url) return url;
  }
  return httpUrl(attr(openTag(block, 'img'), 'src'));
}

export function plainDescription(block) {
  const raw = rssTag(block, 'description') || rssTag(block, 'content:encoded') || rssTag(block, 'summary');
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s*The post [\s\S]*$/i, '')
    .replace(/\s*This post [\s\S]*first appeared on[\s\S]*$/i, '')
    .trim()
    .slice(0, 280);
}

// Investing.com writes "2026-12-09 11:48:26" with no zone. It is UTC, but a
// browser parses that shape as local time, so the article showed two hours
// older in Israel. Give it an explicit Z.
const ZONELESS_DATE_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/;

export function normalizePubDate(value) {
  const text = String(value || '').trim();
  const zoneless = text.match(ZONELESS_DATE_RE);
  if (!zoneless) return text;
  const iso = `${zoneless[1]}T${zoneless[2]}Z`;
  return Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString() : text;
}

function pushItem(items, block, source, { atom = false, rich = false } = {}) {
  const title = rssTag(block, 'title');
  let link = '';
  let pubDate = '';
  if (atom) {
    const linkM = block.match(/<link[^>]*href="([^"]+)"/i);
    link = linkM ? linkM[1].replace(/&amp;/g, '&') : '';
    pubDate = rssTag(block, 'published') || rssTag(block, 'updated');
  } else {
    link = rssTag(block, 'link');
    pubDate = rssTag(block, 'pubDate') || rssTag(block, 'dc:date');
  }
  if (!title || !NEWS_LINK_RE.test(link)) return;
  const item = {
    title,
    link,
    pubDate: normalizePubDate(pubDate),
    sourceKey: source.key,
    sourceLabel: source.label,
  };
  if (rich) {
    item.description = plainDescription(block);
    item.thumbnail = thumbnailFrom(block);
    item.author = (rssTag(block, 'dc:creator') || rssTag(block, 'author')).slice(0, 80);
  }
  item.assets = classifyNewsAssets(`${title} ${item.description || ''}`, source.asset);
  items.push(item);
}

function parseBlocks(xml, source, { limit, rich }) {
  const items = [];
  const rssBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of rssBlocks.slice(0, limit)) pushItem(items, block, source, { rich });
  if (items.length) return items;
  // Atom fallback (<entry> + <link href="..."/>) so a feed that switches
  // format degrades gracefully instead of vanishing.
  const atomBlocks = xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
  for (const block of atomBlocks.slice(0, limit)) pushItem(items, block, source, { atom: true, rich });
  return items;
}

// Digest shape: title, link, pubDate, source. Limit stays 20 so the model
// input does not grow just because the article list reads more of the feed.
export function parseRssItems(xml, source) {
  return parseBlocks(String(xml || ''), source, { limit: DIGEST_ITEM_LIMIT, rich: false });
}

export function parseFeedArticles(xml, source) {
  return parseBlocks(String(xml || ''), source, { limit: FEED_ITEM_LIMIT, rich: true });
}

function timeOf(item) {
  const t = Date.parse(item?.pubDate);
  return Number.isFinite(t) ? t : -Infinity;
}

// Keep each outlet in the mix (a prolific feed must not crowd the others out),
// then order the combined list newest-first. The same URL keeps its newest copy.
export function mergeNewsArticles(groups, perSource = PER_SOURCE_LIMIT) {
  const capped = groups.map((group) => (
    [...group].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, perSource)
  ));
  const seen = new Set();
  const items = [];
  for (const item of capped.flat().sort((a, b) => timeOf(b) - timeOf(a))) {
    if (!item?.link || seen.has(item.link)) continue;
    seen.add(item.link);
    items.push(item);
  }
  return items;
}

// ---- Digest input ----------------------------------------------------------
const NEWS_MAX_HEADLINES = 60;   // cap what the digest sends to the model
// Per desk, before the newest-60 cut. Crypto outlets publish far more often
// than the rates or forex desks, so without this they filled the whole input.
const NEWS_MAX_PER_SOURCE = 5;

// Newest few from each desk, then the newest NEWS_MAX_HEADLINES overall.
export function pickDigestHeadlines(groups, { cutoff, perSource = NEWS_MAX_PER_SOURCE, max = NEWS_MAX_HEADLINES } = {}) {
  const time = (it) => Date.parse(it.pubDate) || 0;
  return groups
    .flatMap((items) => items
      .filter((it) => {
        const t = Date.parse(it.pubDate);
        return !Number.isFinite(t) || t >= cutoff; // keep items with unparseable dates
      })
      .sort((a, b) => time(b) - time(a))
      .slice(0, perSource))
    .sort((a, b) => time(b) - time(a))
    .slice(0, max);
}

// A story covers every asset class its source headlines were tagged with.
// Derived from the feeds, not from the model, so the filter cannot be steered
// by a hallucinated tag.
export function storyAssets(headlines, ids) {
  return cleanNewsAssets(ids.flatMap((i) => headlines[i]?.assets || []));
}

const inflight = new Map();

export function resetNewsFeedGate() {
  inflight.clear();
}

export async function collectNewsFeed(market, fetchImpl = fetch) {
  const sources = NEWS_LIST_SOURCES[market] || [];
  const results = await Promise.allSettled(sources.map(async (source) => {
    const r = await fetchImpl(source.rss, {
      headers: {
        'User-Agent': 'Mozilla/5.0 TradeOS',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(8000),
      cf: { cacheTtl: 120, cacheEverything: true },
    });
    if (!r.ok) throw new Error(`${source.key} ${r.status}`);
    const xml = (await r.text()).slice(0, FEED_XML_CAP);
    return parseFeedArticles(xml, source);
  }));
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length) {
    console.error('news feed sources failed:', failed.map((r) => String(r.reason?.message || r.reason)).join('; '));
  }
  const items = mergeNewsArticles(
    results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
    market === 'all' ? ALL_PER_SOURCE_LIMIT : PER_SOURCE_LIMIT,
  );
  return { market, updatedAt: Date.now(), items };
}

function loadMarket(market, fetchImpl) {
  const pending = inflight.get(market);
  if (pending) return pending;
  const job = collectNewsFeed(market, fetchImpl).finally(() => {
    if (inflight.get(market) === job) inflight.delete(market);
  });
  inflight.set(market, job);
  return job;
}

function freshKey(market) {
  return new Request(`https://cache.tradeos.internal/news/feed?market=${market}&v=1`);
}
function staleKey(market) {
  return new Request(`https://cache.tradeos.internal/news/feed-stale?market=${market}&v=1`);
}

async function readCache(cache, key) {
  if (!cache) return null;
  try {
    const hit = await cache.match(key);
    if (!hit) return null;
    const data = await hit.json();
    if (!data || !Array.isArray(data.items) || data.items.length === 0) return null;
    return data;
  } catch {
    return null;
  }
}

async function writeCache(cache, key, payload, maxAge) {
  if (!cache) return;
  try {
    await cache.put(key, new Response(JSON.stringify(payload), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${maxAge}`,
      },
    }));
  } catch { /* cache put is best-effort */ }
}

function feedResponse(body, cors, extra, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json',
      ...extra,
    },
  });
}

export async function handleNewsFeed(requestUrl, cors, opts = {}) {
  const market = normalizeNewsMarket(new URL(requestUrl).searchParams.get('market'));
  const fetchImpl = opts.fetchImpl || fetch;
  const cache = opts.cache;
  const fresh = await readCache(cache, freshKey(market));
  if (fresh) {
    return feedResponse(fresh, cors, { 'X-Cache': 'HIT', 'Cache-Control': `public, max-age=${FRESH_TTL}` });
  }

  let payload = null;
  try {
    payload = await loadMarket(market, fetchImpl);
  } catch (err) {
    console.error('news feed failed:', err);
  }

  if (payload?.items?.length) {
    await writeCache(cache, freshKey(market), payload, FRESH_TTL);
    await writeCache(cache, staleKey(market), payload, STALE_TTL);
    return feedResponse(payload, cors, { 'X-Cache': 'MISS', 'Cache-Control': `public, max-age=${FRESH_TTL}` });
  }

  const stale = await readCache(cache, staleKey(market));
  if (stale) {
    return feedResponse(stale, cors, { 'X-Cache': 'STALE', 'Cache-Control': 'public, max-age=60' });
  }

  return feedResponse(
    { error: 'upstream' },
    cors,
    { 'Cache-Control': 'no-store', 'X-Cache': 'MISS' },
    502,
  );
}
