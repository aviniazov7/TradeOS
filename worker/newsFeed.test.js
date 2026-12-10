import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import {
  DIGEST_MARKETS,
  NEWS_FEEDS,
  NEWS_LIST_SOURCES,
  normalizeNewsMarket,
  normalizePubDate,
  pickDigestHeadlines,
  storyAssets,
  handleNewsFeed,
  mergeNewsArticles,
  parseFeedArticles,
  parseRssItems,
  resetNewsFeedGate,
} from './newsFeed.js';

const cors = { 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' };
const SOURCE = { key: 'cointelegraph', label: 'CoinTelegraph', rss: 'https://cointelegraph.com/rss', asset: 'crypto' };
const FEED_URL = 'https://trade-os.example/news/feed?market=crypto';

const RSS = `<?xml version="1.0"?><rss><channel>
<item>
  <title><![CDATA[ECB official sees digital euro]]></title>
  <link><![CDATA[https://cointelegraph.com/news/ecb?utm_source=rss_feed&utm_medium=rss]]></link>
  <pubDate>Sun, 25 Oct 2026 15:11:00 +0000</pubDate>
  <description><![CDATA[<p><img src="https://images.example/ecb.jpg" alt="ECB official sees digital euro"></p><p>Piero Cipollone said the bloc is on track.</p><p>The post ECB official appeared first on CoinTelegraph.</p>]]></description>
  <dc:creator><![CDATA[Cointelegraph by Robert Lakin]]></dc:creator>
  <enclosure url="https://images.example/ecb.jpg" length="10" type="image/jpeg"/>
</item>
<item>
  <title>Skip me</title>
  <link>javascript:alert(1)</link>
  <pubDate>Sun, 25 Oct 2026 16:00:00 +0000</pubDate>
  <enclosure url="javascript:alert(1)" type="image/jpeg"/>
</item>
<item>
  <title>Pump.fun&#8217;s gap</title>
  <link>https://cryptoslate.com/pump</link>
  <pubDate>Sun, 25 Oct 2026 14:00:00 +0000</pubDate>
  <description>Plain summary</description>
  <media:content url="https://cryptoslate.com/a.webp?fm=jpg&amp;w=800" type="image/*" medium="image"/>
  <enclosure url="https://cryptoslate.com/audio.mp3" type="audio/mpeg"/>
</item>
</channel></rss>`;

function memoryCache() {
  const store = new Map();
  return {
    store,
    async match(req) {
      const saved = store.get(req.url);
      if (!saved) return undefined;
      return new Response(saved.body, { status: saved.status, headers: saved.headers });
    },
    async put(req, res) {
      store.set(req.url, {
        body: await res.text(),
        status: res.status,
        headers: Object.fromEntries(res.headers.entries()),
      });
    },
  };
}

describe('parseRssItems / parseFeedArticles', () => {
  it('keeps the digest shape and drops non-http links', () => {
    const items = parseRssItems(RSS, SOURCE);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: 'ECB official sees digital euro',
      link: 'https://cointelegraph.com/news/ecb?utm_source=rss_feed&utm_medium=rss',
      pubDate: 'Sun, 25 Oct 2026 15:11:00 +0000',
      sourceKey: 'cointelegraph',
      sourceLabel: 'CoinTelegraph',
      assets: ['crypto'],
    });
    expect(items[1].title).toBe('Pump.fun’s gap');
    expect(items.some((item) => item.link.startsWith('javascript:'))).toBe(false);
  });

  it('reads a summary and an image, and ignores a challenge page', () => {
    const [first, second] = parseFeedArticles(RSS, SOURCE);
    expect(first.description).toBe('Piero Cipollone said the bloc is on track.');
    expect(first.thumbnail).toBe('https://images.example/ecb.jpg');
    expect(first.author).toBe('Cointelegraph by Robert Lakin');
    expect(second.thumbnail).toBe('https://cryptoslate.com/a.webp?fm=jpg&w=800');
    expect(parseFeedArticles('<html><title>Just a moment...</title></html>', SOURCE)).toEqual([]);
  });

  it('caps the digest at 20 items and falls back to Atom links', () => {
    const items = Array.from({ length: 25 }, (_, i) => (
      `<item><title>T${i}</title><link>https://ex.com/${i}</link><pubDate>Sun, 25 Oct 2026 15:11:00 +0000</pubDate></item>`
    )).join('');
    expect(parseRssItems(`<rss><channel>${items}</channel></rss>`, SOURCE)).toHaveLength(20);
    const atom = `<feed><entry><title>Atom story</title><link href="https://example.com/a?x=1&amp;y=2"/><published>2026-10-25T12:00:00Z</published></entry></feed>`;
    expect(parseRssItems(atom, SOURCE)).toEqual([{
      title: 'Atom story',
      link: 'https://example.com/a?x=1&y=2',
      pubDate: '2026-10-25T12:00:00Z',
      sourceKey: 'cointelegraph',
      assets: ['crypto'],
      sourceLabel: 'CoinTelegraph',
    }]);
  });
});

describe('mergeNewsArticles', () => {
  it('keeps each outlet and orders newest first', () => {
    const merged = mergeNewsArticles([
      [
        { title: 'old', link: 'https://a.example/1', pubDate: 'Sun, 25 Oct 2026 10:00:00 +0000' },
        { title: 'dup', link: 'https://a.example/2', pubDate: 'Sun, 25 Oct 2026 12:00:00 +0000' },
      ],
      [
        { title: 'new', link: 'https://b.example/1', pubDate: 'Sun, 25 Oct 2026 16:00:00 +0000' },
        { title: 'dup later', link: 'https://a.example/2', pubDate: 'Sun, 25 Oct 2026 15:00:00 +0000' },
      ],
    ]);
    expect(merged.map((item) => item.link)).toEqual([
      'https://b.example/1',
      'https://a.example/2',
      'https://a.example/1',
    ]);
    expect(merged[1].title).toBe('dup later');
  });
});

describe('handleNewsFeed', () => {
  beforeEach(() => resetNewsFeedGate());

  it('serves parsed RSS, caches it, and does not call rss2json', async () => {
    const fetchImpl = vi.fn(async () => new Response(RSS, { status: 200 }));
    const cache = memoryCache();
    const first = await handleNewsFeed(FEED_URL, cors, { fetchImpl, cache });
    const second = await handleNewsFeed(FEED_URL, cors, { fetchImpl, cache });
    expect(first.status).toBe(200);
    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(first.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const body = await first.json();
    expect(body.market).toBe('crypto');
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items[0].link).toMatch(/^https:\/\//);
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(await second.json()).toEqual(body);
    expect(fetchImpl).toHaveBeenCalledTimes(NEWS_LIST_SOURCES.crypto.length);
    for (const [url] of fetchImpl.mock.calls) {
      expect(String(url)).not.toContain('rss2json');
    }
  });

  it('returns 502 when every source fails, and serves the last good copy after that', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => new Response(RSS, { status: 200 }));
    const cache = memoryCache();
    await handleNewsFeed(FEED_URL, cors, { fetchImpl, cache });
    const freshUrl = [...cache.store.keys()].find((key) => key.includes('/news/feed?'));
    cache.store.delete(freshUrl);

    fetchImpl.mockImplementation(async () => new Response('Just a moment...', { status: 403 }));
    const again = await handleNewsFeed(FEED_URL, cors, { fetchImpl, cache });
    expect(again.status).toBe(200);
    expect(again.headers.get('X-Cache')).toBe('STALE');
    expect((await again.json()).items.length).toBeGreaterThan(0);

    cache.store.clear();
    resetNewsFeedGate();
    const down = await handleNewsFeed(FEED_URL, cors, { fetchImpl, cache });
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: 'upstream' });
    spy.mockRestore();
  });

  it('shares one upstream wave across parallel requests', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const fetchImpl = vi.fn(async () => {
      await gate;
      return new Response(RSS, { status: 200 });
    });
    const cache = memoryCache();
    const pending = Promise.all([
      handleNewsFeed(FEED_URL, cors, { fetchImpl, cache }),
      handleNewsFeed(FEED_URL, cors, { fetchImpl, cache }),
    ]);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    expect(fetchImpl).toHaveBeenCalledTimes(NEWS_LIST_SOURCES.crypto.length);
    release();
    const [a, b] = await pending;
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(NEWS_LIST_SOURCES.crypto.length);
  });

  it('routes GET /news/feed on the worker', async () => {
    const fetchMock = vi.fn(async () => new Response(RSS, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await worker.fetch(new Request(FEED_URL, {
        headers: { Origin: 'https://tradeoslive.web.app' },
      }), {});
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await res.json();
      expect(body.items.length).toBeGreaterThan(0);
      expect(body.items.every((item) => item.link.startsWith('https://'))).toBe(true);
      expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('rss2json'))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// ---- Whole-market feed -------------------------------------------------------

const INVESTING_RSS = `<?xml version="1.0"?><rss><channel>
<item>
  <enclosure url="https://content-media.investing.com/a.jpg" length="1" type="image/jpeg"/>
  <title>Gold prices inch higher as investors await Fed decision</title>
  <pubDate>2026-12-09 11:48:26</pubDate>
  <author>Reuters</author>
  <link>https://www.investing.com/news/commodities-news/gold-1</link>
</item>
</channel></rss>`;

describe('whole-market feed', () => {
  beforeEach(() => resetNewsFeedGate());

  it('reads every desk for market=all and tags each item with its asset classes', async () => {
    const fetchImpl = vi.fn(async (url) => new Response(
      String(url).includes('investing.com/rss/news_11') ? INVESTING_RSS : RSS,
      { status: 200 },
    ));
    const res = await handleNewsFeed('https://trade-os.example/news/feed?market=all', cors, { fetchImpl, cache: memoryCache() });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.market).toBe('all');
    expect(fetchImpl).toHaveBeenCalledTimes(NEWS_LIST_SOURCES.all.length);
    const urls = fetchImpl.mock.calls.map(([url]) => String(url));
    for (const desk of ['news_11', 'news_1.rss', 'news_14', 'news_25', 'cointelegraph', 'marketwatch']) {
      expect(urls.some((url) => url.includes(desk))).toBe(true);
    }
    const gold = body.items.find((item) => item.link.endsWith('/gold-1'));
    expect(gold.assets).toEqual(['commodities', 'bonds']);
    expect(gold.pubDate).toBe('2026-12-09T11:48:26.000Z');
    // The same article read from a crypto outlet stays crypto.
    const ecb = body.items.find((item) => item.sourceKey === 'cointelegraph');
    expect(ecb.assets).toEqual(['crypto']);
    expect(body.items.every((item) => Array.isArray(item.assets) && item.assets.length > 0)).toBe(true);
  });

  it('keeps market=crypto and market=stocks on their own desks, and treats junk as crypto', async () => {
    const fetchImpl = vi.fn(async () => new Response(RSS, { status: 200 }));
    const stocks = await handleNewsFeed('https://trade-os.example/news/feed?market=stocks', cors, { fetchImpl, cache: memoryCache() });
    expect((await stocks.json()).market).toBe('stocks');
    expect(fetchImpl).toHaveBeenCalledTimes(NEWS_LIST_SOURCES.stocks.length);
    resetNewsFeedGate();
    const junk = await handleNewsFeed('https://trade-os.example/news/feed?market=<script>', cors, { fetchImpl, cache: memoryCache() });
    expect((await junk.json()).market).toBe('crypto');
    expect(normalizeNewsMarket('all')).toBe('all');
    expect(normalizeNewsMarket('__proto__')).toBe('crypto');
  });

  it('builds one digest for the whole market from every desk', () => {
    expect(DIGEST_MARKETS).toEqual(['all']);
    const keys = NEWS_FEEDS.all.map((source) => source.key);
    expect(keys).toEqual(expect.arrayContaining([
      ...NEWS_FEEDS.crypto.map((source) => source.key),
      ...NEWS_FEEDS.stocks.map((source) => source.key),
      'investing-commodities', 'investing-forex', 'investing-economy',
    ]));
    expect(NEWS_FEEDS.all.every((source) => source.asset)).toBe(true);
  });
});

describe('normalizePubDate', () => {
  it('reads a zone-less timestamp as UTC and leaves RFC dates alone', () => {
    expect(normalizePubDate('2026-12-09 11:48:26')).toBe('2026-12-09T11:48:26.000Z');
    expect(normalizePubDate('2026-12-09T11:48')).toBe('2026-12-09T11:48:00.000Z');
    expect(normalizePubDate('Sun, 25 Oct 2026 15:11:00 +0000')).toBe('Sun, 25 Oct 2026 15:11:00 +0000');
    expect(normalizePubDate('2026-13-45 99:99:99')).toBe('2026-13-45 99:99:99');
    expect(normalizePubDate('')).toBe('');
  });
});

describe('digest input', () => {
  const at = (hoursAgo) => new Date(Date.UTC(2026, 11, 9, 12) - hoursAgo * 3600_000).toISOString();
  const cutoff = Date.UTC(2026, 11, 8, 12);

  it('takes the newest few per desk so a busy crypto outlet cannot fill the input', () => {
    const crypto = Array.from({ length: 20 }, (_, i) => ({ title: `c${i}`, pubDate: at(i * 0.1), sourceKey: 'cointelegraph' }));
    const forex = [{ title: 'fx', pubDate: at(5), sourceKey: 'investing-forex' }];
    const old = [{ title: 'old', pubDate: at(30), sourceKey: 'nasdaq' }];
    const picked = pickDigestHeadlines([crypto, forex, old], { cutoff, perSource: 5, max: 60 });
    expect(picked.map((h) => h.title)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'fx']);
  });

  it('keeps undated items and stops at the overall cap', () => {
    const group = [{ title: 'undated', pubDate: 'n/a' }, { title: 'new', pubDate: at(1) }];
    expect(pickDigestHeadlines([group], { cutoff }).map((h) => h.title)).toEqual(['new', 'undated']);
    const many = Array.from({ length: 10 }, (_, g) => [{ title: `g${g}`, pubDate: at(g) }]);
    expect(pickDigestHeadlines(many, { cutoff, max: 3 }).map((h) => h.title)).toEqual(['g0', 'g1', 'g2']);
  });

  it('derives a story\'s asset classes from its source headlines', () => {
    const headlines = [
      { assets: ['crypto'] },
      { assets: ['forex', 'bonds'] },
      { assets: ['not-an-asset'] },
    ];
    expect(storyAssets(headlines, [1, 0])).toEqual(['crypto', 'bonds', 'forex']);
    expect(storyAssets(headlines, [2, 9])).toEqual([]);
  });
});

describe('GET /news/digest', () => {
  it('serves the whole-market digest for market=all and falls back to tagged headlines', async () => {
    const cache = memoryCache();
    vi.stubGlobal('caches', { default: { ...cache, delete: async () => true } });
    const digest = { market: 'all', updatedAt: 1, stories: [{ headline: 'זהב עולה', why: 'למה', impact: 'high', category: 'סחורות', assets: ['commodities'], sources: [] }] };
    const kv = new Map([['news:digest:all', JSON.stringify(digest)]]);
    const env = {
      ALERTS_KV: {
        get: async (key, type) => {
          const value = kv.get(key);
          if (value == null) return null;
          return type === 'json' ? JSON.parse(value) : value;
        },
        put: async (key, value) => { kv.set(key, value); },
      },
    };
    try {
      const res = await worker.fetch(new Request('https://trade-os.example/news/digest?market=all'), env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(digest);

      // Cold key (staging): headlines from the feed, still tagged for the filter.
      kv.clear();
      resetNewsFeedGate();
      vi.stubGlobal('fetch', vi.fn(async (url) => new Response(
        String(url).includes('investing.com/rss/news_11') ? INVESTING_RSS : RSS,
        { status: 200 },
      )));
      vi.stubGlobal('caches', { default: { ...memoryCache(), delete: async () => true } });
      const cold = await worker.fetch(new Request('https://trade-os.example/news/digest?market=all'), env);
      expect(cold.status).toBe(200);
      const body = await cold.json();
      expect(body.market).toBe('all');
      expect(body.source).toBe('headlines');
      expect(body.stories.length).toBeGreaterThan(0);
      expect(body.stories.every((story) => Array.isArray(story.assets) && story.assets.length > 0)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
