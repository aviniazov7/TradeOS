// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MotionGlobalConfig } from 'framer-motion';
import TradeDetailModal from './TradeDetailModal';

// The chart asks for prices, and has tests of its own.
vi.mock('./TradeChartCard', () => ({ default: () => null }));
vi.mock('./TradeScreenshots', () => ({ default: () => null }));
vi.mock('../../services/exchangeService', () => ({ fetchCandles: vi.fn() }));
vi.mock('../../hooks/useTrades', () => ({ useTrades: () => ({ updateTrade: vi.fn() }) }));

const TRADE = {
  id: 'i1', pair: 'BTCUSD', direction: 'long', assetClass: 'futures_cme', status: 'closed',
  entryPrice: 100000, exitPrice: 101000, stopLoss: 99000, originalStopLoss: 99000, quantity: 0.5, positionSize: 50000,
  contract: { symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' },
  pnl: 500, netPnl: 500, fees: 0, pnlFromExchange: 500, result: 'win', source: 'ibkr_import', timeframe: '',
  entryDate: new Date('2026-12-22T13:30:00Z'), exitDate: new Date('2026-12-22T15:05:00Z'),
};

let root;
let host;
const text = () => document.body.textContent.replace(/[\u200e\u2066-\u2069]/g, '');

async function open(trade) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<TradeDetailModal isOpen onClose={() => {}} trade={trade} />); });
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

describe('details of a trade that came from a broker', () => {
  it('shows an instrument that is not in our list in lots, when it says so', async () => {
    await open(TRADE);
    expect(text()).toContain('לוטים0.5');
    expect(text()).not.toContain('חוזים');
    expect(text()).not.toContain('טווח זמן');
  });

  it('writes the size of a trade that waits for its rate in its own currency', async () => {
    await open({ ...TRADE, pnlFromExchange: undefined, contract: { ...TRADE.contract, currency: 'EUR' } });
    expect(text()).toContain('+500.00 EUR');
    expect(text()).toContain('גודל פוזיציה50,000 EUR');
    expect(text()).not.toContain('$');
  });
});
