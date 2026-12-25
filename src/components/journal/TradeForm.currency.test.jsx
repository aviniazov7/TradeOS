// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';
import { computeTradeFields, signedTradeR } from '../../utils/calculations';
import { tradeInDollars } from '../../utils/tradeCurrency';

vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: [], addStrategy: () => {}, removeStrategy: () => {} }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: [], addTimeframe: () => {}, removeTimeframe: () => {} }),
}));
vi.mock('../../hooks/useUserTriggers', () => ({
  useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }),
}));
vi.mock('../../hooks/useUserTags', () => ({
  useUserTags: () => ({ allTags: [], addTag: () => {}, removeTag: () => {} }),
}));
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: [], addSetupType: () => {}, removeSetupType: () => {} }),
}));
vi.mock('../../hooks/useUserSetups', () => ({
  useUserSetups: () => ({ allSetups: [], addSetup: () => {}, removeSetup: () => {} }),
}));
vi.mock('../../hooks/useUserMistakes', () => ({
  useUserMistakes: () => ({ allMistakes: [], addMistake: () => {}, removeMistake: () => {} }),
}));
vi.mock('../../hooks/useTradingPlans', () => ({ useTradingPlans: () => ({ plans: [] }) }));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
const JOURNAL = { id: 'fx', exchange: 'vantage', assetClass: 'futures_cme' };
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ activeJournal: JOURNAL, activeJournalId: JOURNAL.id }),
}));
// The exchange rates, as if the server had answered.
const rates = vi.hoisted(() => ({ tables: [], asked: [], listeners: new Set() }));
vi.mock('../../services/fxService', () => ({
  getUsdRates: () => rates.tables,
  loadUsdRates: async (year) => { rates.asked.push(year); },
  subscribeUsdRates: (listener) => { rates.listeners.add(listener); return () => rates.listeners.delete(listener); },
}));

const field = (id) => document.getElementById(id);
const plain = (text) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, '');
const shown = (id) => plain(document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '');
const text = () => plain(document.body.textContent);

async function type(input, value) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

let close = null;
let onSave;
let riskSettings;

async function open(trade) {
  onSave = vi.fn(async () => true);
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<TradeForm isOpen onClose={() => {}} onSave={onSave} trade={trade} journalAssetClass="futures_cme" riskSettings={riskSettings} />);
  });
  close = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
}

async function save() {
  await act(async () => {
    field('trade-ticket-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => { await Promise.resolve(); });
  const data = onSave.mock.calls.at(-1)[0];
  return { ...data, ...computeTradeFields(data) };
}

/** What the live site stored: 0.1 lot, and every amount in the currency of the pair. */
function stored(pair, currency, { entry, stop, exit, pointValue = 100000, ...more }) {
  const trade = {
    id: 't1', journalId: 'fx', pair, direction: 'long', assetClass: 'futures_cme', status: exit ? 'closed' : 'open',
    contract: { symbol: pair, contracts: 0.1, pointValue, tickSize: 0.001, kind: 'cfd', currency },
    entryPrice: entry, stopLoss: stop, originalStopLoss: stop, exitPrice: exit || 0, quantity: 0.1, fees: 0,
    entryDate: new Date(2026, 11, 21, 8), exitDate: exit ? new Date(2026, 11, 21, 12) : null, ...more,
  };
  return { ...trade, ...computeTradeFields(trade) };
}
const usdJpy = (more) => tradeInDollars(stored('USDJPY', 'JPY', { entry: 150, stop: 149, exit: 152, ...more }));

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  rates.tables = [];
  rates.asked = [];
  riskSettings = { riskType: 'percent', riskValue: 1, currentBalance: 10000, balanceKnown: true };
});
afterEach(async () => {
  await close?.();
  close = null;
  localStorage.clear();
});

describe('a pair that pays in yen, on the trade ticket', () => {
  it('shows its profit in dollars, at its own closing price', async () => {
    await open(usdJpy());
    expect(shown('trade-gross')).toBe('+$131.58');
    expect(shown('trade-net')).toBe('+$131.58');
    expect(shown('trade-rate')).toContain('1 USD = 152.00 JPY');
    expect(text()).toContain('$657.89');
    expect(text()).toContain('$10,000.00');
    expect(text()).not.toContain('20,000');
    expect(rates.asked).toEqual([]);
  });

  it('takes the net of the broker, and works out the commission', async () => {
    await open(usdJpy());
    await type(field('tt-net'), '130');
    expect(Number(field('tt-fees').value)).toBeCloseTo(1.5789, 4);
    const trade = await save();
    expect(trade.netPnl).toBeCloseTo(130, 6);
    expect(trade.contract).toMatchObject({ currency: 'USD', quote: 'JPY', contracts: 0.1 });
    expect(trade.contract.pointValue).toBeCloseTo(657.8947, 4);
    // What is saved is read back as it is.
    expect(tradeInDollars(trade)).toBe(trade);
  });

  it('turns the profit at the new price when the exit changes', async () => {
    await open(usdJpy({ exit: 0 }));
    expect(shown('trade-gross')).toBe('—');
    expect(shown('trade-rate')).toBe('');
    // A running trade is priced by its entry: 10,000 yen at 150.
    expect(text()).toContain('$66.67');
    await type(field('tt-exit'), '160');
    expect(shown('trade-gross')).toBe('+$625.00');
    expect(shown('trade-rate')).toContain('160.00');
    const trade = await save();
    expect(trade.pnl).toBeCloseTo(100000 / 160, 6);
    expect(signedTradeR(trade)).toBeCloseTo(10, 6);
  });

  it('measures the risk against the account in dollars', async () => {
    await open(usdJpy());
    // 65.79 dollars of 10,000. It used to be 10,000 yen, a warning of 100%.
    expect(text()).toContain('0.66%');
    expect(text()).not.toContain('100.00%');
  });
});

describe('a cross and an index, on the trade ticket', () => {
  const table = { JPY: { '2026-12-21': 0.00625 }, EUR: { '2026-12-21': 1.07 } };

  it('uses the rate of the day the trade closed', async () => {
    rates.tables = [table];
    await open(stored('GER40', 'EUR', { entry: 24000, stop: 23900, exit: 24200, pointValue: 1, quantity: 2, contract: { symbol: 'GER40', contracts: 2, pointValue: 1, tickSize: 0.1, kind: 'cfd', currency: 'EUR' } }));
    expect(shown('trade-gross')).toBe('+$428.00');
    expect(shown('trade-rate')).toContain('1 EUR = 1.0700 USD');
    expect(rates.asked).toEqual([2026]);
  });

  it('stays in yen until the rate arrives, and does not mix the two', async () => {
    await open(stored('EURJPY', 'JPY', { entry: 163, stop: 162, exit: 165 }));
    expect(shown('trade-gross')).toBe('+20,000.00 JPY');
    expect(shown('trade-costs')).toContain('אין כרגע שער ל-JPY');
    expect(field('tt-net')).toBeNull();
    expect(text()).not.toContain('100.00%');

    await act(async () => {
      rates.tables = [table];
      rates.listeners.forEach((listener) => listener());
    });
    expect(shown('trade-gross')).toBe('+$125.00');
    expect(field('tt-net')).not.toBeNull();
    const trade = await save();
    expect(trade.pnl).toBeCloseTo(125, 8);
    expect(trade.contract).toMatchObject({ currency: 'USD', quote: 'JPY', usdRate: 0.00625 });
  });

  it('is saved in yen when there is no rate at all, and says so', async () => {
    await open(stored('EURJPY', 'JPY', { entry: 163, stop: 162, exit: 165 }));
    const trade = await save();
    expect(trade.pnl).toBeCloseTo(20000, 6);
    expect(trade.contract).toMatchObject({ currency: 'JPY', pointValue: 100000 });
    expect(trade.contract.usdRate).toBeUndefined();
  });

  it('keeps the rate it was saved with while it closes on the same day', async () => {
    rates.tables = [{ JPY: { '2026-12-21': 0.0064, '2026-12-22': 0.0065 } }];
    const saved = tradeInDollars(stored('EURJPY', 'JPY', { entry: 163, stop: 162, exit: 165 }), () => 0.00625);
    await open(saved);
    expect(shown('trade-gross')).toBe('+$125.00');
    expect((await save()).contract.usdRate).toBe(0.00625);
  });
});
