// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import ResizableGrid from './ResizableGrid';
import { defaultSizes, getLayout, movePane } from '../../utils/terminalLayout';

// Panes that change places. 3l: `a` on the left over the full height, `b` above `c` on the right.
const LAYOUTS = [
  getLayout('3l'),
  { id: '3r', areas: [['b', 'a'], ['c', 'a']], cols: [0.36, 0.64] },
  { id: '3b', areas: [['b', 'c'], ['a', 'a']], rows: [0.4, 0.6] },
];
// Where the panes and the marks of the sides are on the pretend screen, 1000 by 400.
const BOXES = { 0: [0, 0, 600, 400], 1: [600, 0, 1000, 200], 2: [600, 200, 1000, 400], bottom: [480, 360, 520, 395], right: [960, 180, 995, 220] };
let root;
let built;
let onMove;
let shown; // what the page keeps: { layout, sizes, names }

function Pane({ name }) {
  useEffect(() => { built.push(name); }, [name]);
  return <><button type="button" data-grip id={`grip-${name}`}>{name}</button><p id={`body-${name}`}>chart</p></>;
}

function render(props = {}) {
  const { layout, sizes, names } = shown;
  root ||= createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(
    <ResizableGrid
      layout={layout} sizes={sizes} renderPane={(i) => <Pane name={names[i]} />} paneKey={(i) => names[i]}
      planMove={(from, to) => movePane({ layout, sizes, from, to, layouts: LAYOUTS })} onMove={onMove} {...props}
    />,
  ));
}
/** What the page does with a move. */
const keep = (plan) => { shown = { layout: plan.layout, sizes: plan.sizes, names: plan.order.map((i) => shown.names[i]) }; render(); };

const el = (id) => document.getElementById(id);
const pointer = (target, type, x, y, more) => act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x, clientY: y, ...more })); });
const pull = (name, x, y) => { pointer(el(`grip-${name}`), 'pointerdown', 10, 10); pointer(el(`grip-${name}`), 'pointermove', x, y); };
const letGo = (x, y) => pointer(el('grip-x'), 'pointerup', x, y);
const press = (target, key) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); act(() => { target.dispatchEvent(e); }); return e; };
const grid = () => el('body-x').closest('[data-pane]').parentElement;
/** The arrangement on the screen, with the names of the panes in their places. */
const screen = () => ['x', 'y', 'z'].reduce((text, name) => text.replaceAll(el(`body-${name}`).closest('[data-pane]').style.gridArea, name.toUpperCase()), grid().style.gridTemplateAreas);
const START = '"X Y" "X Z"';

describe('a pane of the grid', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      const [left, top, right, bottom] = BOXES[this.dataset.side ?? this.dataset.pane] || [-9, -9, -9, -9];
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    });
  });
  beforeEach(() => { built = []; onMove = vi.fn(); shown = { layout: LAYOUTS[0], sizes: defaultSizes(LAYOUTS[0]), names: ['x', 'y', 'z'] }; });
  afterEach(() => { act(() => root.unmount()); root = null; document.body.innerHTML = ''; });

  it('is dragged to the other side with its size, and shows it before it is let go', () => {
    render();
    expect(screen()).toBe(START);
    const before = grid().style.gridTemplateColumns;
    pull('x', 800, 100);
    expect(screen()).toBe('"Y X" "Z X"');
    expect(grid().style.gridTemplateColumns).toBe(before.split(' ').reverse().join(' '));
    expect(document.querySelector('[data-testid="pane-held"]').closest('[data-pane]').contains(el('body-x'))).toBe(true);
    expect(onMove).not.toHaveBeenCalled();
    letGo(800, 100);
    expect(onMove).toHaveBeenCalledTimes(1);
    keep(onMove.mock.calls[0][0]);
    expect(screen()).toBe('"Y X" "Z X"');
    expect(document.querySelector('[data-testid="pane-held"], [data-side]')).toBeNull();
  });

  it('takes the place of the one it is dragged onto', () => {
    render();
    pull('z', 700, 100);
    expect(screen()).toBe('"X Z" "X Y"');
    // Small onto big: now it is the big one.
    pointer(el('grip-z'), 'pointermove', 300, 100);
    expect(screen()).toBe('"Z Y" "Z X"');
  });

  it('gets a whole side when it is let go on the mark of that side', () => {
    render();
    pull('x', 700, 100);
    // Only for sides that change something: it already has the left, and there is no layout for the top.
    expect([...document.querySelectorAll('[data-side]')].map((m) => m.dataset.side)).toEqual(['right', 'bottom']);
    pointer(el('grip-x'), 'pointermove', 500, 380);
    expect(screen()).toBe('"Y Z" "X X"');
    letGo(500, 380);
    expect(onMove.mock.calls[0][0].layout.id).toBe('3b');
  });

  it('goes to the nearest place when the pointer leaves the grid', () => {
    render();
    pull('x', 1300, 390);
    expect(screen()).toBe('"Y X" "Z X"');
  });

  it('stays when it is let go on its own place, after a click, or on Escape', () => {
    render();
    pull('x', 800, 100);
    pointer(el('grip-x'), 'pointermove', 200, 300);
    expect(screen()).toBe(START);
    letGo(200, 300);
    pull('x', 12, 13);
    letGo(12, 13);
    const page = vi.fn();
    window.addEventListener('keydown', page);
    pull('x', 800, 100);
    press(document.body, 'Escape');
    expect(screen()).toBe(START);
    letGo(800, 100);
    window.removeEventListener('keydown', page);
    expect(page).not.toHaveBeenCalled(); // Escape has other meanings on the page
    expect(onMove).not.toHaveBeenCalled();
  });

  it('is not moved by anything else in it, or by another mouse button', () => {
    render();
    for (const [target, more] of [[el('body-x'), {}], [el('grip-x'), { button: 2 }]]) {
      pointer(target, 'pointerdown', 10, 10, more);
      pointer(target, 'pointermove', 700, 100, more);
      pointer(target, 'pointerup', 700, 100, more);
    }
    press(el('body-x'), 'ArrowRight');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('moves with the arrow keys of its grip, onto its neighbor or to a side', () => {
    render();
    const go = (name, key) => { expect(press(el(`grip-${name}`), key).defaultPrevented).toBe(true); const [plan] = onMove.mock.calls.pop() || []; if (plan) keep(plan); return screen(); };
    expect(go('x', 'ArrowRight')).toBe('"Y X" "Z X"');
    expect(go('x', 'ArrowDown')).toBe('"Y Z" "X X"');
    expect(go('z', 'ArrowLeft')).toBe('"Z Y" "X X"');
    // Nothing on that side. The key is still the grip's, not the page's.
    expect(go('x', 'ArrowDown')).toBe('"Z Y" "X X"');
    expect(press(el('grip-x'), 'Enter').defaultPrevented).toBe(false);
  });

  it('is never built again, and never leaves the document, so its grip keeps the focus', () => {
    render();
    const chart = el('body-x');
    const order = () => [...grid().querySelectorAll('[data-pane] p')].map((p) => p.id);
    const first = order();
    for (const [name, key] of [['x', 'ArrowRight'], ['x', 'ArrowDown'], ['z', 'ArrowLeft']]) { press(el(`grip-${name}`), key); keep(onMove.mock.calls.pop()[0]); }
    expect(el('body-x')).toBe(chart);
    expect(built).toEqual(['x', 'y', 'z']);
    expect(order()).toEqual(first);
  });

  it('stays put in a grid that does not ask for it, or when one pane fills it', () => {
    for (const props of [{ onMove: undefined, planMove: undefined }, { maximized: 0 }]) {
      render(props);
      pull('x', 700, 100);
      expect(document.querySelector('[data-testid="pane-held"]')).toBeNull();
      letGo(700, 100);
      expect(press(el('grip-x'), 'ArrowRight').defaultPrevented).toBe(false);
    }
    expect(onMove).not.toHaveBeenCalled();
  });
});
