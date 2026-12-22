// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import ResizableGrid from './ResizableGrid';
import { defaultSizes, getLayout } from '../../utils/terminalLayout';

// Panes that trade places. 3l: `a` on the left over the full height, `b` above `c` on the right.
const LAYOUT = getLayout('3l');
const BOXES = [[0, 0, 600, 400], [600, 0, 1000, 200], [600, 200, 1000, 400]];
let root;
let built;
let onMove;

function Pane({ name }) {
  useEffect(() => { built.push(name); }, [name]);
  return <><button type="button" data-grip id={`grip-${name}`}>{name}</button><p id={`body-${name}`}>chart</p></>;
}

function render(names = ['x', 'y', 'z'], props = {}) {
  root ||= createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(
    <ResizableGrid layout={LAYOUT} sizes={defaultSizes(LAYOUT)} renderPane={(i) => <Pane name={names[i]} />} paneKey={(i) => names[i]} onMove={onMove} {...props} />,
  ));
  document.querySelectorAll('[data-pane]').forEach((el) => {
    const [left, top, right, bottom] = BOXES[el.dataset.pane];
    el.getBoundingClientRect = () => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  });
}
const el = (id) => document.getElementById(id);
const pointer = (target, type, x, y, more) => act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x, clientY: y, ...more })); });
const press = (target, key) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); act(() => { target.dispatchEvent(e); }); return e; };
const place = (name) => el(`body-${name}`).closest('[data-pane]').style.gridArea;
const drop = () => document.querySelector('[data-testid="pane-drop"]')?.closest('[data-pane]').dataset.pane;

describe('a pane of the grid', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { built = []; onMove = vi.fn(); });
  afterEach(() => { act(() => root.unmount()); root = null; document.body.innerHTML = ''; });

  it('is dragged by its grip onto the place of another', () => {
    render();
    pointer(el('grip-x'), 'pointerdown', 10, 10);
    pointer(el('grip-x'), 'pointermove', 700, 300);
    expect(drop()).toBe('2');
    pointer(el('grip-x'), 'pointermove', 700, 100);
    expect(drop()).toBe('1'); // the place under the pointer is marked
    expect(onMove).not.toHaveBeenCalled();
    pointer(el('grip-x'), 'pointerup', 700, 100);
    expect(onMove.mock.calls).toEqual([[0, 1]]);
    expect(drop()).toBeUndefined();
  });

  it('stays when it is let go on itself, outside, or after a click', () => {
    render();
    for (const [x, y] of [[300, 300], [1200, 100], [12, 13]]) {
      pointer(el('grip-x'), 'pointerdown', 10, 10);
      pointer(el('grip-x'), 'pointermove', 700, 100);
      if (x === 12) { pointer(el('grip-x'), 'pointercancel', 700, 100); pointer(el('grip-x'), 'pointerdown', 10, 10); }
      pointer(el('grip-x'), 'pointermove', x, y);
      pointer(el('grip-x'), 'pointerup', x, y);
    }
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

  it('moves with the arrow keys of its grip', () => {
    render();
    expect(press(el('grip-x'), 'ArrowRight').defaultPrevented).toBe(true);
    press(el('grip-z'), 'ArrowUp');
    expect(onMove.mock.calls).toEqual([[0, 1], [2, 1]]);
    // Nothing on that side. The key is still the grip's, not the page's.
    expect(press(el('grip-x'), 'ArrowLeft').defaultPrevented).toBe(true);
    expect(press(el('grip-x'), 'Enter').defaultPrevented).toBe(false);
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it('goes to its new place as it is, and is not built again', () => {
    render();
    const chart = el('body-x');
    expect(built).toEqual(['x', 'y', 'z']);
    render(['y', 'x', 'z']);
    expect([place('x'), place('y'), place('z')]).toEqual(['b', 'a', 'c']);
    expect(el('body-x')).toBe(chart);
    expect(built).toHaveLength(3);
  });

  it('stays put in a grid that does not ask for it, or when one pane fills it', () => {
    for (const props of [{ onMove: undefined }, { maximized: 0 }]) {
      render(undefined, props);
      pointer(el('grip-x'), 'pointerdown', 10, 10);
      pointer(el('grip-x'), 'pointermove', 700, 100);
      expect(drop()).toBeUndefined();
      pointer(el('grip-x'), 'pointerup', 700, 100);
      expect(press(el('grip-x'), 'ArrowRight').defaultPrevented).toBe(false);
    }
    expect(onMove).not.toHaveBeenCalled();
  });
});
