// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeTable from './TradeTable';

const share = (over = {}) => ({
  id: 's1', pair: 'AAPL', assetClass: 'stocks', direction: 'long', status: 'closed', result: 'win',
  entryPrice: 50, exitPrice: 53, quantity: 100, positionSize: 5000, leverage: 1,
  pnl: 300, netPnl: 298, fees: 2,
  entryDate: '2026-01-15T12:00:00Z', exitDate: '2026-01-16T12:00:00Z',
  ...over,
});

let view = null;

/** The P&L cell of the only trade in the table. */
async function pnlCell(trade) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<TradeTable trades={[trade]} accountBalance={10000} onEdit={() => {}} onDelete={() => {}} />);
  });
  view = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
  const column = [...el.querySelectorAll('thead th')].findIndex((th) => th.textContent.includes('P&L'));
  const row = [...el.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(trade.pair));
  return row.children[column].textContent.replace(/[\u200e\u200f\u2066-\u2069]/g, '');
}

describe('a share in the trade table', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  });

  afterEach(async () => {
    await view?.();
    view = null;
  });

  it('shows its P&L', async () => {
    expect(await pnlCell(share())).toBe('+$298.00');
  });

  it('shows it for a ticker of the Tel Aviv exchange too', async () => {
    expect(await pnlCell(share({ pair: 'TEVA.TA', netPnl: -45, result: 'loss' }))).toBe('-$45.00');
  });

  it('still shows no dollars for a currency with no lot spec', async () => {
    expect(await pnlCell(share({ pair: 'EURUSD', assetClass: 'crypto', pnl: null, netPnl: null, result: null }))).toBe('—');
  });
});
