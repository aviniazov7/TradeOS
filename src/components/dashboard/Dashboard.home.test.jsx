// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { LazyMotion, domAnimation } from 'framer-motion';
import { fetchGlobalMarket } from '../../services/globalMarket';
import { fetchNewsFeed } from '../../services/newsService';
import { refreshData } from '../../utils/pageRefresh';

const DAY = 86400000;

function closed(partial) {
  const pnl = partial.pnl;
  const exitDate = new Date(Date.now() - partial.days * DAY);
  return {
    id: partial.id,
    pair: partial.pair,
    direction: partial.direction || 'long',
    status: 'closed',
    result: pnl >= 0 ? 'win' : 'loss',
    pnl,
    netPnl: pnl,
    quantity: 1,
    entryPrice: 100,
    exitPrice: 110,
    stopLoss: 90,
    journalId: partial.journalId || 'j1',
    entryDate: new Date(exitDate.getTime() - 3600000),
    exitDate,
  };
}

const TRADES = [
  closed({ id: 'a', pair: 'BTCUSDT', pnl: 200, days: 1 }),
  closed({ id: 'b', pair: 'ETHUSDT', pnl: -50, days: 3, direction: 'short' }),
  closed({ id: 'c', pair: 'SOLUSDT', pnl: 80, days: 8 }),
  closed({ id: 'd', pair: 'BTCUSDT', pnl: 40, days: 12, direction: 'short' }),
  closed({ id: 'e', pair: 'ETHUSDT', pnl: -20, days: 20 }),
  closed({ id: 'f', pair: 'SOLUSDT', pnl: 30, days: 30 }),
];

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'u1', displayName: 'Avi', emailVerified: true },
    profile: { displayName: 'Avi', onboardingCompleted: true },
    isPremium: true,
    loading: false,
  }),
}));

vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({
    journals: [
      { id: 'j1', name: 'יומן ראשי', exchange: 'binance', initialBalance: 8000 },
      { id: 'j2', name: 'מניות', exchange: '', initialBalance: 2000 },
    ],
    activeJournalId: 'j1',
    setActiveJournalId: () => {},
    loading: false,
  }),
}));

vi.mock('../../hooks/useTrades', () => ({
  useTrades: () => ({ trades: TRADES, loading: false }),
}));

vi.mock('../../hooks/useBacktests', () => ({
  useBacktests: () => ({ backtests: [{ id: 'b1', result: 'win', rResult: 1, pair: 'BTCUSDT', strategy: 'Breakout', backtestJournalId: 'j1' }], loading: false }),
}));

vi.mock('../../hooks/useTradingPlans', () => ({
  useTradingPlans: () => ({ plans: [{ id: 'p1', isActive: true }], loading: false }),
}));

vi.mock('../../hooks/useDCA', () => ({
  useDCA: () => ({ dcaPlans: [], loading: false }),
}));

vi.mock('../../hooks/useMentalityJournals', () => ({
  useMentalityJournals: () => ({ todayMorning: { id: 'm' }, todayEvening: null, morningEntries: [{ id: 'm' }], eveningEntries: [] }),
}));

vi.mock('../../hooks/useLinkedExchangeBalance', () => ({
  useLinkedJournals: () => ({ balances: { j1: 9000 }, problems: {} }),
  useLinkedExchangeBalance: () => null,
}));

vi.mock('../../hooks/useDemoMode', () => ({
  useDemoMode: () => ({ active: false, enter() {}, exit() {} }),
}));

vi.mock('../../hooks/useExchangeConnected', () => ({
  useExchangeConnected: () => true,
  useConnectedExchanges: () => ['binance'],
}));

vi.mock('../../hooks/useTerminalData', () => ({
  HOME_POLL_MS: 60000,
  useTerminalData: () => ({ connected: [], snapshots: {}, marks: {}, openTrades: [], loading: false, refresh() {} }),
}));

vi.mock('../../services/globalMarket', () => ({
  fetchGlobalMarket: vi.fn(async () => ({
    total_market_cap: { usd: 2.1e12 },
    total_volume: { usd: 8e10 },
    market_cap_change_percentage_24h_usd: 1.2,
    market_cap_percentage: { btc: 54 },
  })),
}));

vi.mock('../../services/newsService', () => ({
  fetchNewsFeed: vi.fn(async () => ([
    { title: 'כותרת בדיקה', link: 'https://example.com/n', pubDate: new Date().toISOString(), sourceLabel: 'Example' },
  ])),
  translateNews: vi.fn(async () => null),
  unpackNewsTranslations: () => ({ items: null, quotaExceeded: false }),
}));

function Location() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname}{loc.search}</div>;
}

async function mount() {
  const { default: Dashboard } = await import('./Dashboard');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <LazyMotion features={domAnimation} strict>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/journal" element={<Location />} />
            <Route path="/news" element={<Location />} />
          </Routes>
        </LazyMotion>
      </MemoryRouter>,
    );
  });
  return {
    el,
    text: () => el.textContent,
    unmount: async () => {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('home dashboard', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const finished = Promise.resolve();
    window.HTMLElement.prototype.animate = () => ({
      cancel() {}, finish() {}, play() {}, pause() {},
      addEventListener() {}, removeEventListener() {},
      finished, ready: finished, currentTime: 0, playState: 'finished',
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: [{ value: '40', value_classification: 'Fear' }] }) })));
  });

  it('renders the book from real trade data and not the prototype sample', async () => {
    localStorage.removeItem('tradeos_hideBalances');
    const view = await mount();
    const text = view.text();
    expect(text).toMatch(/בוקר טוב|צהריים טובים|ערב טוב|לילה טוב/);
    expect(text).toContain('Avi');
    expect(text).toContain('עסקה חדשה');
    expect(text).toContain('הסתר סכומים');
    expect(text).toContain('מסונכרן מהבורסה');
    expect(text).toContain('Binance');
    expect(text).toContain('6 עסקאות סגורות');
    expect(text).toContain('יומן ראשי');
    expect(text).toContain('BTCUSDT');
    expect(text).toContain('קיצורי דרך');
    expect(text).toContain('היום בשוק');
    expect(text).not.toContain('$52,480');
    expect(text).not.toContain('47 עסקאות');
    expect(view.el.querySelector('[dir="ltr"]')).toBeTruthy();
    expect(view.el.querySelector('.home-dash')).toBeTruthy();
    await view.unmount();
  });

  it('brings the market and the news again when the page is pulled down, in the same page', async () => {
    const view = await mount();
    const page = view.el.querySelector('.home-dash');
    const askedFor = (part) => fetch.mock.calls.filter(([url]) => String(url).includes(part)).length;
    // The calendar is asked a moment after the page is here.
    for (let i = 0; i < 100 && view.el.querySelector('section.market').textContent.includes('טוען'); i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
    const [market, news, mood, calendar] = [fetchGlobalMarket.mock.calls.length, fetchNewsFeed.mock.calls.length, askedFor('alternative.me'), askedFor('/calendar')];
    fetchNewsFeed.mockResolvedValueOnce([{ title: 'כותרת חדשה', link: 'https://example.com/new', pubDate: new Date().toISOString(), sourceLabel: 'Example' }]);
    await act(async () => { await refreshData(); });
    expect(fetchGlobalMarket).toHaveBeenCalledTimes(market + 1);
    expect(fetchNewsFeed).toHaveBeenCalledTimes(news + 1);
    expect(askedFor('alternative.me')).toBe(mood + 1);
    for (let i = 0; i < 100 && askedFor('/calendar') === calendar; i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
    expect(askedFor('/calendar')).toBe(calendar + 1);
    expect(view.text()).toContain('כותרת חדשה');
    expect(view.el.querySelector('.home-dash')).toBe(page);
    await view.unmount();
  });

  it('says what to know before a trade: the next release, the trading hours and the mood', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T20:40:00Z'), toFake: ['Date'] });
    const view = await mount();
    const card = view.el.querySelector('section.market');
    for (let i = 0; i < 100 && card.textContent.includes('טוען'); i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
    const text = card.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('האירוע הבאיום רביעי, 21:00פרוטוקול ישיבת ה-FOMC');
    expect(text).toContain('שעות מסחראסיה נפתחת ביום שני, 02:00סגור · סופ״ש');
    expect(text).toContain('40 · פחד');
    expect(text).toContain('54.0%');
    // What does not help to decide is on the market page only.
    expect(text).not.toMatch(/שווי שוק|נפח/);
    await act(async () => { [...card.querySelectorAll('button')].find((b) => b.textContent.includes('האירוע הבא')).click(); });
    expect(view.el.querySelector('[data-testid="loc"]').textContent).toBe('/news?tab=calendar');
    await view.unmount();
    vi.useRealTimers();
  });

  it('persists hidden balances and still opens the existing new-trade flow', async () => {
    localStorage.setItem('tradeos_hideBalances', 'false');
    const view = await mount();
    const hide = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('הסתר סכומים'));
    await act(async () => { hide.click(); });
    expect(localStorage.getItem('tradeos_hideBalances')).toBe('true');
    expect(view.text()).toContain('••••');
    expect(view.text()).not.toContain('+$200.00');
    const add = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('עסקה חדשה'));
    await act(async () => { add.click(); });
    expect(view.el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?new=1');
    await view.unmount();
  });

  it('names the eye also where only the icon is seen', async () => {
    localStorage.setItem('tradeos_hideBalances', 'false');
    const view = await mount();
    const eye = view.el.querySelector('.masthead__actions .btn--secondary');
    expect(eye.querySelector('.btn__label').textContent).toBe('הסתר סכומים');
    expect(eye.getAttribute('aria-label')).toBe('הסתרת סכומים');
    await act(async () => { eye.click(); });
    expect(eye.querySelector('.btn__label').textContent).toBe('הצג סכומים');
    expect(eye.getAttribute('aria-label')).toBe('הצגת סכומים');
    await view.unmount();
  });

  it('leads to the weekly summary, and hides its amount with the others', async () => {
    localStorage.setItem('tradeos_hideBalances', 'false');
    const view = await mount();
    const strip = view.el.querySelector('[data-testid="weekly-strip"]');
    expect(strip.getAttribute('href')).toBe('/weekly');
    expect(strip.textContent).toContain('$');
    const hide = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('הסתר סכומים'));
    await act(async () => { hide.click(); });
    expect(strip.textContent).toContain('••••');
    expect(strip.textContent).not.toContain('$');
    await view.unmount();
  });

  it('shows the exchange connection near the top, with the live balance in green', async () => {
    localStorage.setItem('tradeos_hideBalances', 'false');
    const view = await mount();
    const row = view.el.querySelector('[data-testid="home-exchange-row"]');
    expect(row).toBeTruthy();
    expect(row.getAttribute('data-state')).toBe('connected');
    expect(row.querySelector('[data-testid="home-exchange-logo-binance"]')).toBeTruthy();
    const balance = row.querySelector('[data-testid="home-exchange-balance"]');
    expect(balance.textContent).toContain('$9,000.00');
    expect(balance.className).toContain('text-profit');
    expect(row.textContent).toContain('מחובר');
    const header = view.el.querySelector('.masthead');
    expect(header.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const manage = [...row.querySelectorAll('button')].find((b) => b.textContent.includes('ניהול חיבור'));
    await act(async () => { manage.click(); });
    expect(view.el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange&manage=1');
    await view.unmount();
  });
  describe('news card', () => {
    afterEach(() => {
      vi.useRealTimers();
      fetchNewsFeed.mockReset();
      fetchNewsFeed.mockImplementation(async () => ([
        { title: 'כותרת בדיקה', link: 'https://example.com/n', pubDate: new Date().toISOString(), sourceLabel: 'Example' },
      ]));
    });

    function newsPanel(view) {
      return view.el.querySelector('[aria-labelledby="newsTitle"]');
    }

    it('shows an error with a retry, not "loading" forever, once the feed keeps failing', async () => {
      sessionStorage.clear();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      fetchNewsFeed.mockReset();
      fetchNewsFeed.mockRejectedValue(new Error('offline'));
      const view = await mount();
      expect(newsPanel(view).textContent).toContain('טוען חדשות');
      // First try plus two retries (3s, then 6s later).
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(fetchNewsFeed).toHaveBeenCalledTimes(3);
      const panel = newsPanel(view);
      expect(panel.textContent).toContain('החדשות לא זמינות כרגע');
      expect(panel.textContent).not.toContain('טוען חדשות');

      fetchNewsFeed.mockResolvedValue([
        { title: 'כותרת אחרי ניסיון חוזר', link: 'https://example.com/r', pubDate: new Date().toISOString(), sourceLabel: 'Example' },
      ]);
      const retry = [...panel.querySelectorAll('button')].find((b) => b.textContent === 'נסה שוב');
      await act(async () => { retry.click(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(newsPanel(view).textContent).toContain('כותרת אחרי ניסיון חוזר');
      expect(newsPanel(view).textContent).not.toContain('החדשות לא זמינות כרגע');
      await view.unmount();
    });

    it('treats an empty feed as a miss instead of loading forever', async () => {
      sessionStorage.clear();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      fetchNewsFeed.mockReset();
      fetchNewsFeed.mockResolvedValue([]);
      const view = await mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(newsPanel(view).textContent).toContain('החדשות לא זמינות כרגע');
      await view.unmount();
    });
  });
});
