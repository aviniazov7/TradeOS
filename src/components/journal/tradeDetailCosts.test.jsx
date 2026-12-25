// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeDetailModal from './TradeDetailModal';
import { tradeInDollars } from '../../utils/tradeCurrency';

// The chart asks for prices, and has tests of its own.
vi.mock('./TradeChartCard', () => ({ default: () => null }));
vi.mock('./TradeScreenshots', () => ({ default: () => null }));
vi.mock('./TradeExcursion', () => ({ default: () => null }));

const gold = (over = {}) => ({
  id: 't1',
  pair: 'XAUUSD',
  direction: 'long',
  assetClass: 'futures_cme',
  contract: { symbol: 'XAUUSD', contracts: 0.1, pointValue: 100, tickSize: 0.01, kind: 'cfd', currency: 'USD' },
  entryPrice: 2000,
  exitPrice: 2010,
  quantity: 0.1,
  stopLoss: 1995,
  originalStopLoss: 1995,
  status: 'closed',
  entryDate: new Date(2026, 11, 1, 10),
  exitDate: new Date(2026, 11, 1, 12),
  positionSize: 20000,
  pnl: 100,
  netPnl: 100,
  fees: 0,
  ...over,
});

let view = null;

async function mount(trade) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<TradeDetailModal trade={trade} isOpen onClose={() => {}} accountBalance={10000} />);
  });
  view = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
}

const plain = (text) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, '');

/** label → value of one titled strip, or null when the window has no such strip. */
function strip(title) {
  const head = [...document.querySelectorAll('div')].find((d) => !d.children.length && d.textContent === title);
  if (!head) return null;
  return Object.fromEntries([...head.nextElementSibling.children]
    .map((row) => [...row.children].map((cell) => plain(cell.textContent))));
}

const RESULT = 'רווח ברוטו ונטו';

describe('trade details: gross, costs and net', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  afterEach(async () => {
    await view?.();
    view = null;
  });

  it('shows the way from the gross to the net', async () => {
    await mount(gold({ commission: 0.7, swap: 2, fees: 2.7, netPnl: 97.3 }));
    expect(strip(RESULT)).toEqual({ ברוטו: '+$100.00', עמלה: '-$0.70', סוואפ: '-$2.00', נטו: '+$97.30' });
    expect(strip('פרטי עסקה')).not.toHaveProperty('עמלות');
  });

  it('shows a swap that was paid to the trader with a plus', async () => {
    await mount(gold({ commission: 0.7, swap: -2, fees: 0, netPnl: 101.3 }));
    expect(strip(RESULT)).toEqual({ ברוטו: '+$100.00', עמלה: '-$0.70', סוואפ: '+$2.00', נטו: '+$101.30' });
  });

  it('keeps one line of costs for a trade that knows only a total', async () => {
    await mount(gold({ fees: 5, netPnl: 95 }));
    expect(strip(RESULT)).toEqual({ ברוטו: '+$100.00', עמלות: '-$5.00', נטו: '+$95.00' });
  });

  it('shows a cost of 0 on an old trade', async () => {
    await mount(gold());
    expect(strip(RESULT)).toEqual({ ברוטו: '+$100.00', עמלות: '$0.00', נטו: '+$100.00' });
  });

  it('works out the gross when only the net was stored', async () => {
    await mount(gold({ pnl: undefined, fees: 5, netPnl: 95 }));
    expect(strip(RESULT)).toMatchObject({ ברוטו: '+$100.00', נטו: '+$95.00' });
  });

  it('names the currency of a pair that waits for its exchange rate', async () => {
    await mount(gold({
      pair: 'USDJPY',
      contract: { symbol: 'USDJPY', contracts: 0.1, pointValue: 100000, tickSize: 0.001, kind: 'cfd', currency: 'JPY' },
      entryPrice: 150, exitPrice: 150.2, pnl: 2000, commission: 100, swap: 0, fees: 100, netPnl: 1900,
    }));
    const row = strip(RESULT);
    expect(row['ברוטו']).toBe('+2,000.00 JPY');
    expect(row['נטו']).toBe('+1,900.00 JPY');
    expect(document.body.textContent).not.toContain('$1,900.00');
    expect(document.body.textContent).not.toContain('שער');
  });

  it('shows a yen trade in dollars, with the rate it was turned with', async () => {
    await mount(tradeInDollars(gold({
      pair: 'USDJPY',
      contract: { symbol: 'USDJPY', contracts: 0.1, pointValue: 100000, tickSize: 0.001, kind: 'cfd', currency: 'JPY' },
      entryPrice: 150, exitPrice: 152, stopLoss: 149, originalStopLoss: 149, pnl: 20000, commission: 0, swap: 0, fees: 0, netPnl: 20000,
    })));
    expect(strip(RESULT)).toMatchObject({ ברוטו: '+$131.58', נטו: '+$131.58', 'שער JPY': '152.00' });
    expect(strip('פרטי עסקה')).toMatchObject({ 'גודל פוזיציה': '$10,000', סיכון: '$65.79' });
  });

  it('never cuts a number, and leaves the cents out of a position of thousands', async () => {
    await mount(gold({ positionSize: 1325400.75, strategy: 'A strategy with a long name of its own' }));
    expect(strip('פרטי עסקה')).toMatchObject({ 'גודל פוזיציה': '$1,325,401', אסטרטגיה: 'A strategy with a long name of its own' });
    const value = (label) => [...document.querySelectorAll('span')].find((el) => el.textContent === label).nextElementSibling;
    // A number gets smaller until it fits (FitText). Only words end with "…".
    expect(value('גודל פוזיציה').className).not.toContain('truncate');
    expect(value('ברוטו').className).not.toContain('truncate');
    expect(value('אסטרטגיה').className).toContain('truncate');
  });

  it('keeps the cents of a small position', async () => {
    await mount(gold({ positionSize: 512.4 }));
    expect(strip('פרטי עסקה')).toMatchObject({ 'גודל פוזיציה': '$512.40' });
  });

  it('lists the costs of an open trade with its details, with no result yet', async () => {
    await mount(gold({ status: 'open', exitPrice: 0, exitDate: null, pnl: 0, commission: 0.7, swap: 0, fees: 0.7, netPnl: -0.7 }));
    expect(strip(RESULT)).toBeNull();
    expect(strip('פרטי עסקה')).toMatchObject({ עמלה: '-$0.70', סוואפ: '$0.00' });
  });

  it('shows no result for a trade that has none', async () => {
    await mount(gold({ pair: 'DAX40', assetClass: 'crypto', contract: undefined, pnl: null, netPnl: null, fees: 3 }));
    expect(strip(RESULT)).toBeNull();
    expect(strip('פרטי עסקה')).toMatchObject({ עמלות: '-$3.00' });
  });
});
