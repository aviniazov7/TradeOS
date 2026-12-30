// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';

// The simulator tab is Premium. A free account sees what it is and how to get
// it, and the chart code is never loaded for it.

const state = vi.hoisted(() => ({ auth: {}, trades: [], loadedCharts: 0 }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../contexts/BacktestContext', () => ({
  useBacktestContext: () => ({
    activeJournal: { id: 'j1', name: 'יומן', pairs: ['BTCUSDT'] }, activeJournalId: 'j1', loading: false,
    journals: [{ id: 'j1', name: 'יומן', pairs: ['BTCUSDT'] }], setActiveJournalId: () => {}, addJournal: async () => {},
  }),
}));
vi.mock('../../hooks/useBacktests', () => ({
  useBacktests: () => ({ backtests: state.trades, loading: false, addBacktest: async () => {}, updateBacktest: async () => {}, deleteBacktest: async () => {}, saveReplayTrade: async () => {} }),
}));
vi.mock('../../hooks/useUserStrategies', () => ({ useUserStrategies: () => ({ allStrategies: [], addStrategy: () => {}, removeStrategy: () => {} }) }));
vi.mock('../../hooks/useUserTimeframes', () => ({ useUserTimeframes: () => ({ allTimeframes: ['4H'], addTimeframe: () => {}, removeTimeframe: () => {} }) }));
vi.mock('../../hooks/useUserTriggers', () => ({ useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }) }));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./replay/ReplayTab', () => {
  state.loadedCharts += 1;
  return { default: ({ journalId, onLeave }) => <div data-testid="replay-tab">{journalId}<button type="button" data-testid="leave" onClick={onLeave} /></div> };
});

import BacktestTracker from './BacktestTracker';

let root;
const Where = () => <output data-testid="where">{useLocation().pathname}</output>;
const find = (id) => document.querySelector(`[data-testid="${id}"]`);
const tab = () => [...document.querySelectorAll('[role="tab"], button')].find((b) => b.textContent.trim() === 'סימולטור');

async function openSimulator(auth) {
  state.auth = { user: { uid: 'u1' }, loading: false, ...auth };
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  await act(async () => { root.render(<MemoryRouter initialEntries={['/backtest']}><BacktestTracker /><Where /></MemoryRouter>); });
  await act(async () => { tab().click(); });
}

describe('the simulator tab', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { state.loadedCharts = 0; state.trades = []; });
  afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('is locked for a free account, without loading the charts', async () => {
    await openSimulator({ profile: { plan: 'free' }, isPremium: false });
    expect(tab().querySelector('svg')).not.toBeNull(); // the crown
    expect(find('simulator-locked').textContent).toContain('Premium');
    expect(find('replay-tab')).toBeNull();
    expect(state.loadedCharts).toBe(0);
    await act(async () => { find('simulator-locked').querySelector('button').click(); });
    expect(find('where').textContent).toBe('/premium');
  });

  it('does not show the lock before the account is known', async () => {
    await openSimulator({ profile: null, isPremium: false });
    expect(find('simulator-locked')).toBeNull();
    expect(find('replay-tab')).toBeNull();
    expect(tab().querySelector('svg')).toBeNull();
  });

  it('opens for a Premium account', async () => {
    await openSimulator({ profile: { plan: 'premium' }, isPremium: true });
    await vi.waitFor(async () => { await act(async () => {}); expect(find('replay-tab')).not.toBeNull(); });
    expect(find('replay-tab').textContent).toBe('j1');
    expect(tab().querySelector('svg')).toBeNull();
    expect(find('simulator-locked')).toBeNull();
  });

  it('covers the header of the page while it is open, and leaves to the trades', async () => {
    await openSimulator({ profile: { plan: 'premium' }, isPremium: true });
    await vi.waitFor(async () => { await act(async () => {}); expect(find('replay-tab')).not.toBeNull(); });
    // Out of sight and out of the way of the Tab key: index.css hides it.
    expect(tab().closest('.under-replay')).not.toBeNull();
    expect(find('replay-tab').closest('.under-replay')).toBeNull();
    await act(async () => { find('leave').click(); });
    expect(find('replay-tab')).toBeNull();
    expect([...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((b) => b.textContent.trim())).not.toContain('סימולטור');
  });

  it('exports a trade with an AI review as one row', async () => {
    state.trades = [{ id: 't1', pair: 'BTCUSDT', direction: 'long', strategy: 'Break', rResult: 0, result: 'breakeven', date: '2026-11-22T13:00:00.000Z', notes: 'נכנסתי מהר\n\nתחקור AI\n• הסטופ צמוד, מתחת לנר' }];
    const save = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await openSimulator({ profile: { plan: 'free' }, isPremium: false });
    await act(async () => { document.querySelector('[aria-label="ייצוא CSV"]').click(); });
    const [, row] = (await save.mock.calls[0][0].text()).split(/\n(?=2026)/);
    expect(row).toBe('2026-11-22T13:00:00.000Z,BTCUSDT,long,,Break,,,,,0,breakeven,"נכנסתי מהר\n\nתחקור AI\n• הסטופ צמוד, מתחת לנר",,,,,,');
  });
});
