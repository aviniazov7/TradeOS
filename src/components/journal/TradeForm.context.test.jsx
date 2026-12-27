// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';

// The market context of a trade: optional, never guessed, never carried over.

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
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: ['Breakout', 'Pullback'], addSetupType: () => {}, removeSetupType: () => {} }),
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
const field = () => [...document.querySelectorAll('span')].find((e) => e.textContent === 'Setup Type')?.closest('.min-w-0');
const chosen = () => field().querySelector('.tt-pick button').textContent.trim();
const choose = (name) => {
  act(() => { field().querySelector('.tt-pick button').click(); });
  act(() => { [...document.querySelectorAll('[data-popover] button, button')].findLast((b) => b.textContent.trim() === name).click(); });
};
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

  it('asks for the setup type, and not for the regime and the bias', () => {
    open();
    openDetails();
    expect(field()).toBeTruthy();
    for (const text of ['הקשר שוק', 'Market Regime', 'Trending', 'High Volatility', 'Direction Bias', 'Bullish', 'Neutral']) {
      expect(document.body.textContent).not.toContain(text);
    }
  });

  it('saves the setup type of a new trade', async () => {
    open();
    openDetails();
    expect(chosen()).toBe('בחר...');
    choose('Pullback');
    await typeEntry('2650.5');
    expect(contextOf(await save())).toEqual({ setupType: 'Pullback' });
  });

  it('is not required: a trade without it is saved in the shape it always had', async () => {
    open();
    await typeEntry('2650.5');
    expect(contextOf(await save())).toEqual({});
  });

  it('adds nothing to an old trade that is opened and saved', async () => {
    open(OLD_TRADE);
    expect(chosen()).toBe('בחר...');
    expect(contextOf(await save())).toEqual({});
  });

  it('leaves the regime and the bias of a saved trade as they are', async () => {
    open({ ...OLD_TRADE, marketRegime: 'Trending', setupType: 'פריצה עם נפח', directionBias: 'Bullish' });
    expect(chosen()).toBe('פריצה עם נפח');
    expect(document.body.textContent).not.toContain('Trending');
    // The two are not in what is written, and the update of a trade leaves out what it does not get.
    expect(contextOf(await save())).toEqual({ setupType: 'פריצה עם נפח' });
  });

  it('stores a setup type that was cleared as empty', async () => {
    open({ ...OLD_TRADE, setupType: 'Breakout' });
    act(() => { document.querySelector('[aria-label="ניקוי Setup Type"]').click(); });
    expect(contextOf(await save())).toEqual({ setupType: '' });
  });

  it('opens the details of a trade whose only detail is a setup type', () => {
    open({ ...OLD_TRADE, strategy: '', session: '', entryDate: null, setupType: 'Breakout' });
    expect(chosen()).toBe('Breakout');
  });

  it('does not carry the setup type to the next trade', async () => {
    open();
    openDetails();
    choose('Pullback');
    await typeEntry('2650.5');
    await save();
    await view.close();
    open();
    openDetails();
    expect(chosen()).toBe('בחר...');
  });
});
