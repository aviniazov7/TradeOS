// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

  describe('the line in the phone header', () => {
    const html = document.documentElement;
    const hidden = () => Number(html.style.getPropertyValue('--brand-line') || 0);
    const pullTo = async (...stops) => {
      await act(async () => { touch('touchstart', 100); });
      for (const y of stops) await act(async () => { touch('touchmove', 100 + y); });
    };
    let reload;
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      sessionStorage.clear();
      reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    });
    afterEach(() => { vi.useRealTimers(); reload.mockRestore(); });

    it('climbs with the finger, and is whole when letting go refreshes', async () => {
      await mount();
      await pullTo(20);
      expect(html.dataset.pull).toBeUndefined();
      const seen = [];
      for (const y of [30, 90, 150, 200]) {
        await act(async () => { touch('touchmove', 100 + y); });
        seen.push(hidden());
      }
      expect(html.dataset.pull).toBe('pulling');
      expect(seen[0]).toBeGreaterThan(1);
      expect(seen).toEqual([...seen].sort((a, b) => b - a));
      expect(seen[3]).toBe(0);
    });

    it('goes back to its place when the finger lets go too early', async () => {
      await mount();
      await pullTo(120);
      await act(async () => { touch('touchend'); });
      expect(html.dataset.pull).toBeUndefined();
      expect(html.style.getPropertyValue('--brand-line')).toBe('');
      await act(async () => { vi.advanceTimersByTime(2_000); });
      expect(reload).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('tradeos_climb')).toBeNull();
    });

    it.each([['the finger goes up', () => touch('touchmove', 60)], ['the system takes the touch', () => touch('touchcancel')]])('goes back when %s', async (why, go) => {
      await mount();
      await pullTo(150);
      await act(async () => { go(); });
      expect(html.dataset.pull).toBeUndefined();
      await act(async () => { touch('touchend'); vi.advanceTimersByTime(2_000); });
      expect(reload).not.toHaveBeenCalled();
    });

    it('climbs until the page is replaced, and tells the new page', async () => {
      await mount();
      await pullTo(260);
      await act(async () => { touch('touchend'); });
      expect(html.dataset.pull).toBe('refreshing');
      expect(sessionStorage.getItem('tradeos_climb')).toBe('1');
      expect(reload).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(700); });
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('takes the place of the circle, which stays for a tablet', async () => {
      await mount();
      const circle = host.querySelector('[data-testid="pull-circle"]').className.split(' ');
      expect(circle).toContain('hidden');
      expect(circle).toContain('md:flex');
    });
  });

  it('stops pulling when the finger moves up', async () => {
    const content = await mount();
    await act(async () => { touch('touchstart', 100); });
    await act(async () => { touch('touchmove', 150); });
    await act(async () => { touch('touchmove', 90); });
    expect(content.style.transition).toBe('transform 0.3s ease');
  });
});
