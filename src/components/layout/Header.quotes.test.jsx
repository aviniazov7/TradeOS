// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import Header from './Header';

vi.mock('../../contexts/JournalContext', () => ({ useJournalContext: () => ({ activeJournal: null, journals: [] }) }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1', displayName: 'A' }, profile: { settings: { assetClasses: ['crypto', 'futures_cme', 'stocks'] } }, isAdmin: false }),
}));
const gold = vi.hoisted(() => ({ asked: 0 }));
vi.mock('../../services/coingeckoApi', () => ({ fetchPrices: async () => { gold.asked += 1; return { 'pax-gold': { usd: 4000, usd_24h_change: 1 } }; } }));
vi.mock('../../utils/tickerSymbols', async (original) => ({ ...await original(), loadTopCryptoSymbols: async () => ['BTC', 'ETH', 'SOL', 'XRP', 'BNB'] }));

let root;
let el;
const asked = [];
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('the prices in the header', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers();
    asked.length = 0;
    gold.asked = 0;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const { pathname, searchParams } = new URL(url);
      asked.push(pathname);
      return { ok: true, json: async () => Object.fromEntries(searchParams.get('symbols').split(',').map((s) => [s, { price: 100, change24h: 1 }])) };
    }));
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('are asked for once a minute, though a phone and a computer have a strip each', async () => {
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
    await act(async () => { root.render(<MemoryRouter><LazyMotion features={domAnimation}><Header /></LazyMotion></MemoryRouter>); });
    await settle(10);
    const strips = [...el.querySelectorAll('.ticker-scroll')];
    expect(strips).toHaveLength(2);
    expect(strips[0].textContent).toBe(strips[1].textContent);
    expect(strips[0].textContent).toContain('XAU/USD');
    const count = (path) => asked.filter((p) => p === path).length;
    // The first list of coins is replaced by the live one, so these are asked for twice at the start.
    const start = { crypto: count('/cx/quotes'), gold: gold.asked };
    expect(start.crypto).toBeLessThanOrEqual(2);
    expect([count('/fut/quotes'), count('/stk/quotes'), start.gold]).toEqual([1, 1, 1]);
    await settle(60_000);
    expect([count('/cx/quotes') - start.crypto, count('/fut/quotes'), count('/stk/quotes'), gold.asked]).toEqual([1, 2, 2, 2]);
  });
});
