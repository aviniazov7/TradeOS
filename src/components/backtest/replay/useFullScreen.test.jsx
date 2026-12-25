// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useFullScreen } from './useFullScreen';

function Screen({ wide }) {
  const { covers, on, toggle } = useFullScreen(wide);
  return <main data-covers={covers}>{toggle && <button type="button" aria-pressed={on} onClick={toggle} />}</main>;
}

let root;
const browser = { element: null };
const page = document.documentElement;
/** Are the bars of the app hidden, does the simulator fill the window, and is its button on? */
const now = () => [page.hasAttribute('data-replay-full'), document.querySelector('main')?.dataset.covers === 'true', document.querySelector('button')?.getAttribute('aria-pressed') === 'true'];
const press = () => act(async () => { document.querySelector('button').click(); });
const open = (wide) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<Screen wide={wide} />));
};
const close = () => { act(() => root.unmount()); root = null; document.body.innerHTML = ''; };
/** What the browser does when it goes in or out, by the button or by Escape. */
const turn = (element) => { browser.element = element; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };

describe('the simulator over the whole window', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    browser.element = null;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => browser.element });
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
    page.requestFullscreen = vi.fn(() => turn(page));
    document.exitFullscreen = vi.fn(() => turn(null));
  });
  afterEach(() => { if (root) close(); });

  it('is always so on a computer, and the button is the full screen of the browser', async () => {
    open(true);
    expect(now()).toEqual([true, true, false]);
    await press();
    expect(page.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(now()).toEqual([true, true, true]);
    // Escape is the browser's own: the button hears about it.
    act(() => { turn(null); });
    expect(now()).toEqual([true, true, false]);
  });

  it('does not leave the browser in full screen, or the app without its bars, when it is closed', async () => {
    open(true);
    await press();
    close();
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(browser.element).toBeNull();
    expect(now()).toEqual([false, false, false]);
  });

  it('has no button where the browser has no full screen, and stays quiet when it refuses', async () => {
    page.requestFullscreen = vi.fn(() => Promise.reject(new TypeError('not allowed')));
    open(true);
    await press();
    expect(now()).toEqual([true, true, false]);
    close();
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
    open(true);
    expect(document.querySelector('button')).toBeNull();
  });

  it('is asked for on a phone, without the browser', async () => {
    open(false);
    expect(now()).toEqual([false, false, false]);
    await press();
    expect(now()).toEqual([true, true, true]);
    await press();
    expect(now()).toEqual([false, false, false]);
    expect(page.requestFullscreen).not.toHaveBeenCalled();
  });
});
