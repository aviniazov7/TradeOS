// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// The balance that the risk check measures against, for one journal and for several.

const auth = { user: { uid: 'user-a' } };
const main = { id: 'j1', name: 'Bybit', exchange: 'bybit', initialBalance: 1000 };
const second = { id: 'j2', name: 'MEXC', exchange: 'mexc', initialBalance: 0 };
const manual = { id: 'j3', name: 'ידני', exchange: '', initialBalance: 0 };
const wallets = { bybit: 5000, mexc: 300 };
const plan = { id: 'p1', isActive: true, rules: [], maxDailyLoss: 3, maxRiskPerTrade: 1 };

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../contexts/JournalContext', () => ({ useJournalContext: () => ({ activeJournal: main }) }));
vi.mock('../../services/exchangeService', () => ({ fetchExchangeBalance: async (id) => ({ balance: wallets[id] }) }));
vi.mock('../../services/firestoreService', () => ({
  getUserCollectionDocs: async (uid, name) => (name === 'tradingPlans' ? [plan] : []),
  getUserSetting: async (uid, name) => (name === 'exchanges' ? { bybit: { connected: true }, mexc: { connected: true } } : null),
}));
vi.mock('./RiskSupervisor', () => ({ default: () => null }));
vi.mock('../../utils/riskSupervisor', () => ({ superviseRisk: vi.fn(() => ({})) }));

const { superviseRisk } = await import('../../utils/riskSupervisor');
const { default: AnalystInsights } = await import('./AnalystInsights');

const trades = [{ id: 'a', journalId: 'j1', status: 'open' }, { id: 'b', journalId: 'j3', status: 'open' }];
let root;
let el;
const show = (props) => act(async () => { root.render(<AnalystInsights trades={trades} {...props} />); });
const balance = () => superviseRisk.mock.lastCall[2].accountBalance;

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  vi.clearAllMocks();
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

describe('the account that the risk is measured against', () => {
  it('is the open journal in the journal page', async () => {
    await show();
    expect(balance()).toBe(5000);
    expect(el.textContent).toContain('מול היתרה החיה בבורסה');
  });

  it('is the journal that was asked about, and not the open one', async () => {
    await show({ journals: [second] });
    expect(balance()).toBe(300);
  });

  it('is all the money of the journals that were asked about', async () => {
    await show({ journals: [main, second] });
    expect(balance()).toBe(5300);
    expect(el.textContent).toContain('מול היתרות החיות בבורסות');
  });

  it('is unknown when a journal with trades has no balance, and it says which', async () => {
    await show({ journals: [main, manual] });
    expect(balance()).toBe(0);
    await act(async () => { el.querySelector('[aria-expanded="false"]').click(); });
    expect(el.textContent).toContain('אין יתרה ב: ידני. חבר את היומן לבורסה');
  });
});
