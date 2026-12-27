// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// The entry, the stop, the target and the exit of a backtest trade that is typed
// in by hand, and what they fill in by themselves.

const state = vi.hoisted(() => ({ trades: [], add: null, update: null }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null, loading: false }) }));
vi.mock('../../contexts/BacktestContext', () => ({
  useBacktestContext: () => ({
    activeJournal: { id: 'j1', name: 'יומן', pairs: ['XAUUSD'] }, activeJournalId: 'j1', loading: false,
    journals: [{ id: 'j1', name: 'יומן', pairs: ['XAUUSD'] }], setActiveJournalId: () => {}, addJournal: async () => {},
  }),
}));
vi.mock('../../hooks/useBacktests', () => ({
  useBacktests: () => ({ backtests: state.trades, loading: false, addBacktest: state.add, updateBacktest: state.update, deleteBacktest: async () => {} }),
}));
vi.mock('../../hooks/useUserStrategies', () => ({ useUserStrategies: () => ({ allStrategies: ['Break'], addStrategy: () => {}, removeStrategy: () => {} }) }));
vi.mock('../../hooks/useUserTimeframes', () => ({ useUserTimeframes: () => ({ allTimeframes: ['5m'], addTimeframe: () => {}, removeTimeframe: () => {} }) }));
vi.mock('../../hooks/useUserTriggers', () => ({ useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }) }));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import BacktestTracker from './BacktestTracker';

const trade = (patch) => ({ id: 't1', pair: 'XAUUSD', direction: 'short', strategy: 'Break', timeframe: '5m', rResult: 2, stopDistancePct: 0.1, maxR: 3, result: 'win', date: '2026-02-10T13:00:00.000Z', ...patch });

let root;
const field = (key) => document.querySelector(`#bt-${key}`);
const numbered = (label) => [...document.querySelectorAll('form label')].find((l) => l.textContent === label).parentElement.querySelector('input');
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
const press = (el) => act(async () => { el.click(); });
const type = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const submit = () => press([...document.querySelectorAll('button[type="submit"]')].at(-1));
const numbers = () => ({ r: numbered('R Result').value, stop: numbered('Stop %').value });

async function edit(patch) {
  state.trades = [trade(patch)];
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(<BacktestTracker />); });
  await press(document.querySelector('tbody tr'));
  await press(button('עריכה'));
}

describe('the prices of a backtest trade', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { state.add = vi.fn(async () => {}); state.update = vi.fn(async () => {}); });
  afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

  it('fill in the stop and the R of a trade that has none, and are saved', async () => {
    await edit({ rResult: null, stopDistancePct: 0, result: 'win' });
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4405');
    expect(numbers()).toEqual({ r: '', stop: '0.114' });
    await type(field('exitPrice'), '4410');
    expect(numbers()).toEqual({ r: '-2', stop: '0.114' });
    await submit();
    const [id, saved] = state.update.mock.calls[0];
    expect(id).toBe('t1');
    expect(saved).toMatchObject({ entryPrice: 4400, stopLoss: 4405, exitPrice: 4410, rResult: -2, stopDistancePct: 0.114, result: 'loss' });
    expect(saved).not.toHaveProperty('takeProfit');
  });

  it('do not replace a result that is already there, and offer their own', async () => {
    await edit();
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4405');
    await type(field('exitPrice'), '4380');
    expect(numbers()).toEqual({ r: '2', stop: '0.1' });
    const offer = [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('לפי המחירים'));
    expect(offer.map((b) => b.textContent)).toEqual(['לפי המחירים: 4R', 'לפי המחירים: 0.114%']);
    await press(offer[0]);
    expect(numbers()).toEqual({ r: '4', stop: '0.1' });
  });

  it('keep a result of zero', async () => {
    await edit({ rResult: 0, result: 'breakeven' });
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4405');
    await type(field('exitPrice'), '4380');
    await submit();
    expect(state.update.mock.calls[0][1]).toMatchObject({ rResult: 0, result: 'breakeven' });
  });

  it('say when the stop is on the wrong side, and may stay empty', async () => {
    await edit();
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4395');
    expect(document.querySelector('#bt-prices-problem').textContent).toBe('ב-Short הסטופ צריך להיות מעל לכניסה.');
    await type(field('entryPrice'), '');
    await type(field('stopLoss'), '');
    expect(document.querySelector('#bt-prices-problem')).toBeNull();
    await submit();
    for (const key of ['entryPrice', 'stopLoss', 'takeProfit', 'exitPrice']) expect(state.update.mock.calls[0][1]).not.toHaveProperty(key);
  });

  it('are drawn as a line, once there is a stop and somewhere to go', async () => {
    const line = () => document.querySelector('[data-testid="trade-line"]');
    await edit();
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4405');
    expect(line()).toBeNull();
    await type(field('takeProfit'), '4375');
    expect(line().getAttribute('aria-label')).toBe('סיכון 1R, יעד 5R');
    await type(field('exitPrice'), '4405');
    expect(line().getAttribute('aria-label')).toBe('סיכון 1R, יעד 5R, יציאה -1R');
  });

  it('leave the form in two halves: the trade and its market, then how it went', async () => {
    await edit();
    const [entry, outcome] = document.querySelector('form').firstElementChild.children;
    const has = (half, selector) => half.querySelector(selector) !== null;
    for (const name of ['טריגר כניסה', 'סשן', 'מצב השוק', 'הכיוון שציפית לו']) {
      expect(entry.textContent).toContain(name);
      expect(outcome.textContent).not.toContain(name);
    }
    expect(has(outcome, '#bt-entryPrice') && has(outcome, '#bt-notes')).toBe(true);
    expect(has(entry, '#bt-notes')).toBe(false);
    // The trigger says it already.
    expect(entry.textContent).not.toContain('סטאפ');
  });

  it('of the simulator are not in the form, and stay as they were', async () => {
    await edit({ source: 'replay', entryPrice: 4400, stopLoss: 4405, exitPrice: 4390 });
    expect(field('entryPrice')).toBeNull();
    await submit();
    expect(state.update.mock.calls[0][1]).not.toHaveProperty('entryPrice');
  });
});
