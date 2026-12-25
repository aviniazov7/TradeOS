// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import TradeJournal from './TradeJournal';

// A trade that was entered with a limit order, on the page of the journal.

const state = vi.hoisted(() => ({ trades: [], prices: {}, filled: async () => null, updateTrade: null }));
const EMPTY = vi.hoisted(() => ({ obj: {}, arr: [] }));
const journal = vi.hoisted(() => ({ id: 'j1', name: 'A', assetClass: 'crypto' }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'synthetic-user' }, isPremium: true, profile: {} }) }));
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ journals: [journal], activeJournal: journal, activeJournalId: 'j1', addJournal: vi.fn() }),
}));
vi.mock('../../hooks/useTrades', () => ({
  useTrades: () => ({ trades: state.trades, loading: false, addTrade: vi.fn(), addTradesBulk: vi.fn(), updateTrade: state.updateTrade, deleteTrade: vi.fn(async () => {}) }),
}));
vi.mock('../../hooks/useDemoMode', () => ({ useDemoMode: () => ({ active: false, enter: vi.fn(), exit: vi.fn() }) }));
vi.mock('../../hooks/useCustomTradeFields', () => ({ useCustomTradeFields: () => ({ fields: EMPTY.arr, doc: null, ready: true, saveDoc: vi.fn() }) }));
vi.mock('../../hooks/useCryptoPrices', () => ({ useCryptoPrices: () => ({ prices: state.prices }) }));
vi.mock('../../hooks/useStockQuotes', () => ({ useStockQuotes: () => ({ quotes: EMPTY.obj }) }));
vi.mock('../../hooks/useLinkedExchangeBalance', () => ({ useLinkedExchange: () => ({}) }));
vi.mock('../../hooks/useExchangeImport', () => ({ useExchangeImport: () => ({ importTrade: vi.fn() }) }));
vi.mock('../../services/limitFills', () => ({ wasFilled: (trade) => state.filled(trade) }));
vi.mock('./TradeFilters', () => ({ default: () => null }));
vi.mock('./JournalSwitcher', () => ({ default: () => null }));
vi.mock('./JournalSummaryBar', () => ({ default: ({ liveById }) => <div data-testid="floating">{Object.keys(liveById).sort().join()}</div> }));
vi.mock('./DailyLossBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskStatus', () => ({ default: () => null }));
vi.mock('./ExchangeProposals', () => ({ default: () => null }));
vi.mock('./JournalFormModal', () => ({ default: () => null }));

const order = (id, over) => ({
  id, journalId: 'j1', pair: 'BTCUSDT', assetClass: 'crypto', orderType: 'limit', status: 'open', direction: 'long',
  entryPrice: 100, quantity: 2, positionSize: 200, leverage: 1, entryDate: '2026-12-16T09:00:00.000Z', source: 'manual', ...over,
});

let root;
let host;
beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });
beforeEach(() => {
  localStorage.clear();
  Object.assign(state, { trades: [], prices: { BTC: { price: 105 } }, filled: async () => null, updateTrade: vi.fn() });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

const settle = () => act(async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });
async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<LazyMotion features={domAnimation}><MemoryRouter initialEntries={['/journal']}><TradeJournal /></MemoryRouter></LazyMotion>);
  });
  await settle();
}
/** The status of every row of the table, by the name of its strategy. */
const statuses = () => Object.fromEntries([...host.querySelectorAll('tbody tr')]
  .map((row) => [row.textContent.match(/#[a-z]+/)?.[0], row.textContent.match(/Limit ממתין|פתוחה|חלקית|סגורה/)?.[0]]).filter(([name]) => name));
const floating = () => host.querySelector('[data-testid="floating"]').textContent;

describe('a limit order in the journal', () => {
  it('that was filled is an open trade with a floating result, also in profit', async () => {
    state.trades = [order('won', { strategy: '#won' }), order('waits', { strategy: '#waits', entryPrice: 90 })];
    state.filled = async (t) => t.id === 'won';
    await mount();
    expect(statuses()).toEqual({ '#won': 'פתוחה', '#waits': 'Limit ממתין' });
    expect(floating()).toBe('won');
    // Nothing is written to the trades of the user.
    expect(state.updateTrade).not.toHaveBeenCalled();
  });

  it('of an exchange is a position, and so is a trade that was partly closed', async () => {
    state.trades = [
      order('synced', { strategy: '#synced', source: 'bybit' }),
      order('half', { strategy: '#half', status: 'partial', exits: [{ price: 104, percent: 50 }] }),
    ];
    state.filled = vi.fn(async () => false);
    await mount();
    expect(statuses()).toEqual({ '#synced': 'פתוחה', '#half': 'חלקית' });
    expect(floating()).toBe('half,synced');
    expect(state.filled).not.toHaveBeenCalled();
  });

  it('is not called waiting in a market that has no price here', async () => {
    const euro = { pair: 'EURUSD', assetClass: 'futures_cme', contract: { symbol: 'EURUSD', kind: 'cfd', pointValue: 100000, contracts: 0.1 } };
    // Gold is priced in the journal by a coin, which says nothing about an order.
    const gold = { pair: 'XAUUSD', assetClass: 'futures_cme', contract: { symbol: 'XAUUSD', kind: 'cfd', pointValue: 100, contracts: 0.1 }, entryPrice: 4000 };
    state.trades = [order('euro', { ...euro, entryPrice: 1.17, strategy: '#euro' }), order('low', { ...euro, entryPrice: 1.1, strategy: '#low' }), order('gold', { ...gold, strategy: '#gold' })];
    state.prices = { XAU: { price: 4010 } };
    state.filled = async (t) => (t.id === 'low' ? false : null);
    await mount();
    expect(statuses()).toEqual({ '#euro': 'פתוחה', '#low': 'Limit ממתין', '#gold': 'פתוחה' });
  });
});
