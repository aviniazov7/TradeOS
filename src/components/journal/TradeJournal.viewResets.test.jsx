// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter, useLocation } from 'react-router-dom';
import TradeJournal from './TradeJournal';

// Synthetic data only. 120 closed long trades, so a "long" filter keeps them all.
const makeTrades = (journalId) => Array.from({ length: 120 }, (_, i) => ({
  id: `${journalId}-t${i}`,
  journalId,
  pair: 'BTCUSDT',
  direction: 'long',
  entryPrice: 100,
  exitPrice: 110,
  pnl: 10,
  result: 'win',
  entryDate: `2026-01-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
}));

const state = vi.hoisted(() => ({ journalId: 'j1', trades: {} }));
const EMPTY = vi.hoisted(() => ({ obj: {}, arr: [] }));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'synthetic-user' }, isPremium: true, profile: {} }),
}));

vi.mock('../../contexts/JournalContext', () => {
  const journals = [
    { id: 'j1', name: 'A', assetClass: 'crypto' },
    { id: 'j2', name: 'B', assetClass: 'crypto' },
  ];
  return {
    useJournalContext: () => ({
      journals,
      activeJournal: journals.find((j) => j.id === state.journalId) || null,
      activeJournalId: state.journalId,
      addJournal: vi.fn(),
    }),
  };
});

vi.mock('../../hooks/useTrades', () => ({
  useTrades: (journalId) => ({
    trades: state.trades[journalId] || EMPTY.arr,
    loading: false,
    addTrade: vi.fn(),
    addTradesBulk: vi.fn(),
    updateTrade: vi.fn(),
    deleteTrade: vi.fn(async () => {}),
  }),
}));
vi.mock('../../hooks/useDemoMode', () => ({ useDemoMode: () => ({ active: false, enter: vi.fn(), exit: vi.fn() }) }));
vi.mock('../../hooks/useCustomTradeFields', () => ({
  useCustomTradeFields: () => ({ fields: EMPTY.arr, doc: null, ready: true, saveDoc: vi.fn() }),
}));
vi.mock('../../hooks/useCryptoPrices', () => ({ useCryptoPrices: () => ({ prices: EMPTY.obj }) }));
vi.mock('../../hooks/useStockQuotes', () => ({ useStockQuotes: () => ({ quotes: EMPTY.obj }) }));
vi.mock('../../hooks/useLinkedExchangeBalance', () => ({ useLinkedExchange: () => ({}) }));
vi.mock('../../hooks/useExchangeImport', () => ({ useExchangeImport: () => ({ importTrade: vi.fn() }) }));

// Children reduced to the props these tests read.
vi.mock('./TradeTable', () => ({
  default: ({ trades, selectMode, selectedIds, onToggleSelect, onSortChange }) => (
    <div data-testid="table" data-rows={trades.length} data-select={String(selectMode)} data-selected={selectedIds.size}>
      <button type="button" data-testid="pick-first" onClick={() => onToggleSelect(trades[0].id)}>pick</button>
      <button type="button" data-testid="sort-pnl" onClick={() => onSortChange('pnl')}>sort</button>
    </div>
  ),
}));
vi.mock('./TradeFilters', () => ({
  default: ({ filters, onChange }) => (
    <div data-testid="filters" data-direction={filters.direction}>
      <button type="button" data-testid="filter-long" onClick={() => onChange({ ...filters, direction: 'long' })}>long</button>
    </div>
  ),
}));
vi.mock('./JournalSwitcher', () => ({ default: () => null }));
vi.mock('./JournalSummaryBar', () => ({ default: () => null }));
vi.mock('./DailyLossBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskBanner', () => ({ default: () => null }));
vi.mock('./JournalRiskStatus', () => ({ default: () => null }));
vi.mock('./ExchangeProposals', () => ({ default: () => null }));
vi.mock('./JournalFormModal', () => ({ default: () => null }));
vi.mock('../stocks/StockMarketPanel', () => ({ default: () => null }));
vi.mock('../propfirm/PropFirmPanel', () => ({ default: () => null }));
// Like the real tab, it keeps the first openManage it is drawn with.
vi.mock('./OpenPositionsTab', async () => {
  const { useState } = await vi.importActual('react');
  return {
    default: function ExchangeTab({ openManage }) {
      const [first] = useState(openManage);
      return <div data-testid="exchange-tab" data-manage={String(openManage)} data-first={String(first)} />;
    },
  };
});

function Loc() {
  const { search } = useLocation();
  return <div data-testid="loc">{search}</div>;
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });

let root = null;
let host = null;

beforeEach(() => {
  localStorage.clear();
  state.journalId = 'j1';
  state.trades = { j1: makeTrades('j1'), j2: makeTrades('j2') };
});

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
});

let entry = '/journal';
const tree = () => (
  <MemoryRouter initialEntries={[entry]}>
    <LazyMotion features={domAnimation} strict>
      <TradeJournal />
      <Loc />
    </LazyMotion>
  </MemoryRouter>
);

async function mount(at = '/journal') {
  entry = at;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(tree()); });
}

async function switchJournal(id) {
  state.journalId = id;
  await act(async () => { root.render(tree()); });
}

const $ = (id) => host.querySelector(`[data-testid="${id}"]`);
const click = async (node) => { await act(async () => { node.click(); }); };
const buttonByText = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const rows = () => Number($('table').dataset.rows);
// The tab's code is loaded with a dynamic import. On a cold run that takes
// longer than one tick, so wait until the tab is drawn.
const exchangeTab = () => vi.waitFor(async () => {
  await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
  const node = $('exchange-tab');
  if (!node) throw new Error('the tab is still loading');
  return node;
}, { timeout: 10000, interval: 20 });

describe('TradeJournal view resets', () => {
  it('clears filters on a real journal switch', async () => {
    await mount();
    await click($('filter-long'));
    expect($('filters').dataset.direction).toBe('long');
    await switchJournal('j2');
    expect($('filters').dataset.direction).toBe('');
  });

  it('keeps saved filters when the journal list first loads', async () => {
    localStorage.setItem('tj_filters', JSON.stringify({ direction: 'long' }));
    state.journalId = null;
    await mount();
    await switchJournal('j1');
    expect($('filters').dataset.direction).toBe('long');
  });

  it('shows 50 rows again after the filters or the sort change', async () => {
    await mount();
    expect(rows()).toBe(50);
    await click(buttonByText('טען עוד'));
    expect(rows()).toBe(100);
    await click($('filter-long'));
    expect(rows()).toBe(50);
    await click(buttonByText('טען עוד'));
    expect(rows()).toBe(100);
    await click($('sort-pnl'));
    expect(rows()).toBe(50);
  });

  it('shows 50 rows again after a journal switch', async () => {
    await mount();
    await click(buttonByText('טען עוד'));
    expect(rows()).toBe(100);
    await switchJournal('j2');
    expect(rows()).toBe(50);
  });

  it('drops the selection when the filters change, but not on a sort change', async () => {
    await mount();
    await click(buttonByText('בחירה מרובה'));
    await click($('pick-first'));
    expect($('table').dataset.select).toBe('true');
    expect($('table').dataset.selected).toBe('1');
    await click($('sort-pnl'));
    expect($('table').dataset.selected).toBe('1');
    await click($('filter-long'));
    expect($('table').dataset.select).toBe('false');
    expect($('table').dataset.selected).toBe('0');
  });

  it('drops the selection on a journal switch', async () => {
    await mount();
    await click(buttonByText('בחירה מרובה'));
    await click($('pick-first'));
    await switchJournal('j2');
    expect($('table').dataset.select).toBe('false');
    expect($('table').dataset.selected).toBe('0');
  });

  it('opens the בורסה tab with its connection panel from ?manage=1, once', async () => {
    await mount('/journal?tab=exchange&manage=1');
    expect((await exchangeTab()).dataset.manage).toBe('true');
    expect($('loc').textContent).toBe('?tab=exchange');
    await click(buttonByText('אנליטיקה'));
    expect($('exchange-tab')).toBeNull();
    await click(buttonByText('בורסה'));
    expect((await exchangeTab()).dataset.manage).toBe('false');
  });

  it('opens the בורסה tab as usual without ?manage=1', async () => {
    await mount('/journal?tab=exchange');
    expect((await exchangeTab()).dataset.manage).toBe('false');
  });

  it('draws the בורסה tab open from ?manage=1 even when its code is already loaded', async () => {
    await mount('/journal?tab=exchange');
    await exchangeTab();
    await act(async () => { root.unmount(); });
    host.remove();
    await mount('/journal?tab=exchange&manage=1');
    expect($('exchange-tab').dataset.first).toBe('true');
  });
});
