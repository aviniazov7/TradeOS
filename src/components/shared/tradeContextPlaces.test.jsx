// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// Where the market context of a trade is shown: both details windows, both
// statistics screens and the Excel file.

const files = vi.hoisted(() => ({ docs: {}, sheets: null }));
vi.mock('../../services/firestoreService', () => ({
  getUserProfile: async () => null,
  getUserCollectionDocs: async (_uid, name) => files.docs[name] || [],
}));
vi.mock('../../services/xlsxSafe', () => ({ buildXlsx: (sheets) => { files.sheets = sheets; return new Uint8Array(); } }));
vi.mock('./Modal', () => ({ default: ({ isOpen, children }) => (isOpen ? <div role="dialog">{children}</div> : null) }));
vi.mock('./CoinIcon', () => ({ default: () => <span /> }));
vi.mock('../journal/TradeScreenshots', () => ({ default: () => null }));
vi.mock('../journal/TradeExcursion', () => ({ default: () => null }));
vi.mock('../journal/TradeChartCard', () => ({ default: () => null }));

import TradeDetailModal from '../journal/TradeDetailModal';
import JournalAnalyticsTab from '../journal/JournalAnalyticsTab';
import BacktestTradeModal from '../backtest/BacktestTradeModal';
import BacktestAnalytics from '../backtest/BacktestAnalytics';
import { computeDashboardStats } from '../../utils/dashboardStats';
import { exportToExcel, loadExportData } from '../../services/exportService';

const CONTEXT = { marketRegime: 'High Volatility', setupType: 'Mean Reversion', directionBias: 'Bullish' };
const LIVE = {
  id: 't1', pair: 'BTCUSDT', direction: 'long', status: 'closed', entryPrice: 100, exitPrice: 115, stopLoss: 90, quantity: 10,
  riskAmount: 100, netPnl: 150, pnl: 150, result: 'win', strategy: 'Pullback', session: 'London', timeframe: '15m',
  entryDate: '2026-03-02T09:00:00.000Z', exitDate: '2026-03-02T11:00:00.000Z',
};
const TEST = { id: 'b1', pair: 'EURUSD', direction: 'long', result: 'win', rResult: 2, strategy: 'Pullback', session: 'London', timeframe: '15m', date: '2026-03-02T09:00:00.000Z' };
const plain = (text) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');

let view;
async function show(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(node); });
  view = { async close() { await act(async () => { root.unmount(); }); el.remove(); } };
  return el;
}

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => { await view?.close(); view = null; });

describe('the details window', () => {
  const line = (el) => el.querySelector('[data-testid="trade-context"]');
  const live = (trade) => show(<TradeDetailModal trade={trade} isOpen onClose={() => {}} />);
  const backtest = (trade) => show(<BacktestTradeModal trade={trade} isOpen onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);

  it('shows the context of a live trade and of a backtest trade', async () => {
    for (const el of [await live({ ...LIVE, ...CONTEXT }), await backtest({ ...TEST, ...CONTEXT })]) {
      expect(plain(line(el).textContent)).toBe('הקשר שוקMarket Regime High VolatilitySetup Type Mean ReversionDirection Bias Bullish');
    }
  });

  it('gives React a key of its own for every section', async () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
    await live(LIVE);
    expect(complaints.mock.calls.map(([message]) => String(message)).filter((m) => m.includes('same key'))).toEqual([]);
    complaints.mockRestore();
  });

  it('has no empty line for an old trade', async () => {
    expect(line(await live(LIVE))).toBeNull();
    expect(line(await backtest(TEST))).toBeNull();
  });
});

describe('the statistics screens', () => {
  const card = (el) => el.querySelector('[data-testid="performance-breakdown"]');
  const groups = (el) => [...card(el).querySelectorAll('[data-testid="breakdown-row"] th')].map((th) => th.textContent);
  const choose = (el, text) => act(async () => { [...card(el).querySelectorAll('button')].find((b) => b.textContent === text).click(); });

  it('the journal splits the trades of the chosen period', async () => {
    const old = { ...LIVE, id: 't0', pair: 'ETHUSDT', entryDate: '2020-01-02T09:00:00.000Z', exitDate: '2020-01-02T10:00:00.000Z' };
    const now = { ...LIVE, ...CONTEXT, entryDate: new Date().toISOString(), exitDate: new Date().toISOString() };
    const page = (period) => (
      <JournalAnalyticsTab trades={[old, now]} period={period} onPeriodChange={() => {}} stats={computeDashboardStats([old, now], 1000, period)}
        activeJournal={{ initialBalance: 1000, exchange: '' }} balanceIsLive={false} displayedCurrentBalance={1000} onFilterJump={() => {}} onAddFirstTrade={() => {}} />
    );
    const all = await show(page('all'));
    await choose(all, 'נכס');
    expect(groups(all).sort()).toEqual(['BTCUSDT', 'ETHUSDT']);
    await view.close();
    const month = await show(page('month'));
    await choose(month, 'Market Regime');
    expect(groups(month)).toEqual(['High Volatility']);
  });

  it('the backtest dashboard splits the trades of the chosen period', async () => {
    const old = { ...TEST, id: 'b0', pair: 'XAUUSD', date: '2020-01-02T09:00:00.000Z' };
    const now = { ...TEST, ...CONTEXT, date: new Date().toISOString() };
    const all = await show(<BacktestAnalytics backtests={[old, now]} period="all" />);
    await choose(all, 'נכס');
    expect(groups(all).sort()).toEqual(['EURUSD', 'XAUUSD']);
    await view.close();
    const month = await show(<BacktestAnalytics backtests={[old, now]} period="month" />);
    await choose(month, 'Setup Type');
    expect(groups(month)).toEqual(['Mean Reversion']);
  });
});

describe('the Excel file', () => {
  it('has the context beside the session, and empty cells for an old trade', async () => {
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => {};
    files.docs = { trades: [LIVE, { ...LIVE, ...CONTEXT }], backtests: [TEST, { ...TEST, ...CONTEXT }] };
    const user = { uid: 'u1', metadata: {} };
    await exportToExcel(user, { ...await loadExportData(user), kinds: ['trades', 'backtests'] });
    const names = ['סשן', 'Market Regime', 'Setup Type', 'Direction Bias'];
    const sheets = files.sheets.filter((sheet) => sheet.rows[0].includes('Market Regime'));
    expect(sheets).toHaveLength(2);
    for (const { rows: [header, old, filled] } of sheets) {
      const at = header.indexOf('סשן');
      expect(header.slice(at, at + 4)).toEqual(names);
      expect(old.slice(at, at + 4)).toEqual(['London', '', '', '']);
      expect(filled.slice(at, at + 4)).toEqual(['London', 'High Volatility', 'Mean Reversion', 'Bullish']);
    }
  });
});
