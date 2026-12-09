// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

// Synthetic data only: market feeds are offline.
vi.mock('../../services/globalMarket', () => ({ fetchGlobalMarket: vi.fn(async () => null) }));
vi.mock('../../services/bybitDirect', () => ({
  fetchSpotTickersAsBinance: vi.fn(async () => []),
  fetchLinearTickers: vi.fn(async () => []),
  fetchAccountRatio: vi.fn(async () => []),
}));
vi.mock('./MarketSessionsCard', () => ({ default: () => null }));
vi.mock('./CoinAnalysis', () => ({ default: () => null }));
vi.mock('../money/BigMoney', () => ({ default: () => <div data-testid="big-money" /> }));

const { default: MarketOverview } = await import('./MarketOverview');

let el;
let root;
async function mount(url) {
  await act(async () => { root.render(<MemoryRouter initialEntries={[url]}><MarketOverview /></MemoryRouter>); });
}

describe('MarketOverview "כסף גדול" tab', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
    vi.stubGlobal('WebSocket', class { static OPEN = 1; readyState = 0; addEventListener() {} send() {} close() {} });
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.unstubAllGlobals();
  });

  it('replaces the whales tab label', async () => {
    await mount('/market');
    expect(el.textContent).toContain('כסף גדול');
    expect(el.textContent).not.toContain('מעקב לווייתנים');
  });

  it('opens on ?tab=money and on the old ?tab=whales links', async () => {
    await mount('/market?tab=money');
    expect(el.querySelector('[data-testid="big-money"]')).not.toBeNull();
    await act(async () => { root.unmount(); });
    root = createRoot(el);
    await mount('/market?tab=whales');
    expect(el.querySelector('[data-testid="big-money"]')).not.toBeNull();
  });
});
