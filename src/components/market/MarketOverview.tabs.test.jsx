// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

// Synthetic data only: all market feeds are offline.
vi.mock('../../services/globalMarket', () => ({ fetchGlobalMarket: vi.fn(async () => null) }));
vi.mock('../../services/bybitDirect', () => ({
  fetchSpotTickersAsBinance: vi.fn(async () => []),
  fetchLinearTickers: vi.fn(async () => []),
  fetchAccountRatio: vi.fn(async () => []),
}));
vi.mock('./MarketSessionsCard', () => ({ default: () => null }));
vi.mock('../whales/WhalesPage', () => ({ default: () => <div data-testid="whales" /> }));
vi.mock('../dashboard/FearGreedGauge', () => ({ default: () => <div data-testid="fear-greed" /> }));

const { default: MarketOverview } = await import('./MarketOverview');
const { fetchGlobalMarket } = await import('../../services/globalMarket');
const { fetchLinearTickers } = await import('../../services/bybitDirect');
const { refreshData } = await import('../../utils/pageRefresh');

let el;
let root;

async function mount(url) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[url]}><MarketOverview /></MemoryRouter>);
  });
}

describe('MarketOverview tabs', () => {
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

  it('no longer offers a coin-analysis tab', async () => {
    await mount('/market');
    const labels = [...el.querySelectorAll('[role="tab"], button')].map((b) => b.textContent.trim());
    expect(labels).not.toContain('ניתוח מטבע');
    expect(labels).toContain('סקירה');
    expect(el.textContent).not.toContain('ניתוח מטבע');
  });

  it('loads the overview again when the page is pulled down, and only there', async () => {
    fetchGlobalMarket.mockClear();
    fetchLinearTickers.mockClear();
    await mount('/market');
    await act(async () => { await refreshData(); });
    expect(fetchGlobalMarket).toHaveBeenCalledTimes(2);
    expect(fetchLinearTickers).toHaveBeenCalledTimes(2);
    await act(async () => { [...el.querySelectorAll('[role="tab"], button')].find((b) => b.textContent.trim() === 'כסף גדול').click(); });
    await act(async () => { await refreshData(); });
    expect(fetchGlobalMarket).toHaveBeenCalledTimes(2);
  });

  it('an old ?tab=analysis link lands on the overview', async () => {
    await mount('/market?tab=analysis');
    expect(el.querySelector('[data-testid="fear-greed"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="whales"]')).toBeNull();
  });
});
