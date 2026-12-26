// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { readReplayPrefs } from '../../../utils/replayPrefs';
import QuickTrade from './QuickTrade';
import { SimulatorBar } from './ReplayControls';
import SimulatorToolbar from './SimulatorToolbar';
import ToolWindow from './ToolWindow';
import { WindowMenu } from './WindowFields';

// The parts of the simulator's screen on a computer, each by itself. The whole
// of it is in ReplayTab.test.jsx.

let root;
const show = (ui) => {
  root ??= createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(ui));
};
const names = (el = document) => [...el.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim());
const button = (name) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === name);
const click = (name) => act(() => { button(name).click(); });
const pointer = (el, type, x, y, more) => act(() => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x, clientY: y, ...more })); });

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => {
  act(() => root.unmount());
  root = null;
  document.body.innerHTML = '';
  window.happyDOM.setViewport({ width: 1024, height: 768 });
  vi.restoreAllMocks();
});

describe('the window over the charts', () => {
  const frame = () => document.querySelector('[data-testid="tool-window"]');
  const place = () => frame().style.transform.match(/-?\d+(?=px)/g).map(Number);

  // The charts, and the window in their top right corner. happy-dom lays nothing out.
  const charts = { clientWidth: 1000, clientHeight: 600 };
  let height;
  let hidden;
  let onClose;
  let resized;
  const title = () => frame().querySelector('h3').parentElement;
  beforeEach(() => {
    charts.clientWidth = 1000;
    height = 400;
    hidden = false;
    onClose = vi.fn();
    vi.stubGlobal('ResizeObserver', class { constructor(tell) { resized = () => act(tell); } observe() {} disconnect() {} });
    show(<ToolWindow title="הגדרות" onClose={onClose}><p>תוכן</p></ToolWindow>);
    const sizes = {
      offsetParent: () => (hidden ? null : charts), offsetLeft: () => charts.clientWidth - 8 - 320, offsetTop: () => 8, offsetWidth: () => 320, offsetHeight: () => height,
    };
    for (const [name, get] of Object.entries(sizes)) Object.defineProperty(frame(), name, { get });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is moved by its title, as far as the edges of the charts', () => {
    expect(place()).toEqual([0, 0]);
    pointer(title(), 'pointermove', 500, 500); // nothing was pressed
    expect(place()).toEqual([0, 0]);
    pointer(title(), 'pointerdown', 900, 60);
    pointer(title(), 'pointermove', 700, 160);
    expect(place()).toEqual([-200, 100]);
    pointer(title(), 'pointermove', -900, 2000);
    expect(place()).toEqual([-672, 192]); // the bottom left corner
    pointer(title(), 'pointerup', -900, 2000);
    pointer(title(), 'pointermove', 900, 60);
    expect(place()).toEqual([-672, 192]);
    // Again, from where it is now.
    pointer(title(), 'pointerdown', 100, 300);
    pointer(title(), 'pointermove', 110, 290);
    expect(place()).toEqual([-662, 182]);
    pointer(title(), 'pointerup', 110, 290);
    // The X is a button and not a handle.
    pointer(button('סגירת הגדרות'), 'pointerdown', 100, 300);
    pointer(title(), 'pointermove', 400, 100);
    expect(place()).toEqual([-662, 182]);
    click('סגירת הגדרות');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays in sight when there is less room for it, or when it grows', () => {
    resized();
    expect(place()).toEqual([0, 0]);
    pointer(title(), 'pointerdown', 900, 60);
    pointer(title(), 'pointermove', -900, 2000);
    pointer(title(), 'pointerup', -900, 2000);
    expect(place()).toEqual([-672, 192]);
    charts.clientWidth = 696; // a panel opened beside the charts
    resized();
    expect(place()).toEqual([-368, 192]); // at the left edge again, and not behind it
    height = 550; // two more indicators in the list
    resized();
    expect(place()).toEqual([-368, 42]);
    charts.clientWidth = 1000; // there is room again, and it stays where it is
    resized();
    expect(place()).toEqual([-368, 42]);
    hidden = true; // the browser went back, and the page before is still loading
    resized();
    expect(place()).toEqual([-368, 42]);
  });
});

describe('the menu of the windows', () => {
  const menu = () => document.querySelector('[data-popover]');
  let prefs;
  let onChange;
  const render = () => show(<WindowMenu prefs={prefs} onChange={onChange} className={() => ''} />);
  beforeEach(() => {
    prefs = readReplayPrefs(null);
    onChange = vi.fn((patch) => { prefs = { ...prefs, ...patch }; render(); });
    render();
  });

  it('has every arrangement of one to four windows, each with a name of its own', () => {
    expect(menu()).toBeNull();
    click('חלונות');
    expect([...menu().querySelectorAll('[role="group"]')].map((g) => [g.getAttribute('aria-label'), g.querySelectorAll('button').length])).toEqual([
      ['חלון אחד', 1], ['2 חלונות', 2], ['3 חלונות', 6], ['4 חלונות', 6],
    ]);
    expect(new Set(names(menu())).size).toBe(15);
    expect(menu().querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  });

  it('picks how many there are and where they stand in one press, and remembers the others', () => {
    click('חלונות');
    click('4 חלונות, גדול מימין');
    expect(menu()).toBeNull();
    expect([prefs.layout, prefs.arrange]).toEqual([4, { 2: '2v', 3: '3l', 4: '4r' }]);
    click('חלונות');
    expect(button('4 חלונות, גדול מימין').getAttribute('aria-pressed')).toBe('true');
    click('חלון אחד, חלון אחד');
    expect([prefs.layout, prefs.arrange]).toEqual([1, { 2: '2v', 3: '3l', 4: '4r' }]);
  });

  it('closes by a press anywhere else and by Escape, which goes no further', () => {
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    click('חלונות');
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    expect(menu()).toBeNull();
    expect(heard).not.toHaveBeenCalled(); // in the simulator it would cancel the trade
    window.removeEventListener('keydown', heard);
    click('חלונות');
    pointer(menu().querySelector('span'), 'pointerdown', 1, 1);
    expect(menu()).not.toBeNull();
    pointer(document.body, 'pointerdown', 1, 1);
    expect(menu()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('the bar above the charts', () => {
  const bar = (more) => {
    const props = { symbol: 'BTCUSDT', tf: '5m', prefs: readReplayPrefs(null), panel: null, tool: null, full: false };
    for (const name of ['onTimeframe', 'setPrefs', 'onPanes', 'onPanel', 'onTool', 'onFull', 'onGuide', 'onNew', 'onLeave']) props[name] = vi.fn();
    Object.assign(props, more);
    show(<SimulatorToolbar {...props} />);
    return props;
  };

  it('has a word on every button, and a button for each timeframe where there is room', () => {
    bar();
    expect(names()).toEqual(['חזרה ליומן', 'BTCUSDT', 'טווח הזמן של החלון', 'סוג הנרות', 'אינדיקטורים', 'חלונות', 'הגדרות', 'מדריך', 'מסך מלא', 'AI', 'עסקה']);
    act(() => root.unmount());
    root = null;
    window.happyDOM.setViewport({ width: 1512, height: 982 });
    const { onTimeframe } = bar();
    const frames = document.querySelector('[role="group"][aria-label="טווח הזמן של החלון"]');
    expect(names(frames)).toEqual(['1m', '5m', '15m', '30m', '1H', '2H', '4H', '1D', '1W']);
    expect(frames.querySelector('[aria-pressed="true"]').textContent).toBe('5m');
    click('4H');
    expect(onTimeframe).toHaveBeenCalledWith('4H');
  });

  it('shows what is open, and has no full screen where the browser has none', () => {
    const props = bar({ panel: 'trade', tool: 'display', onFull: null });
    expect([...document.querySelectorAll('[aria-expanded="true"]')].map((b) => b.textContent.trim())).toEqual(['הגדרות', 'עסקה']);
    expect(button('מסך מלא')).toBeUndefined();
    click('AI');
    click('אינדיקטורים');
    expect([props.onPanel.mock.calls, props.onTool.mock.calls]).toEqual([[['ai']], [['indicators']]]);
    bar({ full: true });
    expect(button('יציאה ממסך מלא')).toBeTruthy();
  });

  it('changes the kind of candles from one place for all the charts', () => {
    const { setPrefs, prefs } = bar();
    click('סוג הנרות');
    act(() => { [...document.querySelectorAll('[role="option"]')].at(-1).click(); });
    const [{ look }] = setPrefs.mock.calls[0];
    expect(look).toEqual({ ...prefs.look, candles: look.candles });
    expect(look.candles).not.toBe(prefs.look.candles);
  });
});

describe('the bar under the charts', () => {
  const bar = (view) => {
    const props = { timeframes: ['5m', '4H'], step: '5m', prefs: readReplayPrefs(null), trade: null };
    for (const name of ['onStep', 'setPrefs', 'onJump', 'onGoTo', 'onNew']) props[name] = vi.fn();
    const player = { view: { clock: new Date(2026, 11, 10, 15).getTime(), canGoBack: true, ended: false, ...view }, playing: false, busy: false, toggle: vi.fn(), forward: vi.fn(), back: vi.fn() };
    show(<SimulatorBar player={player} {...props} />);
    return props;
  };
  const text = () => document.querySelector('[data-testid="replay-controls"]').textContent;

  it('jumps to the next day, and at the end of the prices says so in the same place', () => {
    const { onJump } = bar();
    expect(text()).not.toContain('הגעת להווה');
    click('יום הבא 15:00');
    expect(onJump).toHaveBeenCalledTimes(1);
    bar({ ended: true });
    expect(text()).toContain('הגעת להווה');
    // There is no next day to go to, and on a small screen there is no room for both.
    expect(button('יום הבא 15:00')).toBeUndefined();
    expect([button('הפעלה').disabled, button('נר קדימה').disabled, button('נר אחורה').disabled, button('מעבר לתאריך').disabled]).toEqual([true, true, false, false]);
  });
});

describe('the trade in one line', () => {
  const line = (more) => {
    const props = { view: { price: 100, decimals: 1, ticket: null, position: null }, draft: null };
    for (const name of ['onStart', 'onCancelDraft', 'onCancelOrder', 'onClose', 'onShow']) props[name] = vi.fn();
    Object.assign(props, more);
    show(<QuickTrade {...props} />);
    return props;
  };
  const text = () => document.querySelector('[data-testid="quick-trade"]').textContent;

  it('begins one in either direction, when there is a price', () => {
    const { onStart } = line();
    click('לונג');
    click('שורט');
    expect(onStart.mock.calls).toEqual([['long'], ['short']]);
    line({ view: { price: null, decimals: 1 } });
    expect([button('לונג').disabled, button('שורט').disabled]).toEqual([true, true]);
  });

  it('shows the one being prepared, with a way out of it', () => {
    const { onCancelDraft } = line({ draft: { direction: 'short' } });
    expect([button('לונג').getAttribute('aria-pressed'), button('שורט').getAttribute('aria-pressed')]).toEqual(['false', 'true']);
    click('ביטול העסקה');
    expect(onCancelDraft).toHaveBeenCalledTimes(1);
  });

  it('shows an order that waits, and takes it back', () => {
    const { onCancelOrder, onShow } = line({ view: { price: 100, decimals: 1, ticket: { direction: 'long', entry: 98.5 } } });
    expect(text()).toContain('ממתין ב-98.5');
    act(() => { document.querySelector('[title="לפרטי העסקה"]').click(); });
    expect(onShow).toHaveBeenCalledTimes(1);
    click('בטל');
    expect(onCancelOrder).toHaveBeenCalledTimes(1);
  });

  it('shows how an open one goes, and closes all of it', () => {
    const position = { direction: 'long', entry: 100, risk: 2, stop: 98, left: 1, exits: [], targets: [] };
    const { onClose } = line({ view: { price: 103, decimals: 1, position } });
    expect(text()).toContain('+1.5R');
    click('סגור הכל');
    expect(onClose).toHaveBeenCalledWith(1);
  });
});
