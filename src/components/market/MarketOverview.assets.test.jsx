// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';

// Synthetic data only: every quote is up 1%; crypto feeds are offline.
vi.mock('../../services/stocksApi', () => ({
  fetchStockQuotes: vi.fn(async (symbols) => Object.fromEntries(symbols.map((s) => [s, { price: 101, prevClose: 100 }]))),
}));
vi.mock('../../services/globalMarket', () => ({ fetchGlobalMarket: vi.fn(async () => null) }));
vi.mock('../../services/bybitDirect', () => ({
  fetchSpotTickersAsBinance: vi.fn(async () => []),
  fetchLinearTickers: vi.fn(async () => []),
  fetchAccountRatio: vi.fn(async () => []),
}));
vi.mock('./MarketSessionsCard', () => ({ default: () => <div data-testid="sessions" /> }));
vi.mock('./CoinAnalysis', () => ({ default: () => null }));
vi.mock('../whales/WhalesPage', () => ({ default: () => null }));
vi.mock('../dashboard/FearGreedGauge', () => ({ default: () => <div data-testid="fear-greed" /> }));

const { default: MarketOverview } = await import('./MarketOverview');

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location-search">{location.search}</output>;
}

let el;
let root;

async function mount(url) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <MarketOverview />
        <LocationProbe />
      </MemoryRouter>,
    );
  });
}

const q = (sel) => el.querySelector(sel);
const search = () => q('[data-testid="location-search"]').textContent;

describe('MarketOverview asset classes', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
    vi.stubGlobal('WebSocket', class {
      static OPEN = 1;
      readyState = 0;
      addEventListener() {}
      send() {}
      close() {}
    });
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.unstubAllGlobals();
  });

  it('"all" shows the capital-markets strip above the crypto overview', async () => {
    await mount('/market');
    expect(q('[data-testid="market-class-filter"] [aria-checked="true"]').dataset.class).toBe('all');
    expect(q('[data-testid="capital-markets-strip"]')).not.toBeNull();
    expect(q('[data-testid="fear-greed"]')).not.toBeNull();
    expect(q('[data-testid="sessions"]')).not.toBeNull();
  });

  it('a non-crypto class hides the crypto sections and keeps the sessions card', async () => {
    await mount('/market?asset=bonds');
    expect(q('[data-testid="market-view-bonds"]')).not.toBeNull();
    expect(q('[data-testid="capital-markets-strip"]')).toBeNull();
    expect(q('[data-testid="fear-greed"]')).toBeNull();
    expect(q('[data-testid="sessions"]')).not.toBeNull();
  });

  it('"crypto" is the crypto overview alone', async () => {
    await mount('/market?asset=crypto');
    expect(q('[data-testid="capital-markets-strip"]')).toBeNull();
    expect(q('[data-testid="fear-greed"]')).not.toBeNull();
  });

  it('writes the class to ?asset= and clears it for "all"', async () => {
    await mount('/market');
    await act(async () => { q('[data-class="stocks"]').click(); });
    expect(search()).toBe('?asset=stocks');
    expect(q('[data-testid="market-view-stocks"]')).not.toBeNull();
    await act(async () => { q('[data-class="all"]').click(); });
    expect(search()).toBe('');
  });

  it('ignores an unknown class in the URL', async () => {
    await mount('/market?asset=nft');
    expect(q('[data-testid="market-class-filter"] [aria-checked="true"]').dataset.class).toBe('all');
  });
});
