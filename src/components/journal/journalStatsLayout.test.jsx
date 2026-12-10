// @vitest-environment happy-dom
import { act } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { buildPublicDemoTrades } from '../../utils/publicDemo';
import { computeDashboardStats } from '../../utils/dashboardStats';

vi.mock('../shared/CoinIcon', () => ({ default: ({ pair }) => <span data-testid="coin">{pair}</span> }));

import JournalAnalyticsTab from './JournalAnalyticsTab';

const trades = buildPublicDemoTrades(new Date('2026-12-09T12:00:00Z').getTime());
const stats = computeDashboardStats(trades, 10000, 'all');

async function mount(jump = vi.fn()) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <JournalAnalyticsTab trades={trades} period="all" onPeriodChange={() => {}} stats={stats}
        activeJournal={{ initialBalance: 10000, exchange: '' }} balanceIsLive={false}
        displayedCurrentBalance={10000 + stats.totalPnL} onFilterJump={jump} onAddFirstTrade={() => {}} />,
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return {
    el,
    jump,
    cleanup: async () => { await act(async () => { root.unmount(); }); el.remove(); },
  };
}

const click = (node) => act(async () => { node.click(); });

describe('journal stats layout', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  it('leads with six headline tiles', async () => {
    const view = await mount();
    const tiles = view.el.querySelector('[data-testid="stats-headline"]').children;
    const labels = [...tiles].map((t) => t.firstChild.textContent);
    expect(labels).toEqual(['יתרה נוכחית', 'רווח נקי', 'אחוז הצלחה', 'מקדם רווח', 'תוחלת', 'ירידה מקס׳']);
    expect(tiles[3].textContent).toContain(stats.profitFactor.toFixed(2));
    await view.cleanup();
  });

  it('groups the other metrics into three titled lists', async () => {
    const view = await mount();
    const more = view.el.querySelector('[data-testid="more-metrics"]');
    expect([...more.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['תשואה וסיכון', 'רווחים והפסדים', 'פעילות']);
    for (const label of ['תשואה/תנודתיות', 'ממוצע רווח', 'רצף נוכחי', 'עמלות', 'ימי מסחר']) {
      expect(more.textContent).toContain(label);
    }
    // Profit factor and drawdown moved to the headline, not repeated.
    expect(more.textContent).not.toContain('מקדם רווח');
    await view.cleanup();
  });

  it('filters from the long vs short card and the pair table', async () => {
    const view = await mount();
    const card = view.el.querySelector('[data-testid="long-short-card"]');
    expect(card.textContent).toContain('לונג מול שורט');
    expect(view.el.textContent).not.toContain('Long vs Short');
    const [long, short] = card.querySelectorAll('button');
    await click(long);
    expect(view.jump).toHaveBeenLastCalledWith({ direction: 'long' });
    await click(short);
    expect(view.jump).toHaveBeenLastCalledWith({ direction: 'short' });

    const heading = [...view.el.querySelectorAll('h3')].find((h) => h.textContent === 'ביצועים לפי נכס');
    const row = heading.parentElement.querySelector('tbody tr');
    expect(row.querySelector('[data-testid="coin"]')).toBeTruthy();
    await click(row);
    expect(view.jump).toHaveBeenLastCalledWith({ search: row.querySelector('[data-testid="coin"]').textContent });
    await view.cleanup();
  });

  it('uses the 20px card radius on every stats card', async () => {
    const view = await mount();
    const cards = [...view.el.querySelectorAll('.bg-bg-secondary.border')];
    expect(cards.length).toBeGreaterThan(8);
    expect(cards.filter((c) => c.classList.contains('rounded-xl'))).toHaveLength(0);
    await view.cleanup();
  });

  it('has no title icon on the duration card and paints charts from the palette', () => {
    const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
    expect(read('../analytics/TradeDurationChart.jsx')).not.toMatch(/lucide-react/);
    for (const rel of ['./JournalCharts.jsx', '../analytics/TradeDurationChart.jsx', '../analytics/DayOfWeekChart.jsx']) {
      expect(read(rel)).not.toMatch(/#22c55e|#ef4444/);
    }
  });
});
