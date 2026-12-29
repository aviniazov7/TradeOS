// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import BacktestTradeModal from './BacktestTradeModal';
import { packCandles } from '../../utils/replaySnapshot';

// The shared Modal animates and portals. Render its children and record the width class.
const seen = vi.hoisted(() => ({ maxWidth: null }));
vi.mock('../shared/Modal', () => ({
  default: ({ isOpen, title, maxWidth, children }) => {
    seen.maxWidth = maxWidth;
    return isOpen ? <div role="dialog" aria-label={title}>{children}</div> : null;
  },
}));
vi.mock('../shared/CoinIcon', () => ({ default: () => <span /> }));

const BASE = {
  id: 'b1', pair: 'BTCUSDT', direction: 'long', result: 'win', rResult: 2.4, strategy: 'Wyckoff', trigger: 'LPS',
  session: 'London', timeframe: '15m', maxR: 3.1, stopDistancePct: 0.82, notes: 'Synthetic notes',
};
const ENTRY = 'https://www.tradingview.com/x/AbCdEf12/';
const MGMT = 'https://www.tradingview.com/x/ZyXw9876/';

let view;
function render(trade, handlers = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const props = { onClose: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), ...handlers };
  act(() => { root.render(<BacktestTradeModal trade={trade} isOpen {...props} />); });
  view = { el, props, async unmount() { await act(async () => { root.unmount(); }); el.remove(); } };
  return view;
}

describe('BacktestTradeModal layout', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(async () => { await view?.unmount(); view = null; seen.maxWidth = null; });

  it('with charts: wide on desktop, details beside charts', () => {
    render({ ...BASE, entryChartUrl: ENTRY, managementChartUrl: MGMT });
    expect(seen.maxWidth).toBe('max-w-lg lg:max-w-6xl');
    const layout = view.el.querySelector('[data-testid="backtest-detail-layout"]');
    expect(layout.className).toContain('lg:grid');
    expect(layout.className).toContain('lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]');
    const charts = view.el.querySelector('[data-testid="backtest-charts"]');
    expect(charts.querySelectorAll('img')).toHaveLength(2);
    // Details come first (the start side in RTL), charts second.
    expect(layout.children[1]).toBe(charts);
    expect(layout.children[0].textContent).toContain('Wyckoff');
  });

  it('caps the chart height to share the window, so the modal does not scroll', () => {
    render({ ...BASE, entryChartUrl: ENTRY, managementChartUrl: MGMT });
    const imgs = [...view.el.querySelectorAll('[data-testid="backtest-charts"] img')];
    for (const img of imgs) expect(img.style.maxHeight).toBe('calc((100dvh - 15rem) / 2)');
    expect(imgs[0].getAttribute('src')).toBe('https://s3.tradingview.com/snapshots/a/AbCdEf12.png');
    const notes = view.el.querySelector('[data-testid="backtest-notes"]');
    expect(notes.className).toContain('lg:overflow-y-auto');
  });

  it('one chart gets the full height', () => {
    render({ ...BASE, entryChartUrl: ENTRY });
    const imgs = view.el.querySelectorAll('[data-testid="backtest-charts"] img');
    expect(imgs).toHaveLength(1);
    expect(imgs[0].style.maxHeight).toBe('calc(100dvh - 12rem)');
  });

  it('without charts: stays a narrow single column', () => {
    render({ ...BASE, entryChartUrl: '', managementChartUrl: 'javascript:alert(1)' });
    expect(seen.maxWidth).toBe('max-w-lg');
    expect(view.el.querySelector('[data-testid="backtest-detail-layout"]')).toBeNull();
    expect(view.el.querySelector('[data-testid="backtest-charts"]')).toBeNull();
    expect(view.el.textContent).toContain('Wyckoff');
  });

  it('shows what the simulator saved: prices, exits and the chart of the trade', () => {
    const START = Date.parse('2026-11-11T12:00:00Z');
    const candles = Array.from({ length: 30 }, (_, i) => ({ t: START + i * 300000, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i }));
    render({
      ...BASE, source: 'replay', entryPrice: 110, stopLoss: 105, takeProfit: 125, exitPrice: 119, exitReason: 'target', maeR: 0.4, potentialR: 5.2, feed: 'Bybit', orderType: 'stop',
      date: new Date(START + 10 * 300000).toISOString(), exitDate: new Date(START + 25 * 300000).toISOString(),
      exits: [{ price: 116, percent: 60, reason: 'manual', r: 1.2, date: new Date(START + 16 * 300000).toISOString() }, { price: 125, percent: 40, reason: 'target', r: 3, date: new Date(START + 25 * 300000).toISOString() }],
      chart: packCandles({ tf: '5m', decimals: 1, candles }),
    });
    const cells = view.el.querySelector('[data-testid="backtest-replay-cells"]').textContent;
    for (const text of ['כניסה110', 'סטופ105', 'יעד125', 'יציאה119', 'איך נסגרהיעד', '-0.4R', '+5.2R']) expect(cells).toContain(text);
    const exits = view.el.querySelector('[aria-label="יציאות"]').textContent;
    expect(exits).toContain('60%סגירה ידנית116+1.2R');
    expect(view.el.querySelector('[data-testid="trade-chart"] svg').querySelectorAll('g rect').length).toBeGreaterThanOrEqual(30);
    expect(seen.maxWidth).toBe('max-w-lg lg:max-w-6xl');
  });

  describe('with economic news', () => {
    const news = [
      { kind: 'claims', at: '2026-11-12T13:30:00.000Z', values: [], previous: [212] }, // came out after the trade was closed
      { kind: 'cpi', at: '2026-11-11T13:30:00.000Z', values: [0.3, 3.1, 0.2, 2.8], previous: [0.4, 3, null, 2.9] },
    ];
    const START = Date.parse('2026-11-11T12:00:00Z');
    const replayed = {
      ...BASE, pair: 'XAUUSD', source: 'replay', timeframe: '5m', entryPrice: 110, stopLoss: 105, exitPrice: 125, orderType: 'market', exitReason: 'manual', news,
      date: '2026-11-11T13:00:00.000Z', exitDate: '2026-11-11T14:10:00.000Z',
      chart: packCandles({ tf: '5m', decimals: 1, candles: Array.from({ length: 30 }, (_, i) => ({ t: START + i * 300000, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i })) }),
    };
    const list = () => view.el.querySelector('[data-testid="trade-news"]');
    const items = () => [...list().querySelectorAll('li')].map((li) => li.textContent);

    it('says what came out, when, and what it was before', () => {
      render(replayed);
      const [cpi, claims] = items();
      for (const text of ['מדד המחירים לצרכן', 'CPI', 'USD', 'חשיבות גבוהה', '30 דק׳ אחרי הכניסה', '0.3%', '3.1%', '0.4%']) expect(cpi).toContain(text);
      // Nobody can say "the result" of what had not come out: only what was known then.
      expect(claims).toContain('23 שעות אחרי היציאה');
      expect(claims).toContain('212K');
      expect(claims).not.toContain('תוצאה');
    });

    it('is under the chart, which marks the ones that are in it and leaves them room', async () => {
      render(replayed);
      const charts = view.el.querySelector('[data-testid="backtest-charts"]');
      expect([...charts.children].at(-1)).toBe(list());
      const chart = charts.querySelector('[data-testid="trade-chart"]');
      expect([...chart.querySelectorAll('g[data-news]')].map((g) => g.dataset.news)).toEqual(['CPI']);
      const height = chart.className;
      await view.unmount();
      render({ ...replayed, news: [] });
      expect(view.el.querySelector('[data-testid="trade-chart"]').className).not.toBe(height);
    });

    it('is with the details when the trade has no chart', () => {
      render({ ...BASE, date: '2026-11-11T13:00:00.000Z', news });
      expect(view.el.querySelector('[data-testid="backtest-charts"]')).toBeNull();
      expect(items()).toHaveLength(2);
    });

    it('is not there when the trade has none, or what was saved cannot be read', async () => {
      render(BASE);
      expect(list()).toBeNull();
      await view.unmount();
      render({ ...replayed, news: [{ kind: 'gone', at: 'x' }, null] });
      expect(list()).toBeNull();
      expect(view.el.querySelectorAll('g[data-news]')).toHaveLength(0);
    });
  });

  describe('a trade written by hand', () => {
    const cells = () => [...view.el.querySelector('[data-testid="backtest-hand-cells"]').children].map((x) => x.textContent);
    const news = [{ kind: 'cpi', at: '2026-11-11T13:30:00.000Z', values: [], previous: [] }];

    it('lists its exits when it was closed in parts', () => {
      const parts = { ...BASE, direction: 'short', entryPrice: 4400, stopLoss: 4404, takeProfit: 4380, exitPrice: 4364, exits: [{ price: 4376, percent: 75 }, { price: 4328, percent: 25 }] };
      render(parts);
      expect(cells()).toContain('יציאה ממוצעת4,364');
      const rows = [...view.el.querySelectorAll('[aria-label="יציאות"] li')].map((x) => x.textContent);
      expect(rows).toEqual(['75%יציאה 14,376+6R', '25%יציאה 24,328+18R']);
    });

    it('has one exit price when it was closed at once', () => {
      render({ ...BASE, entryPrice: 100, stopLoss: 99, exitPrice: 102 });
      expect(cells()).toContain('יציאה102');
      expect(view.el.querySelector('[aria-label="יציאות"]')).toBeNull();
    });

    it('has its news with the details, and not under the pictures', () => {
      render({ ...BASE, entryChartUrl: ENTRY, managementChartUrl: MGMT, date: '2026-11-11T13:00:00.000Z', news });
      const list = view.el.querySelector('[data-testid="trade-news"]');
      expect(view.el.querySelectorAll('[data-testid="trade-news"]')).toHaveLength(1);
      expect(view.el.querySelector('[data-testid="backtest-charts"]').contains(list)).toBe(false);
      expect(view.el.querySelector('[data-testid="backtest-notes"]').compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('says when it was entered, and never cuts a long name', async () => {
      const at = new Date(2026, 10, 11, 15, 5).toISOString();
      render({ ...BASE, date: at, session: 'London/NY Overlap', strategy: 'Liquidity Sweep' });
      expect(view.el.textContent).toContain('נכנסת ב-11/11/2026 15:05');
      expect(view.el.textContent).not.toContain('מהסימולטור');
      for (const name of ['London/NY Overlap', 'Liquidity Sweep']) {
        const el = [...view.el.querySelectorAll('div')].find((x) => x.textContent === name);
        expect(el.className).not.toContain('truncate');
      }
      await view.unmount();
      render({ ...BASE, date: '' });
      expect(view.el.textContent).not.toContain('נכנסת');
    });

    it('shows the prices that were filled in, and no empty places for the others', async () => {
      render({ ...BASE, entryPrice: 4399.57, stopLoss: 4405, takeProfit: 4375, exitPrice: 4380.5 });
      expect(cells()).toEqual(['כניסה4,399.57', 'סטופ4,405', 'יעד4,375', 'יציאה4,380.5', 'Stop %0.82%', 'Max R3.1']);
      await view.unmount();
      render({ ...BASE, entryPrice: 4399.57, takeProfit: null });
      expect(cells()).toEqual(['כניסה4,399.57', 'Stop %0.82%', 'Max R3.1']);
      await view.unmount();
      render(BASE);
      expect(cells()).toEqual(['Stop %0.82%', 'Max R3.1']);
    });
  });

  it('shows none of what only the simulator knows for a trade written by hand', () => {
    render(BASE);
    expect(view.el.querySelector('[data-testid="backtest-replay-cells"]')).toBeNull();
    expect(view.el.querySelector('[data-testid="trade-chart"]')).toBeNull();
  });

  it('keeps edit and delete', () => {
    const trade = { ...BASE, entryChartUrl: ENTRY };
    render(trade);
    const edit = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('עריכה'));
    act(() => { edit.click(); });
    expect(view.props.onEdit).toHaveBeenCalledWith(trade);
    expect(view.props.onClose).toHaveBeenCalled();
    const del = view.el.querySelector('button[title="מחיקה"]');
    act(() => { del.click(); });
    expect(view.props.onDelete).toHaveBeenCalledWith(trade);
  });
});
