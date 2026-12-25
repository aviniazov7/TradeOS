// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const chart = vi.hoisted(() => ({ props: null, breaks: false }));
vi.mock('./TradeChart', () => ({
  default: (props) => {
    if (chart.breaks) throw new Error('no canvas here');
    chart.props = props;
    return <div data-testid="the-chart" />;
  },
}));
vi.mock('./TradeScreenshots', () => ({ default: () => null }));

import TradeDetailModal from './TradeDetailModal';

const running = (over = {}) => ({
  id: 't1', pair: 'BTCUSDT', assetClass: 'crypto', direction: 'long', status: 'open', orderType: 'market', entryPrice: 100, stopLoss: 95, originalStopLoss: 95, quantity: 20, positionSize: 2000, leverage: 5,
  pnl: 0, netPnl: 0, entryDate: new Date('2026-12-20T10:07:00Z'), ...over,
});
const gold = (over = {}) => running({ pair: 'XAUUSD', assetClass: 'futures_cme', entryPrice: 2650, stopLoss: 2645, originalStopLoss: 2645, contract: { symbol: 'XAUUSD', kind: 'cfd', pointValue: 100, contracts: 0.5, currency: 'USD' }, ...over });

let view;
async function mount(trade, more = {}) {
  const el = document.body.appendChild(document.createElement('div'));
  const root = createRoot(el);
  const render = (t) => act(async () => { root.render(<TradeDetailModal trade={t} isOpen onClose={() => {}} accountBalance={10000} {...more} />); });
  await render(trade);
  // The chart is loaded on its own.
  await act(async () => { await vi.dynamicImportSettled(); });
  view = { render, unmount: async () => { await act(async () => { root.unmount(); }); el.remove(); } };
}
const plain = (text) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, '');
const text = () => plain(document.querySelector('[role="dialog"]').textContent);
const now = (price, waits = false) => act(async () => { chart.props.onPrice({ price, waits }); });

describe('the details of a trade, with its chart', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { Object.assign(chart, { props: null, breaks: false }); });
  afterEach(async () => { await view.unmount(); vi.restoreAllMocks(); });

  it('show what an open trade makes at the price on the chart', async () => {
    await mount(running());
    expect(text()).toContain('תשואה נטו—');
    expect(text()).toContain('מכפיל R נטו—');
    await now(107.5);
    expect(text()).toContain('רווח/הפסד צף+$150.00');
    expect(text()).toContain('תשואה על היתרה+1.50%');
    expect(text()).toContain('מכפיל R1.50R');
    await now(98);
    expect(text()).toContain('רווח/הפסד צף-$40.00');
    expect(text()).toContain('-0.40R');
  });

  it('count gold by its lots, and a trade with no balance by its position', async () => {
    await mount(gold(), { accountBalance: 0 });
    await now(2652);
    expect(text()).toContain('רווח/הפסד צף+$100.00');
    expect(text()).toContain('0.40R');
    await view.unmount();
    await mount(running(), { accountBalance: 0 });
    await now(102);
    // Two percent, five times over.
    expect(text()).toContain('תשואה על הפוזיציה+10.00%');
  });

  it('do not count an order that was not filled yet, nor a trade in yen as dollars', async () => {
    await mount(running({ orderType: 'limit' }));
    await now(107.5, true);
    expect(text()).not.toContain('רווח/הפסד צף');
    await view.unmount();
    await mount(gold({ pair: 'USDJPY', entryPrice: 157, stopLoss: 156, originalStopLoss: 156, contract: { symbol: 'USDJPY', kind: 'cfd', pointValue: 100000, contracts: 0.1, currency: 'JPY' } }));
    await now(158.5);
    expect(text()).toContain('+15,000.00 JPY');
    expect(text()).toContain('תשואה על היתרה—');
    expect(text()).toContain('1.50R');
  });

  it('call an order that waits by its name, until its price comes', async () => {
    await mount(running({ orderType: 'limit', limitTriggered: false }));
    expect(text()).toContain('Limit ממתין');
    await now(107.5, true);
    expect(text()).toContain('Limit ממתין');
    await now(99.9);
    expect(text()).not.toContain('Limit ממתין');
    expect(text()).toContain('פתוחה');
    expect(text()).toContain('רווח/הפסד צף-$2.00');
  });

  it('forget the price of one trade when another one is opened', async () => {
    await mount(running());
    await now(107.5);
    await view.render(running({ id: 't2', entryPrice: 50 }));
    expect(text()).not.toContain('רווח/הפסד צף');
  });

  it('stay when the chart breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    chart.breaks = true;
    await mount(running({ status: 'closed', exitPrice: 110, exitDate: new Date('2026-12-20T15:30:00Z') }));
    expect(text()).toContain('הגרף לא זמין כרגע.');
    expect(text()).toContain('רמות מחיר');
  });

  it('say why there is no chart, and nothing about the demo', async () => {
    await mount(gold({ pair: '6E', contract: { symbol: '6E', pointValue: 125000, contracts: 1 } }));
    expect(text()).toContain('אין גרף ל-6E');
    expect(chart.props).toBeNull();
    await view.unmount();
    await mount(running({ demo: true }));
    expect(text()).not.toContain('אין גרף');
    expect(chart.props).toBeNull();
  });

  it('color every exit by what it made', async () => {
    await mount(running({ status: 'closed', direction: 'short', stopLoss: 105, originalStopLoss: 105, exitDate: new Date('2026-12-20T15:30:00Z'), exitPrice: 98, exits: [{ price: 92, percent: 50 }, { price: 104, percent: 50 }] }));
    const value = (label) => [...document.querySelectorAll('span')].find((el) => el.textContent === label).nextElementSibling.className;
    expect(value('TP1 · 50%')).toContain('text-profit');
    expect(value('TP2 · 50%')).toContain('text-loss');
  });
});
