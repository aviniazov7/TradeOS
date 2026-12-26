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
    const chart = Object.fromEntries(['tick', 'reload', 'setTimeframe', 'setIndicators', 'setLook', 'setTrade', 'setTrades', 'setLevels', 'setNews', 'setDrawings', 'startDrawing', 'cancelDrawing', 'showHover', 'leave', 'setMovable', 'dispose'].map((n) => [n, vi.fn()]));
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
// happy-dom has no full screen of a browser.
Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
// Around the start of the simulation, at 15:00: claims half an hour before it, inflation
// five minutes after it, and a rate cut that was on no calendar.
vi.mock('../../../data/econNews.json', () => {
  const at = (day, hour, minute) => `${new Date(2026, 10, day, hour, minute).toISOString().slice(0, 16)}Z`;
  return { default: { updated: '2026-12-22', from: { USD: '2010-05-01', other: '2024-01-01' }, events: {
    claims: [[at(15, 14, 30), 190], [at(22, 14, 30), 200]],
    cpi: [[at(1, 15, 5), 0.4, 3, 0.1, 2.9], [at(22, 15, 5), 0.3, 3.1, 0.2, 2.8]],
    fomcExtra: [[at(22, 15, 8), 3.75, 4]],
  } } };
});

import { askSimulatorCoach } from '../../../services/aiCoachService';
import { ReplayDataError } from '../../../services/replayCandles';

const realTimeout = globalThis.setTimeout;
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
/** What is open at the side of the charts, and over them. */
const side = () => document.querySelector('aside[aria-label="פאנל הסימולטור"]')?.querySelector('h3').textContent ?? null;
const over = () => find('tool-window')?.getAttribute('aria-label') ?? null;
const key = async (name, target = document.activeElement) => { const e = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }); await act(async () => { target.dispatchEvent(e); }); return e.defaultPrevented; };
const touch = (el) => act(async () => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); });

async function open(changes) {
  const { default: ReplayTab } = await import('./ReplayTab');
  props = {
    journalId: 'j1', savedPairs: ['BTCUSDT'], firstPair: 'BTCUSDT', trades: [],
    lists: { strategies: { all: ['Break'], add() {}, remove() {} }, triggers: { all: [], add() {}, remove() {} } },
    onSaveTrade: vi.fn(async () => {}), onUpdateTrade: vi.fn(async () => {}), onShowTrade: vi.fn(), onLeave: vi.fn(), ...changes,
  };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const render = (more) => act(async () => { root.render(<ReplayTab {...Object.assign(props, more)} />); });
  await render();
  await wait(50);
  return render;
}
const leave = async () => { await act(async () => root.unmount()); root = null; document.body.innerHTML = ''; };
async function pickStrategy() {
  await act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'בחר...').click(); });
  await act(async () => { [...document.querySelectorAll('[data-popover] button, [data-popover] [role="option"]')].find((b) => b.textContent.trim() === 'Break').click(); });
}
/** From the bar at the bottom: the panel of the trade opens by itself. */
async function prepare(direction) {
  await click('התחל סימולציה');
  await click(direction);
  await pickStrategy();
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

  it('gives the charts the whole window, and opens the rest only when it is asked for', async () => {
    await open();
    await click('התחל סימולציה');
    expect([side(), over()]).toEqual([null, null]);
    await click('הגדרות');
    expect([side(), over()]).toEqual([null, 'הגדרות']);
    await click('אינדיקטורים'); // in the same place
    expect([side(), over()]).toEqual([null, 'אינדיקטורים']);
    await click('AI');
    expect([side(), over()]).toEqual(['AI', 'אינדיקטורים']);
    await click('עסקה');
    expect(side()).toBe('עסקה');
    // The button that opened it closes it too, and so does the X.
    await click('עסקה');
    expect(side()).toBeNull();
    await click('סגירת אינדיקטורים');
    expect(over()).toBeNull();
    await click('הגדרות');
    await key('Escape', document.body);
    expect(over()).toBeNull();
    expect(state.charts).toHaveLength(3); // nothing was drawn again for any of it
  });

  it('is over the bars of the app for as long as it is open, and has a way back to the journal', async () => {
    await open();
    const full = () => document.documentElement.hasAttribute('data-replay-full');
    expect(full()).toBe(false);
    await click('התחל סימולציה');
    expect(full()).toBe(true);
    await click('הפעלה');
    await click('חזרה ליומן');
    expect(props.onLeave).toHaveBeenCalledTimes(1);
    expect(button('הפעלה')).toBeTruthy(); // it does not run on behind the back of the user
    await leave();
    expect(full()).toBe(false);
  });

  it('puts a frame around the chart the user works in, and the bar and the indicators are about it', async () => {
    await open();
    await click('התחל סימולציה');
    const timeframe = () => document.querySelector('[aria-label="טווח הזמן של החלון"]').textContent;
    expect([framed(), timeframe()]).toEqual([['גרף 5m'], '5m']);
    await touch(find('replay-chart-2'));
    expect([framed(), timeframe()]).toEqual([['גרף 4H'], '4H']);
    await click('אינדיקטורים');
    expect(document.querySelector('[role="group"][aria-label="חלון"] [aria-pressed="true"]').textContent).toBe('4H');
    await click('30m');
    expect([framed(), timeframe()]).toEqual([['גרף 30m'], '30m']);
    // Another timeframe for that chart, and only for it.
    await click('טווח הזמן של החלון');
    await act(async () => { [...document.querySelectorAll('[data-popover] [role="option"], [data-popover] button')].find((b) => b.textContent.trim() === '1H').click(); });
    await wait(50);
    expect(panes().map((el) => el.getAttribute('aria-label'))).toEqual(['גרף 5m', 'גרף 1H', 'גרף 4H']);
    expect(framed()).toEqual(['גרף 1H']);
    // One chart alone needs no frame, and there is nowhere to move it.
    await click('חלונות');
    await click('חלון אחד, חלון אחד');
    expect(panes()).toHaveLength(1);
    expect(framed()).toEqual([]);
    expect(state.charts[0].setMovable).toHaveBeenLastCalledWith(false);
    expect(document.querySelector('[data-popover]')).toBeNull(); // the menu closed by itself
  });

  it('has one crosshair for all the charts: the one under the pointer moves the others', async () => {
    await open();
    await click('התחל סימולציה');
    const [a, b, c] = state.charts;
    const told = () => [a, b, c].map((chart) => { const calls = chart.showHover.mock.calls.map(([point]) => point); chart.showHover.mockClear(); return calls; });
    const point = { at: START - FIVE, price: 60010 };
    told();
    a.options.on.hover(point);
    a.options.on.hover(point);
    expect(told()).toEqual([[null], [point, point], [point, point]]); // the pointer itself is on the first one
    // It moves on to the second one, and only then does the first say that it is gone.
    const next = { at: START - 3 * FIVE, price: 60020 };
    b.options.on.hover(next);
    a.options.on.hover(null);
    expect(told()).toEqual([[next], [null], [next]]);
    b.options.on.hover(null);
    expect(told()).toEqual([[null], [], [null]]);
  });

  it('takes the crosshair off the others when its chart is taken away', async () => {
    await open();
    await click('התחל סימולציה');
    const [a, , c] = state.charts;
    c.options.on.hover({ at: START, price: 1 });
    a.showHover.mockClear();
    await click('חלונות');
    await click('2 חלונות, זה לצד זה');
    expect(panes()).toHaveLength(2);
    expect(a.showHover).toHaveBeenLastCalledWith(null);
  });

  it('changes or removes an indicator from its name on the chart', async () => {
    await open();
    await click('התחל סימולציה');
    const names = () => state.charts[0].setIndicators.mock.lastCall[0].map((x) => x.id);
    const before = state.charts[0].setIndicators.mock.lastCall[0];
    await act(async () => { state.charts[0].options.on.indicator(before[0].key, 'edit'); });
    expect(over()).toBe('אינדיקטורים');
    await act(async () => { state.charts[0].options.on.indicator(before[0].key, 'remove'); });
    await wait(50);
    expect(names()).toEqual(before.slice(1).map((x) => x.id));
  });

  it('moves the big chart to the other side with its size, and opens that way the next time', async () => {
    await open();
    await click('התחל סימולציה');
    const grid = () => document.querySelector('[data-pane]').parentElement.style;
    // The arrangement on the screen, with the timeframes in their places.
    const screen = () => panes().reduce((text, el) => text.replaceAll(el.closest('[data-pane]').style.gridArea, el.getAttribute('aria-label').slice(4)), grid().gridTemplateAreas);
    for (const chart of state.charts) expect(chart.setMovable).toHaveBeenLastCalledWith(true);
    // The handle is in the words of the chart (see chartLegend.test.js). Here the chart is a pretend one.
    const move = async (tf, name) => {
      const chart = document.querySelector(`[aria-label="גרף ${tf}"] [data-testid^="replay-chart-"]`);
      const grip = chart.appendChild(Object.assign(document.createElement('button'), { type: 'button' }));
      grip.dataset.grip = '';
      await key(name, grip);
      grip.remove();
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
    // The pictures in the menu show where they are now, and can change it too.
    await click('חלונות');
    expect(button('3 חלונות, גדול מימין').getAttribute('aria-pressed')).toBe('true');
    await click('3 חלונות, גדול למעלה');
    expect(screen()).toBe('"5m 5m" "4H 30m"');
  });

  it('changes how the charts look, one line for each setting', async () => {
    await open();
    await click('התחל סימולציה');
    await click('הגדרות');
    const grid = button('קווי רשת');
    expect([grid.getAttribute('role'), grid.getAttribute('aria-checked')]).toEqual(['switch', 'true']);
    // Space turns the switch it is on, and plays from anywhere else. The arrows step.
    expect(await key(' ', grid)).toBe(false);
    expect(button('הפעלה')).toBeTruthy();
    expect(await key('ArrowRight', grid)).toBe(true);
    await click('קווי רשת');
    expect(grid.getAttribute('aria-checked')).toBe('false');
    for (const chart of state.charts) expect(chart.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ grid: false, mark: true }));
    await click('שם הנכס ברקע');
    for (const chart of state.charts) expect(chart.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ mark: false }));
    // The hour of a level is not asked for when the level is off.
    const until = () => document.querySelector('[aria-label="עד איזו שעה למדוד את היום"]');
    expect(until().value).toBe('15:00');
    await click('גבוה ונמוך של היום');
    expect(until()).toBeNull();
  });

  it('explains the screen from the question mark, and goes back to where it was', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, left: 100, width: 50, height: 40, bottom: 140, right: 150 });
    await open();
    await click('התחל סימולציה');
    await click('AI');
    await click('הגדרות');
    await click('הפעלה');
    button('מדריך').focus();
    await click('מדריך');
    const guide = () => find('replay-guide');
    const at = clock();
    await wait(3000);
    expect(clock()).toBe(at); // the simulation waits
    expect(over()).toBeNull(); // the window would hide what is explained
    const seen = [];
    for (let i = 0; i < 20 && guide(); i += 1) {
      seen.push([guide().querySelector('h2').textContent, side()]);
      await act(async () => { guide().querySelector('[data-next]').click(); });
    }
    expect(seen).toEqual([
      ['הגרפים', 'AI'], ['טווח זמן', 'AI'], ['אינדיקטורים', 'AI'], ['חלונות', 'AI'], ['הגדרות', 'AI'], ['כלי ציור', 'AI'], ['הפעלה וצעדים', 'AI'], ['צעד ומהירות', 'AI'], ['קפיצה בזמן', 'AI'],
      ['עסקה', 'AI'], ['חדשות כלכליות', 'עסקה'], ['AI', 'עסקה'], ['סימולציה חדשה', 'עסקה'],
    ]);
    expect(side()).toBe('AI');
    expect(document.activeElement).toBe(button('מדריך'));
    vi.restoreAllMocks();
  });

  it('explains a phone tab by tab', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, left: 100, width: 50, height: 40, bottom: 140, right: 150 });
    window.happyDOM.setViewport({ width: 390, height: 800 });
    await open();
    await click('התחל סימולציה');
    await click('הגדרות');
    await click('מדריך');
    const panel = () => document.querySelector('aside').dataset.guide;
    const seen = [];
    for (let i = 0; i < 20 && find('replay-guide'); i += 1) {
      seen.push([find('replay-guide').querySelector('h2').textContent, panel()]);
      await act(async () => { find('replay-guide').querySelector('[data-next]').click(); });
    }
    expect(seen).toEqual([
      ['הגרפים', 'display'], ['החלון שעל המסך', 'display'], ['הפעלה וצעדים', 'display'], ['צעד ומהירות', 'display'], ['קפיצה בזמן', 'display'],
      ['עסקה', 'trade'], ['חדשות כלכליות', 'trade'], ['AI', 'ai'], ['אינדיקטורים', 'indicators'], ['הגדרות', 'display'], ['כלי ציור', 'display'], ['מסך מלא וסימולציה חדשה', 'display'],
    ]);
    expect(panel()).toBe('display');
    vi.restoreAllMocks();
  });

  it('shows a phone one chart at a time, with nothing to move', async () => {
    window.happyDOM.setViewport({ width: 390, height: 800 });
    await open();
    await click('התחל סימולציה');
    expect(panes().map((el) => el.getAttribute('aria-label'))).toEqual(['גרף 5m']);
    expect(state.charts[0].setMovable).toHaveBeenLastCalledWith(false);
    expect(framed()).toEqual([]);
    await click('4H');
    expect(panes().map((el) => el.getAttribute('aria-label'))).toEqual(['גרף 4H']);
    await click('הגדרות');
    expect(document.querySelector('[aria-label="כמה חלונות"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="סידור החלונות"]')).toBeNull();
    // The app around it stays, until the full screen is asked for.
    const full = () => document.documentElement.hasAttribute('data-replay-full');
    expect(full()).toBe(false);
    await click('מסך מלא');
    expect(full()).toBe(true);
    await key('Escape', document.body);
    expect(full()).toBe(false);
  });

  it('takes a trade from the bar at the bottom, and the panel is there only for as long as it is needed', async () => {
    await open();
    await click('התחל סימולציה');
    const quick = () => find('quick-trade');
    const now = async (name) => { await act(async () => { [...quick().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === name).click(); }); await wait(50); };
    await now('לונג');
    expect(side()).toBe('עסקה'); // for the stop and the targets
    expect(find('replay-draft')).not.toBeNull();
    // Its stop was dragged and the panel closed. The same button brings the panel back, with that stop.
    const stop = () => state.charts[0].setTrade.mock.lastCall[0].lines.find((l) => l.id === 'stop').price;
    const first = stop();
    await act(async () => { state.charts[0].options.on.line('stop', first - 100, true); });
    await click('סגירת עסקה');
    expect(side()).toBeNull();
    await now('לונג');
    expect([side(), stop()]).toEqual(['עסקה', first - 100]);
    await now('ביטול העסקה');
    expect([side(), find('replay-draft')]).toEqual([null, null]);
    // The user opened it, so it stays.
    await click('עסקה');
    await now('שורט');
    await key('Escape', document.body);
    expect([side(), find('replay-draft')]).toEqual(['עסקה', null]);
    await click('עסקה');

    await now('שורט');
    await pickStrategy();
    await click('פתח שורט');
    await click('סגירת עסקה');
    expect(quick().textContent).toContain('שורט');
    await click('נר קדימה');
    expect(quick().textContent).toMatch(/\+[\d.]+R/); // the market goes down
    await now('סגור הכל');
    expect(props.onSaveTrade.mock.calls[0][0]).toMatchObject({ direction: 'short', result: 'win', exitReason: 'manual' });
    // How it ended opens by itself, and is gone when it was read.
    expect(find('replay-summary')).not.toBeNull();
    await click('סגור את הסיכום');
    expect(side()).toBeNull();
    expect(quick().getAttribute('aria-label')).toBe('עסקה חדשה');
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

  describe('with economic news', () => {
    const CLAIMS = 'תביעות אבטלה שבועיות';
    const CPI = 'מדד המחירים לצרכן';
    const CUT = 'החלטת ריבית פתאומית של הפד';
    /** They are in a file of their own, so they come a moment after the charts. A real moment, by a real clock: a slow machine needs more turns to read a file, and the pretend clock does not wait for it. */
    const loaded = async () => {
      if (side() !== 'עסקה') await click('עסקה');
      for (let i = 0; i < 300 && !find('news-today'); i += 1) await act(async () => { await new Promise((done) => { realTimeout(done, 10); }); });
      expect(find('news-today')).not.toBeNull();
    };
    /** The list of today: the text of each row. */
    const today = () => [...find('news-today').querySelectorAll('li')].map((li) => li.textContent);
    /** The ones that are on the trade. */
    const onTrade = () => [...find('news-today').querySelectorAll('[aria-pressed="true"]')].map((b) => b.getAttribute('aria-label').split(':')[0]);
    const untilSaved = async () => { for (let i = 0; i < 12 && !props.onSaveTrade.mock.calls.length; i += 1) await click('נר קדימה'); return props.onSaveTrade.mock.calls[0][0]; };
    const card = () => find('news-card');
    /** What the chart says when the pointer is on the mark of a release, or on none. */
    const point = async (kind, pressed = false) => {
      const [chart] = state.charts;
      const events = chart.setNews.mock.lastCall[0].filter((e) => e.kind === kind && e.at > START - TF_MS['1H']);
      await act(async () => { chart.options.on.news(kind && { key: events[0].id, events, x: 300, top: 500, bottom: 516 }, pressed); });
      await wait(250);
    };

    it('lists the news of the day, and tells no result before its time', async () => {
      await open();
      await click('התחל סימולציה');
      await loaded();
      expect(today()).toHaveLength(2);
      expect(today()[0]).toContain(CLAIMS);
      expect(today()[0]).toContain('200K');
      expect(today()[1]).toContain('בעוד 5 דק׳');
      // The charts get them all. What is still ahead is hidden by the clock, on the chart itself.
      expect(state.charts[0].setNews.mock.lastCall[0].map((e) => e.kind)).toEqual(['cpi', 'claims', 'claims', 'cpi', 'fomcExtra']);
      await click('נר קדימה');
      expect(clock()).toContain('15:05'); // the very minute of the release
      expect(today()).toHaveLength(2); // and nobody knows about the cut
      expect(find('news-today').textContent).not.toMatch(/0\.3%|3\.1%/);
      await click('נר קדימה');
      expect(today()[1]).toContain('0.3%');
      expect(today()[1]).toContain('3.1%');
      expect(today()[2]).toContain(CUT);
    });

    it('adds what comes out during a trade by itself, and saves it with what it said', async () => {
      const render = await open();
      await prepare('שורט');
      await loaded();
      // The hour before the entry counts too.
      expect(onTrade()).toEqual([CLAIMS]);
      await click(`${CLAIMS}: בעסקה`);
      expect(onTrade()).toEqual([]);
      await click('פתח שורט');
      const record = await untilSaved();
      // Both came inside the candle that it closed in.
      expect(record).toMatchObject({ result: 'win', exitDate: new Date(START + FIVE).toISOString() });
      expect(record.news).toEqual([
        { kind: 'cpi', at: new Date(START + FIVE).toISOString(), values: [0.3, 3.1, 0.2, 2.8], previous: [0.4, 3, 0.1, 2.9] },
        { kind: 'fomcExtra', at: new Date(START + 8 * 60000).toISOString(), values: [3.75, 4], previous: [] },
      ]);
      // The trade is in the journal now, and the list changes it there.
      const saved = { ...record, id: record.replayId };
      await render({ trades: [saved] });
      expect(find('trade-news-chips').textContent).toContain('CPI');
      expect(onTrade()).not.toContain(CLAIMS);
      await click(`${CLAIMS}: בעסקה`);
      expect(props.onUpdateTrade).toHaveBeenLastCalledWith(record.replayId, { news: [expect.objectContaining({ kind: 'claims', values: [200], previous: [190] }), ...record.news] });
      await click(`${CPI}: בעסקה`);
      expect(props.onUpdateTrade).toHaveBeenLastCalledWith(record.replayId, { news: record.news.slice(1) });
    });

    it('keeps the choice of the user when the page is opened again, until the next trade', async () => {
      await open();
      await prepare('שורט');
      await loaded();
      await click(`${CPI}: בעסקה`); // still ahead: it can be added before it is out
      await click(`${CLAIMS}: בעסקה`);
      expect(onTrade()).toEqual([CPI]);
      await click('פתח שורט');
      await leave();
      vi.resetModules();
      state.charts = [];
      await open();
      await loaded();
      expect(onTrade()).toEqual([CPI]);
      await click('סגור את כל מה שפתוח');
      const [record] = props.onSaveTrade.mock.calls[0];
      // It did not come out while the trade was open, so its result is not told.
      expect(record.news).toEqual([expect.objectContaining({ kind: 'cpi', values: [] })]);
      await click('סגור את הסיכום');
      await click('שורט');
      expect(onTrade()).toEqual([CLAIMS]);
    });

    it('are gone when the user turns them off, from the charts, the list and the trades', async () => {
      await open();
      await click('התחל סימולציה');
      await loaded();
      await click('הגדרות');
      await click('רק החשובות');
      expect(state.charts[0].setNews.mock.lastCall[0].map((e) => e.kind)).toEqual(['cpi', 'cpi', 'fomcExtra']);
      await click('לסמן על הגרף');
      expect(state.charts[0].setNews.mock.lastCall[0]).toEqual([]);
      expect(button('רק החשובות')).toBeUndefined();
      expect(find('news-today')).toBeNull();
      await pickStrategy();
      await click('לונג');
      await click('פתח לונג');
      expect(await untilSaved()).not.toHaveProperty('news');
    });

    it('opens a card from a mark on the chart: a look on hover, and it stays after a press', async () => {
      await open();
      await prepare('לונג');
      await loaded();
      await point('cpi');
      expect(card().textContent).toContain(CPI);
      expect(card().textContent).toContain('יוצא בעוד 5 דק׳');
      expect(card().textContent).not.toContain('3.1%');
      expect(state.charts[0].setNews.mock.lastCall[1]).toContain('cpi@');
      await point(null);
      expect(card()).toBeNull();
      expect(state.charts[0].setNews.mock.lastCall[1]).toBeNull();
      await point('cpi', true);
      await point(null);
      expect(card()).not.toBeNull();
      await act(async () => { card().querySelector('[aria-pressed]').click(); });
      expect(onTrade()).toContain(CPI);
      await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
      expect(card()).toBeNull();
      expect(find('replay-draft')).not.toBeNull(); // only the card was closed
      // A step moves the mark away from under its card.
      await point('claims', true);
      expect(card()).not.toBeNull();
      await click('נר קדימה');
      expect(card()).toBeNull();
    });

    it('stops the simulation for a press on a mark, and does not open cards while it plays', async () => {
      await open();
      await click('התחל סימולציה');
      await loaded();
      await click('הפעלה');
      await point('claims');
      expect(card()).toBeNull();
      await point('claims', true);
      expect(button('הפעלה')).toBeTruthy();
      expect(card().textContent).toContain(CLAIMS);
      const at = clock();
      await wait(3000);
      expect(clock()).toBe(at);
    });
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
    const now = async () => { if (!side()) await click('עסקה'); return { clock: clock(), trade: find('replay-open-trade').textContent, quick: find('quick-trade').textContent }; };
    const before = await now();
    expect(before.clock).toBe('22/11/2026 15:05');
    await leave(); // what was still waiting is sent now
    localStorage.clear();
    vi.resetModules();
    state.charts = [];
    await open();
    expect(find('quick-trade').textContent).toBe(before.quick); // in sight before anything is opened
    expect(await now()).toEqual(before);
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
