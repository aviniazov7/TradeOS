import { afterEach, describe, expect, it, vi } from 'vitest';

const authState = { currentUser: null };
vi.mock('firebase/auth', () => ({ getAuth: () => authState }));

import { fetchMarketDigest, fetchMarketNews, fetchNewsFeed, translateNews, unpackNewsTranslations } from './newsService';

afterEach(() => {
  authState.currentUser = null;
  vi.unstubAllGlobals();
});

describe('fetchNewsFeed', () => {
  it('loads the article list from the worker', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      items: [{ title: 'ECB', link: 'https://cointelegraph.com/news/ecb' }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const items = await fetchNewsFeed('crypto');
    expect(items).toHaveLength(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://trade-os.tradeos.workers.dev/news/feed?market=crypto');
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('rss2json');
  });

  it('throws when the worker is down or returns no articles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'upstream' }), { status: 502 })));
    await expect(fetchNewsFeed('stocks')).rejects.toThrow(/חדשות/);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 })));
    await expect(fetchNewsFeed('crypto')).rejects.toThrow(/חדשות/);
  });
});

const BASE = 'https://trade-os.tradeos.workers.dev';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

describe('fetchMarketNews', () => {
  it('reads market=all and keeps the worker\'s asset tags', async () => {
    const fetchMock = vi.fn(async () => json({
      market: 'all',
      items: [
        { title: 'Gold at a record', link: 'https://investing.com/g', assets: ['commodities', 'junk'] },
        { title: 'Untagged dollar story', link: 'https://investing.com/d' },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const items = await fetchMarketNews();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${BASE}/news/feed?market=all`);
    expect(items.map((item) => item.assets)).toEqual([['commodities'], ['forex']]);
  });

  it('merges the crypto and stock lists when the worker predates market=all', async () => {
    const fetchMock = vi.fn(async (url) => (String(url).endsWith('market=all')
      ? json({ market: 'crypto', items: [
        { title: 'Fed hike hits bitcoin', link: 'https://coindesk.com/a', pubDate: '2026-12-09T10:00:00Z' },
        { title: 'Shared story', link: 'https://shared.example/x', pubDate: '2026-12-09T08:00:00Z' },
      ] })
      : json({ market: 'stocks', items: [
        { title: 'Oil jumps on supply fears', link: 'https://cnbc.com/b', pubDate: '2026-12-09T11:00:00Z' },
        { title: 'Shared story', link: 'https://shared.example/x', pubDate: '2026-12-09T08:00:00Z' },
      ] })));
    vi.stubGlobal('fetch', fetchMock);
    const items = await fetchMarketNews();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `${BASE}/news/feed?market=all`,
      `${BASE}/news/feed?market=stocks`,
    ]);
    expect(items.map((item) => [item.link, item.assets])).toEqual([
      ['https://cnbc.com/b', ['commodities']],
      ['https://coindesk.com/a', ['crypto']],
      ['https://shared.example/x', ['crypto']],
    ]);
  });

  it('throws when nothing came back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ market: 'all', items: [] })));
    await expect(fetchMarketNews()).rejects.toThrow(/חדשות/);
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'upstream' }, 502)));
    await expect(fetchMarketNews()).rejects.toThrow(/חדשות/);
  });
});

describe('fetchMarketDigest', () => {
  it('reads the whole-market digest with its story tags', async () => {
    const fetchMock = vi.fn(async () => json({
      market: 'all',
      updatedAt: 5,
      stories: [{ headline: 'זהב', assets: ['commodities'] }, { headline: 'ללא תג' }],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const digest = await fetchMarketDigest();
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${BASE}/news/digest?market=all`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(digest.stories.map((story) => story.assets)).toEqual([['commodities'], []]);
  });

  it('interleaves the crypto and stock digests from an older worker', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).endsWith('market=all')
      ? json({ market: 'crypto', updatedAt: 10, stories: [{ headline: 'c1' }, { headline: 'c2' }] })
      : json({ market: 'stocks', updatedAt: 20, stories: [{ headline: 's1' }] }))));
    const digest = await fetchMarketDigest();
    expect(digest.market).toBe('all');
    expect(digest.updatedAt).toBe(20);
    expect(digest.stories.map((story) => [story.headline, story.assets])).toEqual([
      ['c1', ['crypto']],
      ['s1', ['stocks']],
      ['c2', ['crypto']],
    ]);
  });

  it('keeps the crypto stories when the stock digest fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).endsWith('market=all')
      ? json({ market: 'crypto', updatedAt: 10, stories: [{ headline: 'c1' }] })
      : json({ error: 'digest unavailable' }, 503))));
    const digest = await fetchMarketDigest();
    expect(digest.stories.map((story) => story.headline)).toEqual(['c1']);
  });
});

describe('translateNews quota', () => {
  it('unpacks a spent quota as a quiet stop, including any cached rows', () => {
    expect(unpackNewsTranslations(null)).toEqual({ items: null, quotaExceeded: false });
    expect(unpackNewsTranslations([{ title: 'ביטקוין', desc: '' }])).toEqual({
      items: [{ title: 'ביטקוין', desc: '' }],
      quotaExceeded: false,
    });
    expect(unpackNewsTranslations({
      quotaExceeded: true,
      items: [null, { title: 'שמור', desc: '' }],
    })).toEqual({
      items: [null, { title: 'שמור', desc: '' }],
      quotaExceeded: true,
    });
  });

  it('returns the quota flag instead of throwing when the worker refuses the model call', async () => {
    authState.currentUser = { getIdToken: async () => 'token' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: 'הגעת למכסה היומית (20 בקשות).',
      quotaExceeded: true,
      items: [null],
    }), { status: 429, headers: { 'Content-Type': 'application/json' } })));
    const res = await translateNews([{ title: 'Bitcoin rises', desc: '' }]);
    expect(unpackNewsTranslations(res)).toEqual({ items: [null], quotaExceeded: true });
  });
});
