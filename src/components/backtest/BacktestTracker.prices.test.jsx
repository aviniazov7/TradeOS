// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// The entry, the stop, the target and the exit of a backtest trade that is typed
// in by hand, and what they fill in by themselves.

const state = vi.hoisted(() => ({ trades: [], add: null, update: null, journal: null }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null, loading: false }) }));
vi.mock('../../contexts/BacktestContext', () => ({
  useBacktestContext: () => ({
    activeJournal: state.journal, activeJournalId: 'j1', loading: false,
    journals: [state.journal], setActiveJournalId: () => {}, addJournal: async () => {},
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

import toast from 'react-hot-toast';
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
  beforeEach(() => {
    state.add = vi.fn(async () => {}); state.update = vi.fn(async () => {});
    state.journal = { id: 'j1', name: 'יומן', pairs: ['XAUUSD'], advanced: true };
    toast.error.mockClear();
  });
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

  it('say nothing about a stop that was only rounded', async () => {
    await edit({ rResult: 6, stopDistancePct: 0.09 });
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4404');
    await type(field('exitPrice'), '4375');
    const offer = [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('לפי המחירים'));
    expect(offer.map((b) => b.textContent)).toEqual(['לפי המחירים: 6.25R']);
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

  it('come with the links to a chart, called the same in the table, the trade and the form', async () => {
    state.trades = [trade({ entryChartUrl: 'https://www.tradingview.com/x/AbCdEf12/', managementChartUrl: 'https://www.tradingview.com/x/AbCdEf13/' })];
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => { root.render(<BacktestTracker />); });
    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent)).toContain('גרף');
    await press(document.querySelector('tbody tr'));
    for (const name of ['גרף כניסה', 'גרף ניהול']) expect(document.body.textContent).toContain(name);
    await press(button('עריכה'));
    for (const name of ['גרף כניסה', 'גרף ניהול']) expect(numbered(name)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/צ.ארט/);
  });

  it('leave the form in two halves: the trade, then how it went', async () => {
    await edit();
    const [entry, outcome] = document.querySelector('form').firstElementChild.children;
    const has = (half, selector) => half.querySelector(selector) !== null;
    for (const name of ['טריגר כניסה', 'תאריך ושעה', 'טווח זמן', 'סשן']) {
      expect(entry.textContent).toContain(name);
      expect(outcome.textContent).not.toContain(name);
    }
    expect(has(outcome, '#bt-entryPrice') && has(outcome, '#bt-notes')).toBe(true);
    expect(has(entry, '#bt-notes')).toBe(false);
  });

  it('take several exits, measure each, and save them with their average', async () => {
    await edit({ rResult: null, stopDistancePct: 0 });
    await type(field('entryPrice'), '4400');
    await type(field('stopLoss'), '4404');
    await type(field('exitPrice'), '4376');
    expect(numbers().r).toBe('6');
    await press(button('עוד יציאה'));
    expect(field('exitPrice')).toBeNull();
    // The one that was typed stays, and the next is ready to be typed.
    expect(document.activeElement).toBe(field('exit-price-1'));
    expect(field('exit-percent-0').value).toBe('50');
    expect(field('exit-price-0').value).toBe('4376');
    // The size of the last one is not typed: it is what is left.
    expect(field('exit-percent-1')).toBeNull();
    expect(numbers().r).toBe('');
    await submit();
    expect(toast.error).toHaveBeenCalledWith('חסר מחיר באחת היציאות.');
    expect(state.update).not.toHaveBeenCalled();
    await type(field('exit-price-1'), '4328');
    expect(numbers().r).toBe('12');
    const box = document.querySelector('[data-testid="trade-exits"]');
    expect(box.textContent).toContain('ממוצע 4352');
    expect(box.textContent).toContain('6R');
    expect(box.textContent).toContain('18R');
    await type(field('exit-percent-0'), '75');
    expect(numbers().r).toBe('9');
    await submit();
    expect(state.update.mock.calls[0][1]).toMatchObject({
      entryPrice: 4400, stopLoss: 4404, exitPrice: 4364, rResult: 9, result: 'win',
      exits: [{ price: 4376, percent: 75 }, { price: 4328, percent: 25 }],
    });
  });

  it('show the exits of a saved trade, and go back to one', async () => {
    await edit({ entryPrice: 4400, stopLoss: 4404, exitPrice: 4352, rResult: 12, exits: [{ price: 4376, percent: 50 }, { price: 4328, percent: 50 }] });
    expect([field('exit-price-0').value, field('exit-price-1').value]).toEqual(['4376', '4328']);
    await press(document.querySelector('[aria-label="להסיר את יציאה 2"]'));
    expect(field('exitPrice').value).toBe('4376');
    expect(numbers().r).toBe('6');
    await submit();
    expect(state.update.mock.calls[0][1]).toMatchObject({ exitPrice: 4376, exits: null, rResult: 6 });
  });

  it('are not asked for in a regular journal', async () => {
    state.journal = { ...state.journal, advanced: false };
    await edit();
    expect(document.querySelector('[data-testid="trade-prices"]')).toBeNull();
    for (const name of ['R Result', 'Max R', 'Stop %']) expect(numbered(name)).toBeTruthy();
    await submit();
    expect(state.update.mock.calls[0][1]).toMatchObject({ rResult: 2, stopDistancePct: 0.1, maxR: 3 });
    expect(state.update.mock.calls[0][1]).not.toHaveProperty('exits');
  });

  it('that are already on a trade show in a regular journal too, and stay', async () => {
    state.journal = { ...state.journal, advanced: false };
    await edit({ entryPrice: 4400, stopLoss: 4404, exitPrice: 4392 });
    expect(field('entryPrice').value).toBe('4400');
    await submit();
    expect(state.update.mock.calls[0][1]).toMatchObject({ entryPrice: 4400, stopLoss: 4404, exitPrice: 4392 });
  });

  it('go on in a journal that had them before there was a choice', async () => {
    state.journal = { id: 'j1', name: 'יומן', pairs: ['XAUUSD'] };
    state.trades = [trade({ entryPrice: 4400, stopLoss: 4404 })];
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => { root.render(<BacktestTracker />); });
    await press([...document.querySelectorAll('button')].find((b) => b.textContent.includes('עסקה חדשה')));
    expect(field('entryPrice').value).toBe('');
  });

  it('of the simulator are not in the form, and stay as they were', async () => {
    await edit({ source: 'replay', entryPrice: 4400, stopLoss: 4405, exitPrice: 4390 });
    expect(field('entryPrice')).toBeNull();
    await submit();
    expect(state.update.mock.calls[0][1]).not.toHaveProperty('entryPrice');
  });
});
