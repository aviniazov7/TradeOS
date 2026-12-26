// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';

const news = vi.hoisted(() => ({
  fetchMarketNews: vi.fn(),
  fetchMarketDigest: vi.fn(),
  translateNews: vi.fn(async () => null),
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-a' }, loading: false }),
}));

vi.mock('../../services/newsService', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, ...news };
});

vi.mock('./WhyItMoved', () => ({
  default: () => <div data-testid="why-it-moved" />,
}));

vi.mock('../../services/pushService', () => ({
  pushSupported: () => false,
  subscribeToPush: vi.fn(),
  getNotifySchedule: vi.fn(async () => null),
  saveNotifySchedule: vi.fn(async (s) => s),
}));

vi.mock('../../services/firestoreService', () => ({
  setUserSetting: vi.fn(),
}));

import NewsPage from './NewsPage';
import { refreshData } from '../../utils/pageRefresh';

const now = () => new Date().toISOString();

// Synthetic feed: one article per class, one rates+forex crossover.
const ARTICLES = () => [
  { title: 'Bitcoin ETF inflows climb', link: 'https://coindesk.example/btc', pubDate: now(), sourceKey: 'coindesk', sourceLabel: 'CoinDesk', assets: ['crypto'] },
  { title: 'Nvidia earnings beat estimates', link: 'https://cnbc.example/nvda', pubDate: now(), sourceKey: 'cnbc', sourceLabel: 'CNBC', assets: ['stocks'] },
  { title: 'Gold prices hit a record', link: 'https://investing.example/gold', pubDate: now(), sourceKey: 'investing-commodities', sourceLabel: 'Investing.com', assets: ['commodities'] },
  { title: 'Treasury yields rise before the Fed', link: 'https://investing.example/yields', pubDate: now(), sourceKey: 'investing-economy', sourceLabel: 'Investing.com', assets: ['bonds', 'forex'] },
];

const DIGEST = {
  market: 'all',
  updatedAt: Date.now(),
  stories: [
    { headline: 'זרם כסף לקרנות ביטקוין', why: 'ביקוש מוסדי', impact: 'high', category: 'קריפטו', assets: ['crypto'], sources: [{ label: 'CoinDesk', link: 'https://coindesk.example/btc', title: 'Bitcoin ETF inflows climb' }] },
    { headline: 'הזהב בשיא', why: 'מקלט', impact: 'medium', category: 'סחורות', assets: ['commodities'], sources: [{ label: 'Investing.com', link: 'https://investing.example/gold', title: 'Gold prices hit a record' }] },
  ],
};

let container;
let root;

function LocationProbe() {
  const { search } = useLocation();
  return <output data-testid="location-search">{search}</output>;
}

const currentSearch = () => container.querySelector('[data-testid="location-search"]').textContent;

async function renderAt(entry) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <NewsPage />
        <LocationProbe />
      </MemoryRouter>,
    );
  });
  // Let the feed and digest promises settle.
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

const chip = (key) => container.querySelector(`[data-testid="news-asset-filter"] [data-asset="${key}"]`);
const articleTitles = () => [...container.querySelectorAll('a[href^="https://"] h3')].map((h) => h.textContent);

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  localStorage.clear();
  news.fetchMarketNews.mockResolvedValue(ARTICLES());
  news.fetchMarketDigest.mockResolvedValue(DIGEST);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

describe('NewsPage whole-market feed', () => {
  it('shows one feed for the whole market with an asset filter instead of crypto/stock tabs', async () => {
    await renderAt('/news');
    const tabs = [...container.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(tabs).toContain('חדשות שוק');
    expect(tabs).toContain('יומן כלכלי');
    expect(tabs).not.toContain('קריפטו');

    expect(news.fetchMarketNews).toHaveBeenCalledTimes(1);
    expect(news.fetchMarketDigest).toHaveBeenCalledTimes(1);
    expect(chip('all').getAttribute('aria-checked')).toBe('true');
    expect(chip('all').textContent).toContain('4');
    expect(chip('bonds').textContent).toContain('1');
    expect(chip('forex').textContent).toContain('1');
    expect(articleTitles()).toHaveLength(4);
    expect([...container.querySelectorAll('[data-testid="article-asset"]')].map((b) => b.textContent))
      .toEqual(expect.arrayContaining(['קריפטו', 'מניות', 'זהב וסחורות', 'אג"ח וריבית']));
    expect(container.querySelector('[data-testid="why-it-moved"]')).not.toBeNull();
    expect(container.textContent).toContain('זרם כסף לקרנות ביטקוין');
    expect(container.textContent).toContain('הזהב בשיא');
  });

  it('keeps the list on the screen while it loads again, and when the next one does not come', async () => {
    await renderAt('/news');
    const kept = container.querySelector('a[href="https://cnbc.example/nvda"]');
    let answer;
    news.fetchMarketNews.mockImplementation(() => new Promise((done) => { answer = done; }));
    let refresh;
    await act(async () => { refresh = refreshData(); });
    expect(news.fetchMarketNews).toHaveBeenCalledTimes(2);
    expect(news.fetchMarketDigest).toHaveBeenCalledTimes(2);
    expect(articleTitles()).toHaveLength(4);
    expect(container.querySelector('.animate-pulse')).toBeNull();

    const fresh = { title: 'Ether rises', link: 'https://coindesk.example/eth', pubDate: new Date(Date.now() + 1000).toISOString(), sourceKey: 'coindesk', sourceLabel: 'CoinDesk', assets: ['crypto'] };
    await act(async () => { answer([fresh, ...ARTICLES()]); await refresh; });
    expect(articleTitles()).toHaveLength(5);
    expect(articleTitles()[0]).toBe('Ether rises');
    // An article that was there is not drawn again from the start.
    expect(container.querySelector('a[href="https://cnbc.example/nvda"]')).toBe(kept);

    news.fetchMarketNews.mockRejectedValue(new Error('offline'));
    news.fetchMarketDigest.mockRejectedValue(new Error('offline'));
    await act(async () => { await refreshData(); });
    expect(articleTitles()).toHaveLength(5);
    expect(container.textContent).toContain('הזהב בשיא');
    expect(container.textContent).not.toContain('לא הצלחנו לטעון חדשות');
  });

  it('offers to try again when there is no list at all', async () => {
    news.fetchMarketNews.mockRejectedValue(new Error('offline'));
    await renderAt('/news');
    expect(container.textContent).toContain('לא הצלחנו לטעון חדשות');
    news.fetchMarketNews.mockResolvedValue(ARTICLES());
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'נסה שוב').click(); });
    expect(articleTitles()).toHaveLength(4);
    expect(container.textContent).not.toContain('לא הצלחנו לטעון חדשות');
  });

  it('narrows the articles and the AI brief to the chosen asset, in the URL, without refetching', async () => {
    await renderAt('/news');
    await act(async () => { chip('commodities').click(); });
    expect(currentSearch()).toBe('?asset=commodities');
    expect(chip('commodities').getAttribute('aria-checked')).toBe('true');
    expect(articleTitles()).toEqual(['Gold prices hit a record']);
    expect(container.textContent).toContain('הזהב בשיא');
    expect(container.textContent).not.toContain('זרם כסף לקרנות ביטקוין');
    // Crypto-only price attribution and the per-article badge go away.
    expect(container.querySelector('[data-testid="why-it-moved"]')).toBeNull();
    expect(container.querySelector('[data-testid="article-asset"]')).toBeNull();
    expect(news.fetchMarketNews).toHaveBeenCalledTimes(1);
    expect(news.fetchMarketDigest).toHaveBeenCalledTimes(1);

    // A crossover article shows under each of its classes.
    await act(async () => { chip('forex').click(); });
    expect(articleTitles()).toEqual(['Treasury yields rise before the Fed']);
    expect(container.textContent).toContain('אין כרגע סיפור מרכזי במט"ח');

    await act(async () => { chip('all').click(); });
    expect(currentSearch()).toBe('');
    expect(articleTitles()).toHaveLength(4);
  });

  it('opens an old ?tab=stocks link as the feed filtered to stocks', async () => {
    await renderAt('/news?tab=stocks');
    expect(chip('stocks').getAttribute('aria-checked')).toBe('true');
    expect(articleTitles()).toEqual(['Nvidia earnings beat estimates']);
    expect(container.querySelector('[data-testid="why-it-moved"]')).toBeNull();
    await act(async () => { chip('crypto').click(); });
    expect(currentSearch()).toBe('?asset=crypto');
    expect(container.querySelector('[data-testid="why-it-moved"]')).not.toBeNull();
  });

  it('disables a class with no articles', async () => {
    news.fetchMarketNews.mockResolvedValue(ARTICLES().filter((a) => !a.assets.includes('forex')));
    await renderAt('/news');
    expect(chip('forex').disabled).toBe(true);
    expect(chip('crypto').disabled).toBe(false);
    expect(chip('all').disabled).toBe(false);
  });
});
