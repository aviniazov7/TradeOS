// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter, useLocation } from 'react-router-dom';
import TradeJournal from './TradeJournal';

// Where each kind of journal connects to whoever holds its trades.

const state = vi.hoisted(() => ({ assetClass: 'futures_cme', trades: [], demo: false }));
const EMPTY = vi.hoisted(() => ({ obj: {}, arr: [] }));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'synthetic-user' }, isPremium: true, profile: {} }),
}));
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => {
    const journal = { id: 'j1', name: 'A', assetClass: state.assetClass };
    return { journals: [journal], activeJournal: journal, activeJournalId: 'j1', addJournal: vi.fn() };
  },
}));
vi.mock('../../hooks/useTrades', () => ({
  useTrades: () => ({
    trades: state.trades, loading: false, addTrade: vi.fn(), addTradesBulk: vi.fn(), updateTrade: vi.fn(), deleteTrade: vi.fn(async () => {}),
  }),
}));
vi.mock('../../hooks/useDemoMode', () => ({ useDemoMode: () => ({ active: state.demo, enter: vi.fn(), exit: vi.fn() }) }));
vi.mock('../../hooks/useCustomTradeFields', () => ({
  useCustomTradeFields: () => ({ fields: EMPTY.arr, doc: null, ready: true, saveDoc: vi.fn() }),
}));
vi.mock('../../hooks/useCryptoPrices', () => ({ useCryptoPrices: () => ({ prices: EMPTY.obj }) }));
vi.mock('../../hooks/useStockQuotes', () => ({ useStockQuotes: () => ({ quotes: EMPTY.obj }) }));
vi.mock('../../hooks/useLinkedExchangeBalance', () => ({ useLinkedExchange: () => ({}) }));
vi.mock('../../hooks/useExchangeImport', () => ({ useExchangeImport: () => ({ importTrade: vi.fn() }) }));

vi.mock('./TradeTable', () => ({ default: ({ trades }) => <div data-testid="table" data-rows={trades.length} /> }));
vi.mock('./TradeFilters', () => ({ default: () => null }));
vi.mock('./JournalSwitcher', () => ({ default: () => null }));
vi.mock('./JournalSummaryBar', () => ({ default: () => null }));
vi.mock('./DailyLossBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskStatus', () => ({ default: () => null }));
vi.mock('./ExchangeProposals', () => ({ default: () => null }));
vi.mock('./JournalFormModal', () => ({ default: () => null }));
vi.mock('../stocks/StockMarketPanel', () => ({ default: () => null }));
vi.mock('../propfirm/PropFirmPanel', () => ({ default: () => null }));
vi.mock('./OpenPositionsTab', () => ({ default: () => <div data-testid="exchange-tab" /> }));
vi.mock('../exchange/BrokerConnections', () => ({
  default: ({ journalId, trades, onImportBulk }) => (
    <div data-testid="broker-tab" data-journal={journalId} data-trades={trades.map((t) => t.id).join()} data-imports={typeof onImportBulk} />
  ),
}));

function Loc() {
  const { search } = useLocation();
  return <div data-testid="loc">{search}</div>;
}

let root;
let host;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });
beforeEach(() => {
  localStorage.clear();
  Object.assign(state, { assetClass: 'futures_cme', trades: [], demo: false });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

const settle = async () => { await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); }); };
async function mount(at = '/journal') {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <LazyMotion features={domAnimation} strict>
          <TradeJournal />
          <Loc />
        </LazyMotion>
      </MemoryRouter>,
    );
  });
  await settle();
}
const $ = (id) => host.querySelector(`[data-testid="${id}"]`);
const button = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const click = async (node) => { await act(async () => { node.click(); }); await settle(); };

describe('connecting a futures and forex journal', () => {
  it('starts from the empty journal and opens the brokers', async () => {
    await mount();
    expect(host.textContent).toContain('חבר את MetaTrader 5 והעסקאות ייכנסו לבד');
    expect(host.textContent).not.toContain('סייר עם נתוני דמו');
    await click(button('חיבור ברוקר'));
    expect($('loc').textContent).toBe('?tab=broker');
    expect($('broker-tab').dataset).toMatchObject({ journal: 'j1', imports: 'function' });
    expect($('exchange-tab')).toBeNull();
  });

  it('opens the brokers from an old link to the exchange', async () => {
    await mount('/journal?tab=exchange&manage=1');
    expect($('broker-tab')).not.toBeNull();
    expect($('exchange-tab')).toBeNull();
  });

  it('compares a report with the real trades only', async () => {
    state.trades = [{ id: 'real', journalId: 'j1', pair: 'XAUUSD', direction: 'long', entryPrice: 1, entryDate: '2026-12-01T10:00:00.000Z', pnl: 5 }];
    await mount('/journal?tab=broker');
    expect($('broker-tab').dataset.trades).toBe('real');
  });

  it('gives a crypto journal its exchange and a stock journal neither', async () => {
    state.assetClass = 'crypto';
    await mount('/journal?tab=broker');
    expect($('exchange-tab')).not.toBeNull();
    expect(button('ברוקר')).toBeUndefined();
    await act(async () => { root.unmount(); });
    host.remove();

    state.assetClass = 'stocks';
    await mount('/journal?tab=broker');
    expect($('broker-tab')).toBeNull();
    expect($('exchange-tab')).toBeNull();
    expect(button('חיבור ברוקר')).toBeUndefined();
    expect(host.textContent).toContain('התחל לתעד את העסקאות שלך');
  });
});
