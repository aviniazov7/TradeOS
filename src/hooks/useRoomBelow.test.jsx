// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useRoomBelow } from './useRoomBelow';

const OriginalObserver = globalThis.ResizeObserver;
let screen;
let watched;
let root;
let shown;

function Box() {
  const { ref, room, slack } = useRoomBelow();
  return <div ref={ref} data-testid="box">{room === null ? 'unknown' : `${room}/${slack}`}</div>;
}

/** A page like the app's: a scroller under the header, a padded main, and the bottom bar. */
async function show({ inApp = true } = {}) {
  const scroller = document.createElement('div');
  if (inApp) scroller.id = 'app-scroll';
  const main = document.createElement('main');
  scroller.appendChild(main);
  document.body.appendChild(scroller);
  const bar = document.createElement('nav');
  bar.setAttribute('data-bottom-bar', '');
  document.body.appendChild(bar);
  Object.defineProperty(scroller, 'clientHeight', { get: () => screen.height - screen.header });
  scroller.getBoundingClientRect = () => ({ top: screen.header, bottom: screen.height });
  bar.getClientRects = () => (screen.bar ? [{}] : []);
  bar.getBoundingClientRect = () => ({ top: screen.height - screen.bar });
  main.style.paddingBottom = `${screen.padding}px`;
  root = createRoot(main);
  await act(async () => { root.render(<Box />); });
  shown = [scroller, bar];
}
const text = () => document.querySelector('[data-testid="box"]').textContent;
const resize = () => act(async () => { watched.forEach((callback) => callback()); });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // A phone of 715px: 88 for the header, and a bar that starts 79 above the end.
  screen = { height: 715, header: 88, bar: 79, padding: 168, above: 110 };
  watched = [];
  globalThis.ResizeObserver = class {
    constructor(callback) { watched.push(callback); }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(window.HTMLElement.prototype, 'offsetTop', { configurable: true, get() { return this.dataset?.testid === 'box' ? screen.above : 0; } });
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.closest?.('#app-scroll') === this ? null : this.closest?.('#app-scroll') ?? null; } });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  shown.forEach((node) => node.remove());
  globalThis.ResizeObserver = OriginalObserver;
  delete window.HTMLElement.prototype.offsetTop;
  delete window.HTMLElement.prototype.offsetParent;
});

describe('useRoomBelow', () => {
  it('goes down to the bottom bar, and gives back what the page kept for it', async () => {
    await show();
    // 627 on screen, less 110 above the box, 79 of the bar and 8 between them.
    expect(text()).toBe('430/81');
  });

  it('follows a banner that opens and closes above the box', async () => {
    await show();
    screen.above = 148;
    await resize();
    expect(text()).toBe('392/81');
    screen.above = 110;
    await resize();
    expect(text()).toBe('430/81');
  });

  it('goes to the end of the page where there is no bar', async () => {
    Object.assign(screen, { height: 900, header: 64, bar: 0, padding: 24, above: 163 });
    await show();
    expect(text()).toBe('649/0');
  });

  it('knows nothing outside the app frame', async () => {
    await show({ inApp: false });
    expect(text()).toBe('unknown');
  });
});
