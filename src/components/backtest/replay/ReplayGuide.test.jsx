// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import ReplayGuide from './ReplayGuide';

// The parts of a pretend simulator, each a box on a screen of 1512 by 945.
const BOXES = {
  charts: [78, 208, 1098, 667], window: [79, 209, 697, 36], play: [1351, 892, 128, 36], pace: [1102, 892, 241, 36], jump: [299, 892, 173, 36],
  trade: [1184, 208, 304, 667], ai: [1380, 225, 60, 28], indicators: [1270, 225, 80, 28], display: [1200, 225, 60, 28], draw: [24, 208, 46, 411], screen: [113, 892, 178, 36],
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
  document.body.innerHTML = `<button id="help">?</button>${Object.keys(BOXES).filter((id) => id !== 'window').map((id) => `<div data-guide="${id}">${id === 'charts' ? '<div data-guide="window"></div>' : ''}</div>`).join('')}`;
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
    expect(guide().textContent).toContain('1/11');
    expect(ring()).toEqual([72, 202, 1110, 679]);
    press('ArrowLeft'); // the next one, the way Hebrew is read
    expect(title()).toBe('הכותרת של החלון');
    expect(ring()).toEqual([73, 203, 709, 48]);
    press('ArrowRight');
    press('ArrowRight'); // there is nothing before the first
    expect(title()).toBe('הגרפים');
  });

  it('goes straight to a part that is clicked, and shows what can be clicked', () => {
    open();
    mouse('pointermove', 'draw');
    expect(box(hover())).toEqual([18, 202, 58, 423]);
    mouse('click', 'draw');
    expect(title()).toBe('כלי ציור');
    expect(hover()).toBeNull();
    // The part it is on already, and the rest of the page, are not marked and do nothing.
    mouse('pointermove', 'draw');
    expect(hover()).toBeNull();
    mouse('click', null);
    expect(title()).toBe('כלי ציור');
    // The name of a window is a part of its own inside the charts.
    mouse('click', 'window');
    expect(title()).toBe('הכותרת של החלון');
  });

  it('opens the tab it talks about', () => {
    open();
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
    open();
    press('ArrowLeft');
    expect(guide().textContent).toContain('גוררים מהנקודות');
    act(() => root.unmount());
    open({ many: false, wide: false });
    press('ArrowLeft');
    expect(guide().textContent).not.toContain('גוררים');
    press('ArrowLeft');
    expect(guide().textContent).not.toContain('במקלדת');
  });

  it('skips a part that is not on the screen', () => {
    const { draw } = BOXES;
    BOXES.draw = [0, 0, 0, 0];
    open();
    BOXES.draw = draw;
    expect(guide().textContent).toContain('1/10');
  });
});
