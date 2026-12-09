// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// Synthetic quotes: every symbol up 1% except the ones listed below.
const OVERRIDES = {
  '^TNX': { price: 4.0, prevClose: 4.05 },
  '2YY=F': { price: 4.4, prevClose: 4.38 },
  '^IRX': { price: 5.2, prevClose: 5.2 },
  '^FVX': { price: 4.1, prevClose: 4.1 },
  '^TYX': { price: 4.3, prevClose: 4.3 },
  NVDA: { price: 110, prevClose: 100 },
  TSLA: { price: 92, prevClose: 100 },
};
const fetchStockQuotes = vi.fn(async (symbols) => Object.fromEntries(
  symbols.map((s) => [s, OVERRIDES[s] || { price: 101, prevClose: 100, marketState: 'REGULAR' }]),
));
vi.mock('../../services/stocksApi', () => ({
  fetchStockQuotes: (...args) => fetchStockQuotes(...args),
}));

const { MarketClassFilter, CapitalMarketsStrip, CapitalMarketsView } = await import('./CapitalMarkets');

let el;
let root;
async function render(node) {
  await act(async () => { root.render(node); });
}

describe('CapitalMarkets', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    fetchStockQuotes.mockClear();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  });

  it('filter marks the active class and reports clicks', async () => {
    const onChange = vi.fn();
    await render(<MarketClassFilter value="bonds" onChange={onChange} />);
    const radios = [...el.querySelectorAll('[role="radio"]')];
    expect(radios.map((r) => r.textContent)).toEqual(['הכל', 'קריפטו', 'מניות', 'סחורות', 'אג"ח', 'מט"ח']);
    expect(el.querySelector('[aria-checked="true"]').dataset.class).toBe('bonds');
    await act(async () => { el.querySelector('[data-class="forex"]').click(); });
    expect(onChange).toHaveBeenCalledWith('forex');
  });

  it('strip shows the four groups with prices and changes', async () => {
    await render(<CapitalMarketsStrip />);
    const strip = el.querySelector('[data-testid="capital-markets-strip"]');
    expect(strip.textContent).toContain('מדדים');
    expect(strip.textContent).toContain('אג"ח וריבית');
    const gold = strip.querySelector('[data-symbol="GC=F"]');
    expect(gold.textContent).toContain('$101.00');
    expect(gold.textContent).toContain('+1.00%');
    // The 10-year yield moves in basis points.
    expect(strip.querySelector('[data-symbol="^TNX"]').textContent).toContain('-5.0 bp');
    expect(fetchStockQuotes).toHaveBeenCalledTimes(1);
  });

  it('renders nothing extra for "all" and "crypto"', async () => {
    await render(<CapitalMarketsView assetClass="crypto" />);
    expect(el.innerHTML).toBe('');
    await render(<CapitalMarketsView assetClass="all" />);
    expect(el.innerHTML).toBe('');
    expect(fetchStockQuotes).not.toHaveBeenCalled();
  });

  it('stocks view shows indices, the sector map and movers', async () => {
    await render(<CapitalMarketsView assetClass="stocks" />);
    const view = el.querySelector('[data-testid="market-view-stocks"]');
    expect(view.querySelectorAll('[data-testid="quote-tile"]')).toHaveLength(6);
    expect(view.querySelector('[data-symbol="XLK"]').textContent).toContain('+1.00%');
    expect(view.textContent).toContain('NVDA');
    expect(view.textContent).toContain('TSLA');
    // 41 symbols → two requests.
    expect(fetchStockQuotes).toHaveBeenCalledTimes(2);
  });

  it('bonds view flags an inverted curve', async () => {
    await render(<CapitalMarketsView assetClass="bonds" />);
    const spreads = [...el.querySelectorAll('[data-testid="yield-spread"]')].map((n) => n.textContent);
    // 10Y 4.00 - 2Y 4.40 = -40 bp; 10Y 4.00 - 3M 5.20 = -120 bp.
    expect(spreads[0]).toContain('-40 bp');
    expect(spreads[1]).toContain('-120 bp');
    expect(spreads[0]).toContain('עקום הפוך');
    expect(el.querySelector('[role="img"] svg')).not.toBeNull();
  });

  it('commodities and forex views show a tile per instrument', async () => {
    await render(<CapitalMarketsView assetClass="commodities" />);
    expect(el.querySelectorAll('[data-testid="quote-tile"]')).toHaveLength(7);
    await render(<CapitalMarketsView assetClass="forex" />);
    expect(el.querySelectorAll('[data-testid="quote-tile"]')).toHaveLength(9);
    expect(el.querySelector('[data-symbol="ILS=X"]').textContent).toContain('101.0000');
  });
});
