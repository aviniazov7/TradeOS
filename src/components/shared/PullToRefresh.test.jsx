// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import PullToRefresh from './PullToRefresh';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // The component only listens for touches on touch devices.
  if (!('ontouchstart' in window)) window.ontouchstart = null;
});

let root = null;
let host = null;

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
});

async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<PullToRefresh><p>content</p></PullToRefresh>); });
  return host.querySelector('p').parentElement;
}

function touch(type, y) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  ev.touches = y == null ? [] : [{ clientY: y }];
  document.dispatchEvent(ev);
}

describe('PullToRefresh', () => {
  it('eases the content when idle', async () => {
    const content = await mount();
    expect(content.style.transition).toBe('transform 0.3s ease');
  });

  it('tracks the finger with no transition while pulling', async () => {
    const content = await mount();
    await act(async () => { touch('touchstart', 100); });
    await act(async () => { touch('touchmove', 150); });
    expect(content.style.transition).toBe('none');
    expect(content.style.transform).toBe('translateY(6px)');
  });

  it('eases back once the finger is released below the threshold', async () => {
    const content = await mount();
    await act(async () => { touch('touchstart', 100); });
    await act(async () => { touch('touchmove', 150); });
    await act(async () => { touch('touchend'); });
    expect(content.style.transition).toBe('transform 0.3s ease');
    expect(content.style.transform).toBe('');
  });

  it('stops pulling when the finger moves up', async () => {
    const content = await mount();
    await act(async () => { touch('touchstart', 100); });
    await act(async () => { touch('touchmove', 150); });
    await act(async () => { touch('touchmove', 90); });
    expect(content.style.transition).toBe('transform 0.3s ease');
  });
});
