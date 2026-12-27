// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const state = vi.hoisted(() => ({ backtests: [], add: null, update: null }));

vi.mock('../../contexts/BacktestContext', () => {
  const journal = { id: 'j1', name: 'יומן', pairs: ['EURUSD'] };
  return {
    useBacktestContext: () => ({
      activeJournal: journal, activeJournalId: 'j1', loading: false, journals: [journal], setActiveJournalId: () => {}, addJournal: async () => {},
    }),
  };
});
vi.mock('../../hooks/useBacktests', () => ({
  useBacktests: () => ({
    backtests: state.backtests, loading: false, addBacktest: state.add, updateBacktest: state.update, deleteBacktest: async () => {},
  }),
}));
vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: ['Pullback'], addStrategy: () => {}, removeStrategy: () => {} }),
}));
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: ['Breakout', 'Reversal'], addSetupType: () => {}, removeSetupType: () => {} }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: ['4H'], addTimeframe: () => {}, removeTimeframe: () => {} }),
}));
vi.mock('../../hooks/useUserTriggers', () => ({
  useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }),
}));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null, loading: false }) }));

import BacktestTracker from './BacktestTracker';

const KEYS = ['marketRegime', 'setupType', 'directionBias'];
const OLD_TRADE = {
  id: 'b1', pair: 'EURUSD', direction: 'long', strategy: 'Pullback', trigger: '', timeframe: '4H', session: 'London',
  date: '2026-03-02T09:00:00.000Z', maxR: 2, stopDistancePct: 0.4, rResult: 1.5, result: 'win', notes: '',
};

let view;
function render() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(<BacktestTracker />); });
  view = { unmount() { act(() => { root.unmount(); }); el.remove(); } };
}
const dialog = () => document.querySelector('[role="dialog"]');
const button = (text, within = document) => [...within.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const press = (node) => act(() => { node.click(); });
const openNew = () => press([...document.querySelectorAll('button')].find((b) => /עסקה חדשה|הוסף עסקה ראשונה/.test(b.textContent)));
const openEdit = () => press(document.querySelector('.lucide-pencil').closest('button'));
/** The list of a question, by its name. */
const list = (name) => document.getElementById([...dialog().querySelectorAll('label')].find((l) => l.textContent === name).htmlFor);
const choose = (name, answer) => { press(list(name)); press([...document.querySelectorAll('[role="listbox"] button')].find((b) => b.textContent === answer)); };
const chosen = () => ['מצב השוק', 'הכיוון שציפית לו'].map((name) => list(name).textContent).filter((text) => text !== 'בחר...');
const save = () => act(async () => { dialog().querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
const contextOf = (saved) => Object.fromEntries(KEYS.filter((key) => key in saved).map((key) => [key, saved[key]]));

describe('market context in the backtest form', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { state.backtests = []; state.add = vi.fn(async () => {}); state.update = vi.fn(async () => {}); });
  afterEach(() => { view?.unmount(); view = null; });

  function chooseStrategy() {
    press(button('בחר...', dialog()));
    press(button('Pullback'));
  }

  it('saves the answers of a new trade, and starts the next one without them', async () => {
    render();
    openNew();
    chooseStrategy();
    choose('מצב השוק', 'Range');
    choose('הכיוון שציפית לו', 'Bullish');
    await save();
    expect(state.add).toHaveBeenCalledTimes(1);
    expect(contextOf(state.add.mock.calls[0][0])).toEqual({ marketRegime: 'Range', directionBias: 'Bullish' });
    openNew();
    expect(chosen()).toEqual([]);
  });

  it('the next trade starts on the timeframe of the last one, and on nothing else of it', async () => {
    const timeframe = () => [...dialog().querySelectorAll('button')].map((b) => b.textContent.trim()).find((text) => /^(\d+[mHDW]|\d+ (דק|שע))/.test(text));
    state.backtests = [{ ...OLD_TRADE, timeframe: '15m', createdAt: new Date('2026-12-01') }];
    render();
    openNew();
    expect(dialog().textContent).toContain('15m');
    expect(dialog().textContent).not.toContain('Pullback');
    chooseStrategy();
    await save();
    expect(state.add.mock.calls[0][0]).toMatchObject({ timeframe: '15m', strategy: 'Pullback' });
    openNew();
    expect(timeframe()).toBe('15m');
    expect(dialog().textContent).not.toContain('Pullback');
  });

  it('is not required: a trade without it is saved in the shape it always had', async () => {
    render();
    openNew();
    chooseStrategy();
    await save();
    expect(contextOf(state.add.mock.calls[0][0])).toEqual({});
  });

  it('adds nothing to an old trade that is opened and saved', async () => {
    state.backtests = [OLD_TRADE];
    render();
    openEdit();
    expect(chosen()).toEqual([]);
    await save();
    expect(state.update).toHaveBeenCalledTimes(1);
    const [id, saved] = state.update.mock.calls[0];
    expect(id).toBe('b1');
    expect(contextOf(saved)).toEqual({});
  });

  it('shows the answers of a saved trade, and stores a cleared one as empty', async () => {
    state.backtests = [{ ...OLD_TRADE, marketRegime: 'Trending', setupType: 'Reversal' }];
    render();
    openEdit();
    expect(chosen()).toEqual(['Trending']);
    choose('מצב השוק', 'בחר...');
    await save();
    expect(contextOf(state.update.mock.calls[0][1])).toEqual({ marketRegime: '', setupType: 'Reversal' });
  });

  it('keeps an answer that is not in the list', async () => {
    state.backtests = [{ ...OLD_TRADE, marketRegime: 'Choppy', session: 'Sydney' }];
    render();
    openEdit();
    expect(chosen()).toEqual(['Choppy']);
    await save();
    expect(state.update.mock.calls[0][1]).toMatchObject({ marketRegime: 'Choppy', session: 'Sydney' });
  });

  it('asks before closing when only the context was changed', () => {
    render();
    openNew();
    choose('מצב השוק', 'Low Volatility');
    press(document.querySelector('button[aria-label="סגור"]'));
    expect(document.body.textContent).toContain('לסגור בלי לשמור?');
  });
});

describe('the two steps on a phone', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { view?.unmount(); view = null; });

  it('moving to the second step does not turn the pressed button into the save button', () => {
    // The browser submits the form when the button under the finger has become a
    // submit button by the end of the tap, so the trade was saved on the way.
    render();
    openNew();
    const next = button('הבא', dialog());
    press(next);
    expect(next.isConnected).toBe(false);
    expect(next.type).toBe('button');
    expect(button('הבא', dialog())).toBeUndefined();
    expect(button('הקודם', dialog())).toBeTruthy();
  });
});
