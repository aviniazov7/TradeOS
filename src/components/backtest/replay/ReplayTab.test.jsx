// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { TF_MS, aggregateCandles } from '../../../utils/replayMarket';

// The whole tab with a pretend chart, pretend prices and a pretend account:
// start, trade, save, ask the AI, leave and come back.

const state = vi.hoisted(() => ({ account: new Map(), offline: false, charts: [], prices: null }));

vi.mock('./replayChart', () => ({
  createReplayChart: (dom, options) => {
    const chart = Object.fromEntries(['tick', 'reload', 'setTimeframe', 'setIndicators', 'setLook', 'setTrade', 'setTrades', 'setLevels', 'setDrawings', 'startDrawing', 'cancelDrawing', 'showHover', 'toEnd', 'dispose'].map((n) => [n, vi.fn()]));
    state.charts.push({ ...chart, options });
    return chart;
  },
}));
vi.mock('../../../services/exchangeService', () => ({ fetchCandles: vi.fn() }));
vi.mock('../../../services/replayCandles', async (original) => ({ ...await original(), fetchReplayCandles: (...args) => state.prices(...args) }));
vi.mock('../../../services/firestoreService', () => ({
  getUserSetting: async (_uid, id) => { if (state.offline) throw new Error('offline'); return state.account.get(id) || null; },
  setUserSetting: vi.fn(async (_uid, id, data) => { state.account.set(id, data); }),
}));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: {}, isPremium: true }) }));
vi.mock('../../../services/aiCoachService', () => ({ askSimulatorCoach: vi.fn() }));
vi.mock('../../../hooks/useAiUsage', () => ({ useAiUsage: () => ({ loading: false, used: 3, limit: 200, premium: true, unlimited: false, refresh: () => {} }) }));
vi.mock('../../../services/coingeckoApi', () => ({ searchCoins: async () => [] }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { askSimulatorCoach } from '../../../services/aiCoachService';
import { ReplayDataError } from '../../../services/replayCandles';

const NOW = Date.parse('2026-12-22T09:00:00Z');
const FIVE = TF_MS['5m'];
// Where a new simulation starts by default: 30 days back, at 15:00 on this device.
const START = new Date(2026, 10, 22, 15, 0).getTime();

/** BTC going nowhere until START, and then down 60 every five minutes. */
const FIVES = [];
for (let t = START - 12 * TF_MS['1D'], price = 60000; t < START + 2 * TF_MS['1D']; t += FIVE) {
  const next = t < START ? 60000 + (Math.round(t / FIVE) % 5) * 10 : price - 60;
  FIVES.push({ t, o: price, h: Math.max(price, next) + 8, l: Math.min(price, next) - 8, c: next, v: 3 });
  price = next;
}

let root;
let props;
const find = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (name) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === name);
const question = (label) => [...find('simulator-coach').querySelectorAll('button')].find((b) => b.textContent.startsWith(label));
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const click = async (name) => {
  const b = button(name);
  if (!b) throw new Error(`no button "${name}" in: ${[...document.querySelectorAll('button')].map((x) => (x.getAttribute('aria-label') || x.textContent).trim()).join(' | ')}`);
  await act(async () => { b.click(); });
  await wait(50);
};
const clock = () => find('replay-clock').textContent;
/** The charts on the screen. */
const panes = () => [...document.querySelectorAll('section[aria-label^="גרף "]')];
const framed = () => panes().filter((el) => el.getAttribute('aria-current') === 'true').map((el) => el.getAttribute('aria-label'));
const touch = (el) => act(async () => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); });

async function open(changes) {
  const { default: ReplayTab } = await import('./ReplayTab');
  props = {
    journalId: 'j1', savedPairs: ['BTCUSDT'], firstPair: 'BTCUSDT', trades: [],
    lists: { strategies: { all: ['Break'], add() {}, remove() {} }, triggers: { all: [], add() {}, remove() {} } },
    onSaveTrade: vi.fn(async () => {}), onUpdateTrade: vi.fn(async () => {}), onShowTrade: vi.fn(), ...changes,
  };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const render = (more) => act(async () => { root.render(<ReplayTab {...Object.assign(props, more)} />); });
  await render();
  await wait(50);
  return render;
}
const leave = async () => { await act(async () => root.unmount()); root = null; document.body.innerHTML = ''; };
async function prepare(side) {
  await click('התחל סימולציה');
  await act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'בחר...').click(); });
  await act(async () => { [...document.querySelectorAll('[data-popover] button, [data-popover] [role="option"]')].find((b) => b.textContent.trim() === 'Break').click(); });
  await click(side);
}
const sectionsText = '**חוזקות**\n• המגמה איתך\n**חולשות**\n• הסטופ צמוד\n**המלצות לפעולה**\n• חכה לסגירת נר';

describe('the simulator', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.resetModules();
    localStorage.clear();
    Object.assign(state, { offline: false, charts: [] });
    state.account.clear();
    state.prices = vi.fn(async ({ tf, from, to }) => aggregateCandles(FIVES, tf, 'crypto').filter((c) => c.t >= from && c.t < to));
    askSimulatorCoach.mockReset().mockResolvedValue(sectionsText);
  });
  afterEach(async () => { if (root) await leave(); window.happyDOM.setViewport({ width: 1024, height: 768 }); vi.useRealTimers(); });

  it('starts where nothing is known yet, on the charts of the account', async () => {
    await open();
    expect(find('replay-setup')).not.toBeNull();
    await click('התחל סימולציה');
    expect(clock()).toBe('22/11/2026 15:00');
    expect(state.charts.map((c) => c.options.timeframe)).toEqual(['5m', '30m', '4H']);
    // The place is in the account from the first moment.
    await wait(1100);
    expect(state.account.get('backtestReplay-j1')).toMatchObject({ v: 1, symbol: 'BTCUSDT', clock: START, timeframes: ['5m', '30m', '4H'] });
    await click('נר קדימה');
    expect(clock()).toBe('22/11/2026 15:05');
    expect(state.charts[0].tick).toHaveBeenCalled();
  });

  it('puts a frame around the chart the user works in, and its indicators open with it', async () => {
    await open();
    await click('התחל סימולציה');
    expect(framed()).toEqual(['גרף 5m']);
    await touch(find('replay-chart-2'));
    expect(framed()).toEqual(['גרף 4H']);
    await click('אינדיקטורים');
    expect(document.querySelector('[role="group"][aria-label="חלון"] [aria-pressed="true"]').textContent).toBe('4H');
    await click('30m');
    expect(framed()).toEqual(['גרף 30m']);
    // One chart alone needs no frame.
    await click('תצוגה');
    await click('חלון אחד');
    expect(panes()).toHaveLength(1);
    expect(framed()).toEqual([]);
  });

  it('moves the big chart to the other side with its size, and opens that way the next time', async () => {
    await open();
    await click('התחל סימולציה');
    const grid = () => document.querySelector('[data-pane]').parentElement.style;
    // The arrangement on the screen, with the timeframes in their places.
    const screen = () => panes().reduce((text, el) => text.replaceAll(el.closest('[data-pane]').style.gridArea, el.getAttribute('aria-label').slice(4)), grid().gridTemplateAreas);
    const move = async (tf, key) => {
      const grip = document.querySelector(`[aria-label="גרף ${tf}"] button[data-grip]`);
      await act(async () => { grip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
    };
    expect(screen()).toBe('"5m 30m" "5m 4H"');
    const columns = grid().gridTemplateColumns.split(' ');
    await move('5m', 'ArrowRight');
    expect(screen()).toBe('"30m 5m" "4H 5m"');
    expect(grid().gridTemplateColumns).toBe(columns.reverse().join(' '));
    await move('30m', 'ArrowDown');
    expect(screen()).toBe('"4H 5m" "30m 5m"');
    expect(clock()).toBe('22/11/2026 15:00'); // the same keys step the simulation from anywhere else
    expect(state.charts).toHaveLength(3); // moved, not drawn again
    await wait(1600);
    await leave();
    vi.resetModules();
    await open();
    expect(screen()).toBe('"4H 5m" "30m 5m"');
    // The pictures in the settings show where they are now, and can change it too.
    await click('תצוגה');
    expect(button('גדול מימין').getAttribute('aria-pressed')).toBe('true');
    await click('גדול למעלה');
    expect(screen()).toBe('"5m 5m" "4H 30m"');
  });

  it('changes how the charts look, one line for each setting', async () => {
    await open();
    await click('התחל סימולציה');
    await click('תצוגה');
    const grid = button('קווי רשת');
    expect([grid.getAttribute('role'), grid.getAttribute('aria-checked')]).toEqual(['switch', 'true']);
    // Space turns the switch it is on, and plays from anywhere else. The arrows step.
    const press = async (target, key) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); await act(async () => { target.dispatchEvent(e); }); return e.defaultPrevented; };
    expect(await press(grid, ' ')).toBe(false);
    expect(button('הפעלה')).toBeTruthy();
    expect(await press(grid, 'ArrowRight')).toBe(true);
    await click('קווי רשת');
    expect(grid.getAttribute('aria-checked')).toBe('false');
    for (const chart of state.charts) expect(chart.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ grid: false }));
    // The hour of a level is not asked for when the level is off.
    const until = () => document.querySelector('[aria-label="עד איזו שעה למדוד את היום"]');
    expect(until().value).toBe('15:00');
    await click('גבוה ונמוך של היום');
    expect(until()).toBeNull();
  });

  it('explains the screen from the question mark, tab by tab, and goes back to where it was', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, left: 100, width: 50, height: 40, bottom: 140, right: 150 });
    await open();
    await click('התחל סימולציה');
    await click('תצוגה');
    await click('הפעלה');
    button('מדריך').focus();
    await click('מדריך');
    const guide = () => find('replay-guide');
    const title = () => guide().querySelector('h2').textContent;
    const panel = () => document.querySelector('aside').dataset.guide;
    const at = clock();
    await wait(3000);
    expect(clock()).toBe(at); // the simulation waits
    const seen = [];
    for (let i = 0; i < 20 && guide(); i += 1) {
      seen.push([title(), panel()]);
      await act(async () => { guide().querySelector('[data-next]').click(); });
    }
    expect(seen).toEqual([
      ['הגרפים', 'display'], ['הכותרת של החלון', 'display'], ['הפעלה וצעדים', 'display'], ['צעד ומהירות', 'display'], ['קפיצה בזמן', 'display'],
      ['עסקה', 'trade'], ['AI', 'ai'], ['אינדיקטורים', 'indicators'], ['תצוגה', 'display'], ['כלי ציור', 'display'], ['מסך מלא וסימולציה חדשה', 'display'],
    ]);
    expect(panel()).toBe('display');
    expect(document.activeElement).toBe(button('מדריך'));
    vi.restoreAllMocks();
  });

  it('shows a phone one chart at a time, with nothing to move', async () => {
    window.happyDOM.setViewport({ width: 390, height: 800 });
    await open();
    await click('התחל סימולציה');
    expect(panes().map((el) => el.getAttribute('aria-label'))).toEqual(['גרף 5m']);
    expect(document.querySelector('[data-grip]')).toBeNull();
    expect(framed()).toEqual([]);
    await click('4H');
    expect(panes().map((el) => el.getAttribute('aria-label'))).toEqual(['גרף 4H']);
    await click('תצוגה');
    expect(document.querySelector('[aria-label="כמה חלונות"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="סידור החלונות"]')).toBeNull();
  });

  it('saves a trade by itself when the stop closes it', async () => {
    const manual = { id: 'old', pair: 'BTCUSDT', direction: 'long', strategy: 'Break', rResult: 2, date: '2026-10-01T09:00:00.000Z' };
    const render = await open({ trades: [manual] });
    await prepare('לונג');
    await click('AI');
    // A trade written by hand has no chart here, so there is nothing to review.
    expect(question('תחקר את העסקה האחרונה').disabled).toBe(true);
    await click('עסקה');
    await click('פתח לונג');
    expect(find('replay-open-trade')).not.toBeNull();
    for (let i = 0; i < 12 && !props.onSaveTrade.mock.calls.length; i += 1) await click('נר קדימה');
    expect(props.onSaveTrade).toHaveBeenCalledTimes(1);
    const [record] = props.onSaveTrade.mock.calls[0];
    expect(record).toMatchObject({ source: 'replay', pair: 'BTCUSDT', direction: 'long', strategy: 'Break', timeframe: '5m', result: 'loss', rResult: -1, exitReason: 'stop', feed: 'Bybit', orderType: 'market' });
    expect(record.date).toBe(new Date(START).toISOString());
    expect(record.chart).toMatch(/^1,5m,/);
    expect(find('replay-summary').textContent).toContain('שומר...');
    await render({ trades: [manual, { ...record, id: record.replayId }] });
    expect(find('replay-summary').textContent).toContain('נשמר ביומן');
    expect(find('replay-run-stats').textContent).toContain('-1R');
  });

  it('asks the AI before the entry and after the exit, and keeps the review with the trade', async () => {
    const render = await open();
    await prepare('לונג');
    await click('בדיקת AI לפני הכניסה');
    expect(askSimulatorCoach).toHaveBeenLastCalledWith(expect.objectContaining({ focus: 'setup', plan: expect.objectContaining({ stage: 'preparing', direction: 'long', strategy: 'Break' }) }));
    expect(find('simulator-answer').textContent).toContain('מה מסוכן בההסטופ צמוד');
    await click('עסקה');
    await click('פתח לונג');
    for (let i = 0; i < 12 && !props.onSaveTrade.mock.calls.length; i += 1) await click('נר קדימה');
    const [record] = props.onSaveTrade.mock.calls[0];
    await render({ trades: [{ ...record, id: record.replayId, notes: 'נכנסתי מהר' }] });
    await click('תחקור AI לעסקה');
    const [sent] = askSimulatorCoach.mock.calls.at(-1);
    expect(sent).toMatchObject({ focus: 'trade', trade: { r: -1 } });
    expect(JSON.stringify(sent)).not.toMatch(/2026/);
    await click('שמור בהערות של העסקה');
    expect(props.onUpdateTrade).toHaveBeenCalledWith(record.replayId, { notes: 'נכנסתי מהר\n\nתחקור AI\nמה עשית טוב:\n• המגמה איתך\nמה פחות טוב:\n• הסטופ צמוד\nלעסקה הבאה:\n• חכה לסגירת נר' });
  });

  it('says why when the AI does not answer', async () => {
    askSimulatorCoach.mockRejectedValue(new Error('ה-AI עמוס כרגע'));
    await open();
    await click('התחל סימולציה');
    await click('AI');
    await act(async () => { question('מה מצב השוק עכשיו?').click(); });
    await wait(50);
    expect(document.querySelector('[role="alert"]').textContent).toContain('ה-AI עמוס כרגע');
    expect(find('simulator-answer')).toBeNull();
    expect(question('מה מצב השוק עכשיו?').disabled).toBe(false);
  });

  it('opens on another device at the same candle, with the open trade', async () => {
    await open();
    await prepare('שורט'); // the way the market goes, so it stays open
    await click('פתח שורט');
    await click('נר קדימה');
    const before = { clock: clock(), trade: find('replay-open-trade').textContent };
    expect(before.clock).toBe('22/11/2026 15:05');
    await leave(); // what was still waiting is sent now
    localStorage.clear();
    vi.resetModules();
    state.charts = [];
    await open();
    expect({ clock: clock(), trade: find('replay-open-trade').textContent }).toEqual(before);
    expect(state.charts).toHaveLength(3);
  });

  it('opens from this device when there is no connection to the account', async () => {
    await open();
    await click('התחל סימולציה');
    await click('נר קדימה');
    await leave();
    state.offline = true;
    vi.resetModules();
    await open();
    expect(clock()).toBe('22/11/2026 15:05');
  });

  it('does not lose the saved place when its prices do not load', async () => {
    await open();
    await click('התחל סימולציה');
    await click('נר קדימה');
    await leave();
    vi.resetModules();
    const prices = state.prices;
    state.prices = vi.fn(async () => { throw new ReplayDataError('network', 'הבורסה לא ענתה'); });
    await open();
    await wait(5000);
    expect(document.querySelector('[role="alert"]').textContent).toContain('היא עדיין שמורה');
    state.prices = prices;
    await click('נסה לפתוח שוב');
    await wait(500);
    expect(clock()).toBe('22/11/2026 15:05');
  });
});
