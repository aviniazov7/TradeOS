// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// Economic news on a backtest trade outside the simulator: added in the form,
// and seen in the table, on the cards of a phone and in the exported file.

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
vi.mock('../../hooks/useUserTimeframes', () => ({ useUserTimeframes: () => ({ allTimeframes: ['4H'], addTimeframe: () => {}, removeTimeframe: () => {} }) }));
vi.mock('../../hooks/useUserTriggers', () => ({ useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }) }));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../data/econNews.json', () => ({
  default: {
    updated: '2026-12-22',
    from: { USD: '2010-05-01', other: '2024-01-01' },
    events: {
      claims: [['2026-12-03T13:30Z', 190], ['2026-12-10T13:30Z', 200]],
      cpi: [['2026-11-10T13:30Z', 0.4, 3, 0.1, 2.9], ['2026-12-10T13:30Z', 0.3, 3.1, 0.2, 2.8]],
    },
  },
}));

import BacktestTracker from './BacktestTracker';

const CPI = { kind: 'cpi', at: '2026-12-10T13:30:00.000Z', values: [0.3, 3.1, 0.2, 2.8], previous: [0.4, 3, 0.1, 2.9] };
const CLAIMS = { kind: 'claims', at: '2026-12-10T13:30:00.000Z', values: [200], previous: [190] };
const trade = (patch) => ({ id: 't1', pair: 'XAUUSD', direction: 'long', strategy: 'Break', rResult: 2, result: 'win', date: '2026-12-10T13:00:00.000Z', ...patch });

let root;
const find = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (name) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === name);
const press = (el) => act(async () => { el.click(); });
const chips = (el) => [...el.querySelectorAll('[data-testid="trade-news-chips"] [dir="ltr"]')].map((x) => x.textContent);
/** The rows of the list in the form, and which of them are on the trade. */
const rows = () => [...find('news-picker').querySelectorAll('li')].map((li) => li.dataset.news);
const added = () => [...find('news-picker').querySelectorAll('li')].filter((li) => li.querySelector('[aria-pressed="true"]')).map((li) => li.dataset.news);
const toggle = (kind) => press(find('news-picker').querySelector(`[data-news="${kind}"] [aria-pressed]`));
/** The line that says how many there are, and opens the list. */
const line = () => find('news-picker').querySelector('[aria-expanded]');
const loaded = async () => {
  await vi.waitFor(async () => { await act(async () => {}); expect(find('news-picker')).not.toBeNull(); });
  if (line()) await press(line());
};
const submit = () => press([...document.querySelectorAll('button[type="submit"]')].at(-1));

async function open() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(<BacktestTracker />); });
}
/** The form, from the details window of the first trade. */
async function edit() {
  await open();
  await press(document.querySelector('tbody tr'));
  await press(button('עריכה'));
  await loaded();
}
async function moveTo(day) {
  const input = [...document.querySelectorAll('label')].find((l) => l.textContent === 'תאריך').parentElement.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, day);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('economic news on a backtest trade', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-10T15:00:00Z'), toFake: ['Date'] });
    Object.assign(state, { trades: [], add: vi.fn(async () => {}), update: vi.fn(async () => {}) });
  });
  afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; vi.useRealTimers(); vi.restoreAllMocks(); });

  it('are offered by the day of the trade, and saved when the user adds them', async () => {
    await open();
    await press(button('הוסף עסקה ראשונה') || button('עסקה חדשה'));
    await loaded();
    expect(rows()).toEqual(['cpi', 'claims']);
    expect(added()).toEqual([]);
    await toggle('cpi');
    expect(added()).toEqual(['cpi']);
    expect(state.add).not.toHaveBeenCalled(); // a press on a row does not send the form
    await press([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'בחר אסטרטגיה...' || b.textContent.trim() === 'בחר...'));
    await press([...document.querySelectorAll('[data-popover] button, [data-popover] [role="option"]')].find((b) => b.textContent.trim() === 'Break'));
    await submit();
    expect(state.add).toHaveBeenCalledWith(expect.objectContaining({ pair: 'XAUUSD', news: [CPI] }));
  });

  it('take one line until it is pressed, which says how many are on the trade', async () => {
    state.trades = [trade()];
    await edit();
    expect(line().textContent).toBe('חדשות כלכליות באותו יום2');
    await toggle('cpi');
    expect(line().textContent).toBe('חדשות כלכליות באותו יום1 בעסקה');
    await press(line());
    expect(line().getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toEqual([]);
  });

  it('stay behind when the trade is moved to another day, but only once it is saved', async () => {
    state.trades = [trade({ news: [CPI] })];
    await edit();
    expect(added()).toEqual(['cpi']);
    await moveTo('03/12/2026');
    expect(rows()).toEqual(['claims']);
    expect(added()).toEqual([]);
    await moveTo('10/12/2026');
    expect(added()).toEqual(['cpi']);
    await moveTo('03/12/2026');
    await submit();
    expect(state.update).toHaveBeenCalledWith('t1', expect.objectContaining({ news: [] }));
  });

  it('say so when a day has none, or is not in the table', async () => {
    state.trades = [trade({ date: '2026-12-14T13:00:00.000Z' })];
    await edit();
    expect(find('news-picker').textContent).toContain('אין ביום הזה חדשות חשובות.');
    await moveTo('14/12/2009');
    expect(find('news-picker').textContent).toContain('אין לנו נתוני חדשות לתאריך הזה.');
  });

  it('are kept as they were when something else is edited in a trade of the simulator', async () => {
    // It was open for two days, and closed before the claims came out.
    const news = [CPI, { kind: 'claims', at: '2026-12-11T13:30:00.000Z', values: [], previous: [200] }];
    state.trades = [trade({ source: 'replay', exitDate: '2026-12-11T13:00:00.000Z', news })];
    await edit();
    expect(added()).toEqual(['cpi', 'claims']);
    await submit();
    expect(state.update).toHaveBeenCalledWith('t1', expect.objectContaining({ news }));
  });

  it('are a change like any other: closing the form asks first', async () => {
    state.trades = [trade()];
    await edit();
    await toggle('claims');
    await press(button('ביטול'));
    expect(document.body.textContent).toContain('לסגור בלי לשמור?');
  });

  it('are seen in the table and on the cards, and only when there are any', async () => {
    state.trades = [trade({ news: [CLAIMS, CPI] }), trade({ id: 't2', date: '2026-12-09T13:00:00.000Z' })];
    await open();
    const heads = () => [...document.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(heads()).toContain('חדשות');
    const [first, second] = document.querySelectorAll('tbody tr');
    expect(chips(first)).toEqual(['CPI', 'Claims']); // the strong one first
    expect(second.cells[heads().indexOf('חדשות')].textContent).toBe('–');
    expect(chips(document.body)).toEqual(['CPI', 'Claims', 'CPI', 'Claims']); // the card, and the row
    await act(async () => root.unmount());
    state.trades = [trade()];
    await open();
    expect(heads()).not.toContain('חדשות');
  });

  it('go out with the exported file', async () => {
    state.trades = [trade({ news: [CLAIMS, CPI] })];
    const file = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await open();
    await press(button('ייצוא CSV'));
    const [head, row] = (await file.mock.calls[0][0].text()).split('\n');
    expect(head.split(',').slice(-6)).toEqual(['חדשות', 'כניסה', 'סטופ', 'יעד', 'יציאה', 'יציאות']);
    expect(row).toBe('2026-12-10T13:00:00.000Z,XAUUSD,long,,Break,,,,,2,win,,"CPI, Claims",,,,,');
  });
});
