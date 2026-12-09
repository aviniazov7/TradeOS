// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';

const fetchInsiderTrades = vi.fn();
vi.mock('../../services/insiderApi', () => ({ fetchInsiderTrades: (...a) => fetchInsiderTrades(...a) }));
vi.mock('../whales/WhalesPage', () => ({ default: () => <div data-testid="whales-page" /> }));

const { default: BigMoney } = await import('./BigMoney');

// Synthetic trades only.
const trade = (n, side, value, extra = {}) => ({
  id: `t${n}`, side, ticker: `T${n}`, company: `Company ${n}`, insider: `Insider ${n}`,
  officer: false, director: true, tenPercent: false, plan: false,
  shares: 1000, price: 10, value, date: '2026-12-08', filed: '2026-12-09', url: 'https://www.sec.gov/x', ...extra,
});
const TRADES = [
  trade(1, 'buy', 2_500_000, { ticker: 'AAA', insider: 'A' }),
  trade(2, 'buy', 300_000, { ticker: 'AAA', insider: 'B' }),
  trade(3, 'sell', 900_000),
  trade(4, 'buy', 40_000),
  ...Array.from({ length: 10 }, (_, n) => trade(10 + n, 'sell', 200_000)),
];

function LocationProbe() {
  return <output data-testid="location-search">{useLocation().search}</output>;
}

let el;
let root;
async function mount(url = '/market?tab=money') {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[url]}><BigMoney /><LocationProbe /></MemoryRouter>);
  });
}
const q = (s) => el.querySelector(s);
const qa = (s) => [...el.querySelectorAll(s)];

describe('BigMoney', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    fetchInsiderTrades.mockReset().mockResolvedValue({ trades: TRADES, updatedAt: '2026-12-09T12:00:00Z', error: null });
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  });

  it('"all" shows stock insiders (compact) and crypto whales', async () => {
    await mount();
    expect(q('[data-testid="insider-panel"]')).not.toBeNull();
    expect(q('[data-testid="whales-page"]')).not.toBeNull();
    // $100K+ by default: 13 trades qualify, the compact list shows 8.
    expect(qa('[data-testid="insider-row"]')).toHaveLength(8);
    expect(q('[data-testid="insider-clusters"]').textContent).toContain('AAA (2)');
  });

  it('switches markets through ?flow=', async () => {
    await mount();
    await act(async () => { q('[data-testid="chips-flow"] [data-value="stocks"]').click(); });
    expect(q('[data-testid="location-search"]').textContent).toBe('?tab=money&flow=stocks');
    expect(q('[data-testid="whales-page"]')).toBeNull();
    expect(qa('[data-testid="insider-row"]')).toHaveLength(13);
    await act(async () => { q('[data-testid="chips-flow"] [data-value="crypto"]').click(); });
    expect(q('[data-testid="insider-panel"]')).toBeNull();
    expect(q('[data-testid="whales-page"]')).not.toBeNull();
    await act(async () => { q('[data-testid="chips-flow"] [data-value="all"]').click(); });
    expect(q('[data-testid="location-search"]').textContent).toBe('?tab=money');
  });

  it('does not count small plan buys as several insiders buying', async () => {
    fetchInsiderTrades.mockResolvedValue({
      trades: Array.from({ length: 6 }, (_, n) => trade(30 + n, 'buy', 5_000, { ticker: 'ESPP', insider: `Employee ${n}` })),
      updatedAt: null,
      error: null,
    });
    await mount('/market?tab=money&flow=stocks');
    await act(async () => { q('[data-testid="chips-min"] [data-value="0"]').click(); });
    expect(qa('[data-testid="insider-row"]')).toHaveLength(6);
    expect(q('[data-testid="insider-clusters"]').textContent).not.toContain('ESPP');
  });

  it('filters by side and by size', async () => {
    await mount('/market?tab=money&flow=stocks');
    await act(async () => { q('[data-testid="chips-side"] [data-value="buy"]').click(); });
    expect(qa('[data-testid="insider-row"]').map((r) => r.dataset.side)).toEqual(['buy', 'buy']);
    await act(async () => { q('[data-testid="chips-min"] [data-value="0"]').click(); });
    expect(qa('[data-testid="insider-row"]')).toHaveLength(3);
    await act(async () => { q('[data-testid="chips-min"] [data-value="1000000"]').click(); });
    expect(qa('[data-testid="insider-row"]')).toHaveLength(1);
  });

  it('explains when the SEC feed is not configured on the server', async () => {
    fetchInsiderTrades.mockResolvedValue({ trades: [], updatedAt: null, error: 'sec_contact_missing' });
    await mount('/market?tab=money&flow=stocks');
    expect(q('[data-testid="insider-error"]').textContent).toContain('עוד לא הוגדר');
  });

  it('hides the totals and filters when the feed failed, instead of showing $0', async () => {
    fetchInsiderTrades.mockResolvedValue({ trades: [], updatedAt: null, error: 'sec_contact_missing' });
    await mount('/market?tab=money&flow=stocks');
    expect(q('[data-testid="insider-summary"]')).toBeNull();
    expect(q('[data-testid="chips-side"]')).toBeNull();
    expect(q('[data-testid="chips-min"]')).toBeNull();
    expect(q('[data-testid="insider-panel"]').textContent).not.toContain('$0');
  });

  it('shows a dash in the totals while the first load runs', async () => {
    fetchInsiderTrades.mockReturnValue(new Promise(() => {}));
    await mount('/market?tab=money&flow=stocks');
    const summary = q('[data-testid="insider-summary"]');
    expect(summary).not.toBeNull();
    expect(summary.textContent).toContain('—');
    expect(summary.textContent).not.toContain('$0');
  });

  it('keeps the totals and filters when a quiet week really has no trades', async () => {
    fetchInsiderTrades.mockResolvedValue({ trades: [], updatedAt: '2026-12-09T12:00:00Z', error: null });
    await mount('/market?tab=money&flow=stocks');
    expect(q('[data-testid="insider-summary"]').textContent).toContain('0 דיווחים');
    expect(q('[data-testid="chips-side"]')).not.toBeNull();
    expect(q('[data-testid="insider-error"]')).toBeNull();
  });

  it('ignores an unknown market in the URL', async () => {
    await mount('/market?tab=money&flow=bonds');
    expect(q('[data-testid="chips-flow"] [aria-checked="true"]').dataset.value).toBe('all');
  });
});
