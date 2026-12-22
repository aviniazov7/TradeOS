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

  it('shows none of that for a trade written by hand', () => {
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
