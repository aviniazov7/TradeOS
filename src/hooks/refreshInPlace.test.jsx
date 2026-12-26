// @vitest-environment happy-dom
// The page is pulled down: every hook asks for its data again. What is on the screen stays
// there until the answer comes, with no loading state, and also when no answer comes.
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const api = vi.hoisted(() => {
  const names = ['getConnectedExchanges', 'fetchTerminalSnapshot', 'fetchExchangeBalance', 'syncExchangeTrades', 'syncOpenPositions',
    'getUserSetting', 'getOpenTrades', 'fetchStockQuotes', 'fetchInsiderTrades', 'fetchPrices', 'fetchSpotQuotes', 'fetchPerpMarks',
    'fetchMarkets', 'fetchHolders', 'fetchLeaderboard', 'fetchActivity', 'fetchPositions', 'quotes'];
  return Object.fromEntries(names.map((name) => [name, vi.fn()]));
});
const user = { uid: 'u1' };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('../services/exchangeService', () => api);
vi.mock('../services/firestoreService', () => api);
vi.mock('../services/stocksApi', () => api);
vi.mock('../services/insiderApi', () => api);
vi.mock('../services/coingeckoApi', () => ({ ...api, transformPriceData: (data) => data }));
vi.mock('../services/bybitDirect', () => api);
vi.mock('../services/polymarketService', () => api);

const { refreshData } = await import('../utils/pageRefresh');
const { useWorkerQuotes } = await import('./useWorkerQuotes');
const { useMarketQuotes } = await import('./useMarketQuotes');
const { useInsiderTrades } = await import('./useInsiderTrades');
const { useCryptoPrices } = await import('./useCryptoPrices');
const { useLinkedExchange, useLinkedJournals } = await import('./useLinkedExchangeBalance');
const { useTerminalData } = await import('./useTerminalData');
const { useConnectedExchanges } = await import('./useExchangeConnected');
const { useExchangeProposals } = await import('./useExchangeProposals');
const { useMarketHolders, usePolymarkets } = await import('./usePolymarkets');
const { usePolymarketLeaderboard } = await import('./usePolymarketLeaderboard');
const { useWalletActivity } = await import('./useWalletActivity');
const { useWalletPositions } = await import('./useWalletPositions');

const COINS = ['BTC'];
const STOCKS = ['SPY'];
const BTC = ['BTC'];
const JOURNALS = [{ id: 'j1', exchange: 'bybit' }];
const wallets = (n) => ({ rows: Array.from({ length: n }, (_, i) => ({ rank: i + 1, wallet: `0x${String(i + 1).padStart(40, '0')}`, pnl: 1000 - i, volume: 20_000, name: null })), nextCursor: null });
const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: i, currentValue: 10 + i }));

// name, the hook, its request, two answers, and what the screen reads from it.
const HOOKS = [
  ['prices in the header', () => useWorkerQuotes('/cx/quotes', COINS), 'quotes', { BTC: { price: 1 } }, { BTC: { price: 2 } }, (s) => s.prices.BTC?.price, [1, 2]],
  ['stocks, bonds and currencies', () => useMarketQuotes(STOCKS), 'fetchStockQuotes', { SPY: { price: 1 } }, { SPY: { price: 2 } }, (s) => s.quotes.SPY?.price, [1, 2]],
  ['trades of insiders', () => useInsiderTrades(), 'fetchInsiderTrades', { trades: rows(1), error: null }, { trades: rows(2), error: null }, (s) => s.trades.length, [1, 2]],
  ['prices of holdings', () => useCryptoPrices({ symbols: BTC }), 'fetchPrices', { BTC: 1 }, { BTC: 2 }, (s) => s.prices.BTC, [1, 2]],
  ['open positions', () => useTerminalData(), 'fetchTerminalSnapshot', { positions: rows(1), orders: [] }, { positions: rows(2), orders: [] }, (s) => s.snapshots.bybit?.positions.length, [1, 2]],
  ['connected exchanges', () => useConnectedExchanges(), 'getConnectedExchanges', ['bybit'], ['bybit', 'okx'], (s) => s?.length, [1, 2]],
  ['trades to import', () => useExchangeProposals('bybit'), 'syncExchangeTrades', rows(1), rows(2), (s) => s.rows.length, [1, 2]],
  ['markets on Polymarket', () => usePolymarkets(), 'fetchMarkets', rows(1), rows(2), (s) => s.markets.length, [1, 2]],
  ['holders of a market', () => useMarketHolders('c1'), 'fetchHolders', rows(1), rows(2), (s) => s.holders.length, [1, 2]],
  ['leaders on Polymarket', () => usePolymarketLeaderboard('overall'), 'fetchLeaderboard', wallets(3), wallets(4), (s) => s.rows.length, [3, 4]],
  ['history of a wallet', () => useWalletActivity('0x1'), 'fetchActivity', rows(1), rows(2), (s) => s.activity.length, [1, 2]],
  ['positions of a wallet', () => useWalletPositions('0x1'), 'fetchPositions', rows(1), rows(2), (s) => s.positions.length, [1, 2]],
];

let root;
let seen;
function Probe({ use }) {
  const state = use();
  useEffect(() => { seen.push(state); });
  return null;
}
const settle = async () => { for (let i = 0; i < 8; i += 1) await act(async () => { await Promise.resolve(); }); };
async function mount(use) {
  root = createRoot(document.createElement('div'));
  await act(async () => { root.render(<Probe use={use} />); });
  await settle();
}
const last = () => seen[seen.length - 1];

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  seen = [];
  Object.values(api).forEach((call) => { call.mockReset(); call.mockResolvedValue([]); });
  api.getConnectedExchanges.mockResolvedValue(['bybit']);
  api.getUserSetting.mockResolvedValue({ bybit: { connected: true } });
  api.fetchSpotQuotes.mockResolvedValue(null);
  api.fetchPerpMarks.mockResolvedValue({});
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: () => api.quotes() })));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a refresh in place', () => {
  it.each(HOOKS)('%s', async (name, use, request, first, second, read, [was, is]) => {
    const ask = api[request];
    ask.mockResolvedValue(first);
    await mount(use);
    expect(read(last())).toBe(was);
    const asked = ask.mock.calls.length;

    let answer;
    ask.mockImplementation(() => new Promise((done) => { answer = done; }));
    const from = seen.length;
    let refresh;
    await act(async () => { refresh = refreshData(); });
    await settle();
    expect(ask).toHaveBeenCalledTimes(asked + 1);
    for (const state of seen.slice(from)) expect(read(state)).toBe(was);
    if (request !== 'syncExchangeTrades') expect(last()?.loading || false).toBe(false);

    await act(async () => { answer(second); await refresh; });
    expect(read(last())).toBe(is);

    ask.mockRejectedValue(new Error('offline'));
    api.syncOpenPositions.mockRejectedValue(new Error('offline'));
    await act(async () => { await refreshData(); });
    expect(ask).toHaveBeenCalledTimes(asked + 2);
    expect(read(last())).toBe(is);
  });

  it.each([
    ['balance of one exchange', () => useLinkedExchange('bybit'), (s) => s.balance],
    ['balance of every journal', () => useLinkedJournals(JOURNALS), (s) => s.balances.j1],
  ])('%s', async (name, use, read) => {
    api.fetchExchangeBalance.mockResolvedValue({ balance: 100, equity: 100 });
    await mount(use);
    expect(read(last())).toBe(100);
    let answer;
    api.fetchExchangeBalance.mockImplementation(() => new Promise((done) => { answer = done; }));
    let refresh;
    await act(async () => { refresh = refreshData(); });
    await settle();
    expect(read(last())).toBe(100);
    await act(async () => { answer({ balance: 120, equity: 120 }); await refresh; });
    expect(read(last())).toBe(120);
  });

  it('asks nothing after the page is closed', async () => {
    api.fetchStockQuotes.mockResolvedValue({ SPY: { price: 1 } });
    await mount(() => useMarketQuotes(STOCKS));
    await act(async () => { root.render(null); });
    await refreshData();
    expect(api.fetchStockQuotes).toHaveBeenCalledTimes(1);
  });
});
