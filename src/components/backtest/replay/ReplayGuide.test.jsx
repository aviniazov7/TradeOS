// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import ReplayGuide from './ReplayGuide';

// The parts of a pretend simulator, each a box on a screen of 1512 by 945. The
// name of the window is on a phone only.
const BOXES = {
  charts: [48, 44, 1464, 853], window: [49, 45, 697, 36], timeframe: [250, 6, 300, 32], indicators: [690, 6, 130, 32], windows: [822, 6, 90, 32], display: [1180, 6, 90, 32],
  draw: [0, 44, 48, 411], play: [8, 904, 128, 32], pace: [148, 904, 241, 32], jump: [401, 904, 290, 32], trade: [1080, 904, 170, 32], ai: [1360, 6, 60, 32], screen: [1370, 904, 134, 32],
};
let root;
let onTab;
let onClose;

const guide = () => document.querySelector('[data-testid="replay-guide"]');
const title = () => guide().querySelector('h2').textContent;
const part = (id) => document.querySelector(`[data-guide="${id}"]`);
const box = (el) => ['left', 'top', 'width', 'height'].map((k) => Number.parseFloat(el.style[k]));
const ring = () => box(document.querySelector('[data-testid="replay-guide-ring"]'));
const hover = () => document.querySelector('[data-testid="replay-guide-hover"]');
const press = (key, more) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }); act(() => { document.activeElement.dispatchEvent(e); }); return e; };
/** The mouse over a part, which is under the dark layer. */
const mouse = (type, id) => {
  document.elementsFromPoint = () => [guide(), ...(id ? [part(id)] : []), document.body];
  act(() => { guide().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse', clientX: 5, clientY: 5 })); });
};

function open(props = {}) {
  const phone = props.wide === false;
  document.body.innerHTML = `<button id="help">?</button>${Object.keys(BOXES).filter((id) => id !== 'window').map((id) => `<div data-guide="${id}">${phone && id === 'charts' ? '<div data-guide="window"></div>' : ''}</div>`).join('')}`;
  document.getElementById('help').focus();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<ReplayGuide many wide onTab={onTab} onClose={onClose} {...props} />));
}

describe('the guide of the simulator', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.happyDOM.setViewport({ width: 1512, height: 945 });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const [left, top, width, height] = BOXES[this.dataset.guide] || [0, 0, 0, 0];
      return { left, top, width, height, right: left + width, bottom: top + height };
    });
  });
  beforeEach(() => { onTab = vi.fn(); onClose = vi.fn(); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  it('starts with the charts, and lights the part it talks about', () => {
    open();
    expect(title()).toBe('הגרפים');
    expect(guide().textContent).toContain('1/12');
    expect(ring()).toEqual([42, 38, 1466, 865]);
    press('ArrowLeft'); // the next one, the way Hebrew is read
    expect(title()).toBe('טווח זמן');
    expect(ring()).toEqual([244, 4, 312, 40]); // all of it in sight, also next to the edge
    press('ArrowRight');
    press('ArrowRight'); // there is nothing before the first
    expect(title()).toBe('הגרפים');
  });

  it('goes over the bar from left to right, and then over the bar at the bottom', () => {
    open({ news: true });
    const seen = [title()];
    while (seen.length < 13) { press('ArrowLeft'); seen.push(title()); }
    expect(seen).toEqual(['הגרפים', 'טווח זמן', 'אינדיקטורים', 'חלונות', 'הגדרות', 'כלי ציור', 'הפעלה וצעדים', 'צעד ומהירות', 'קפיצה בזמן', 'עסקה', 'חדשות כלכליות', 'AI', 'סימולציה חדשה']);
    // Only the news are inside a panel. The rest are in sight all the time.
    expect(onTab.mock.calls).toEqual([['trade']]);
  });

  it('goes straight to a part that is clicked, and shows what can be clicked', () => {
    open();
    mouse('pointermove', 'draw');
    expect(box(hover())).toEqual([4, 38, 50, 423]);
    mouse('click', 'draw');
    expect(title()).toBe('כלי ציור');
    expect(hover()).toBeNull();
    // The part it is on already, and the rest of the page, are not marked and do nothing.
    mouse('pointermove', 'draw');
    expect(hover()).toBeNull();
    mouse('click', null);
    expect(title()).toBe('כלי ציור');
  });

  it('opens the tab it talks about on a phone, where they are all in one panel', () => {
    open({ wide: false });
    // The name of the window is a part of its own inside the charts.
    mouse('click', 'window');
    expect(title()).toBe('החלון שעל המסך');
    expect(onTab).not.toHaveBeenCalled();
    mouse('click', 'ai');
    expect(title()).toBe('AI');
    press('ArrowLeft');
    expect(onTab.mock.calls).toEqual([['ai'], ['indicators']]);
  });

  it('keeps the keyboard to itself, and gives it back at the end', () => {
    open();
    const page = vi.fn();
    window.addEventListener('keydown', page);
    expect(document.activeElement.textContent).toBe('הבא');
    press('Tab');
    expect(document.activeElement.textContent).toBe('דלג');
    press('Tab', { shiftKey: true });
    expect(document.activeElement.textContent).toBe('הבא');
    page.mockClear();
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(page).not.toHaveBeenCalled(); // in full screen Escape would also leave it
    window.removeEventListener('keydown', page);
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => root.render(null));
    expect(document.activeElement.id).toBe('help');
  });

  it('says only what is true on this screen', () => {
    const text = () => guide().textContent;
    const again = (props) => { act(() => root.unmount()); open(props); };
    open();
    expect(text()).toContain('גוררים מהנקודות');
    for (let i = 0; i < 6; i += 1) press('ArrowLeft');
    expect(title()).toBe('הפעלה וצעדים');
    expect(text()).toContain('במקלדת');
    again({ many: false });
    expect(text()).not.toContain('גוררים');
    // A phone shows one window at a time and has no keyboard.
    again({ wide: false });
    expect(text()).toContain('1/11');
    expect(text()).not.toContain('גוררים');
    press('ArrowLeft');
    expect(text()).toContain('עוברים בין החלונות');
    press('ArrowLeft');
    expect(title()).toBe('הפעלה וצעדים');
    expect(text()).not.toContain('במקלדת');
    again({ wide: false, many: false });
    press('ArrowLeft');
    expect(text()).not.toContain('בין החלונות');
  });

  it('skips a part that is not on the screen', () => {
    const { draw } = BOXES;
    BOXES.draw = [0, 0, 0, 0];
    open();
    BOXES.draw = draw;
    expect(guide().textContent).toContain('1/11');
  });
});
