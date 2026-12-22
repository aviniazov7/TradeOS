// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import PaneGrid from './PaneGrid';

let root;
const borders = () => [...document.querySelectorAll('[role="separator"]')];
const fire = (el, type, init = {}) => act(() => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, init);
  el.dispatchEvent(e);
});
function render(count, sizes) {
  const onSizes = vi.fn();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<PaneGrid count={count} sizes={sizes} onSizes={onSizes}>{Array.from({ length: count }, (_, i) => <div key={i} />)}</PaneGrid>));
  const grid = borders()[0]?.parentElement;
  if (grid) grid.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500 });
  return { onSizes, grid };
}

describe('the borders between the charts', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  it('are where there are two charts to divide', () => {
    render(1);
    expect(borders()).toHaveLength(0);
    act(() => root.unmount());
    render(2, { x: 0.5 });
    expect(borders().map((b) => b.getAttribute('aria-orientation'))).toEqual(['vertical']);
    act(() => root.unmount());
    document.body.innerHTML = '';
    render(4, { x: 0.5, y: 0.5 });
    expect(borders()).toHaveLength(2);
  });

  it('resize while dragged, and are saved once when let go', () => {
    const { onSizes, grid } = render(3, { x: 0.64, y: 0.5 });
    const [border] = borders();
    border.setPointerCapture = () => {};
    fire(border, 'pointerdown', { button: 0, pointerId: 1 });
    fire(border, 'pointermove', { clientX: 400, clientY: 0 });
    expect(grid.style.getPropertyValue('--x')).toBe('0.4');
    expect(onSizes).not.toHaveBeenCalled();
    fire(border, 'pointermove', { clientX: 5, clientY: 0 });
    fire(border, 'pointerup');
    expect(onSizes).toHaveBeenCalledTimes(1);
    const [{ x, y }] = onSizes.mock.calls[0];
    expect(y).toBe(0.5);
    expect(x).toBeGreaterThan(0.1); // a chart can not be dragged away
    fire(border, 'pointermove', { clientX: 700, clientY: 0 });
    expect(onSizes).toHaveBeenCalledTimes(1);
  });

  it('go back when the drag is interrupted', () => {
    const { onSizes, grid } = render(2, { x: 0.5 });
    const [border] = borders();
    border.setPointerCapture = () => {};
    fire(border, 'pointerdown', { button: 0, pointerId: 1 });
    fire(border, 'pointermove', { clientX: 300, clientY: 0 });
    fire(border, 'pointercancel');
    expect(grid.style.getPropertyValue('--x')).toBe('0.5');
    expect(onSizes).not.toHaveBeenCalled();
  });

  it('move with the arrows and reset with a double click', () => {
    const { onSizes } = render(3, { x: 0.4, y: 0.3 });
    const [width, height] = borders();
    fire(width, 'keydown', { key: 'ArrowRight' });
    expect(onSizes).toHaveBeenLastCalledWith({ x: 0.42, y: 0.3 });
    fire(height, 'keydown', { key: 'ArrowUp' });
    expect(onSizes).toHaveBeenLastCalledWith({ x: 0.4, y: 0.28 });
    fire(width, 'dblclick');
    expect(onSizes).toHaveBeenLastCalledWith({ x: 0.64, y: 0.3 });
  });
});
