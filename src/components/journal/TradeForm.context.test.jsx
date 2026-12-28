// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';

// The market context of a trade: the form does not ask for it, and an edit does not touch
// what a trade has from before.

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
vi.mock('../../hooks/useUserSetups', () => ({
  useUserSetups: () => ({ allSetups: [], addSetup: () => {}, removeSetup: () => {} }),
}));
vi.mock('../../hooks/useUserMistakes', () => ({
  useUserMistakes: () => ({ allMistakes: [], addMistake: () => {}, removeMistake: () => {} }),
}));
vi.mock('../../hooks/useTradingPlans', () => ({ useTradingPlans: () => ({ plans: [] }) }));
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({
    activeJournal: { id: 'j1', exchange: 'vantage', assetClass: 'futures_cme' },
    activeJournalId: 'j1',
  }),
}));

const KEYS = ['marketRegime', 'setupType', 'directionBias'];
const OLD_TRADE = {
  id: 't1', pair: 'XAUUSD', direction: 'long', assetClass: 'futures_cme', status: 'closed', orderType: 'market',
  contract: { symbol: 'XAUUSD', kind: 'cfd', pointValue: 100, contracts: 1, tickSize: 0.01 },
  entryPrice: 2650, exitPrice: 2660, stopLoss: 2645, strategy: 'Pullback', session: 'London',
  entryDate: new Date(2026, 5, 1, 11), exitDate: new Date(2026, 5, 1, 12), netPnl: 1000, pnl: 1000, result: 'win',
};

let view;
let onSave;
function open(trade) {
  onSave = vi.fn(async () => true);
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(<TradeForm isOpen onClose={() => {}} onSave={onSave} trade={trade} journalAssetClass="futures_cme" />); });
  view = { async close() { await act(async () => { root.unmount(); }); el.remove(); } };
}
const openDetails = () => act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.includes('פרטים נוספים')).click(); });
async function typeEntry(value) {
  const input = document.getElementById('tt-entry');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function save() {
  await act(async () => {
    document.getElementById('trade-ticket-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => { await Promise.resolve(); });
  expect(onSave).toHaveBeenCalledTimes(1);
  return onSave.mock.calls[0][0];
}
const contextOf = (saved) => Object.fromEntries(KEYS.filter((key) => key in saved).map((key) => [key, saved[key]]));

describe('market context in the trade form', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { localStorage.clear(); });
  afterEach(async () => { await view?.close(); view = null; });

  it('is not asked for', () => {
    open();
    openDetails();
    expect(document.body.textContent).toContain('טריגר כניסה');
    for (const text of ['הקשר שוק', 'Market Regime', 'Trending', 'High Volatility', 'Setup Type', 'Direction Bias', 'Bullish', 'Neutral']) {
      expect(document.body.textContent).not.toContain(text);
    }
  });

  it('is not in a new trade that is saved', async () => {
    open();
    await typeEntry('2650.5');
    expect(contextOf(await save())).toEqual({});
  });

  it('adds nothing to an old trade that is opened and saved', async () => {
    open(OLD_TRADE);
    expect(contextOf(await save())).toEqual({});
  });

  it('stays on a trade that has it: an edit does not show it and does not write it', async () => {
    open({ ...OLD_TRADE, marketRegime: 'Trending', setupType: 'פריצה עם נפח', directionBias: 'Bullish' });
    for (const text of ['Trending', 'פריצה עם נפח', 'Bullish']) expect(document.body.textContent).not.toContain(text);
    // The update of a trade leaves out what it does not get.
    expect(contextOf(await save())).toEqual({});
  });
});
