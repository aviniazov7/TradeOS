// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import PullToRefresh from './PullToRefresh';
import { onRefresh } from '../../utils/pageRefresh';
import { CLIMB_MS } from '../../utils/pullToRefresh';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // The component only listens for touches on touch devices.
  if (!('ontouchstart' in window)) window.ontouchstart = null;
  // One test needs the tag of the main script, which is not run.
  window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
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
  await act(async () => { root.render(<PullToRefresh><article>content</article></PullToRefresh>); });
  return host.querySelector('article').parentElement;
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
    const letGo = () => act(async () => { touch('touchend'); });
    const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    let reload;
    let answer;
    let load;
    let stop;
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
      load = vi.fn(() => new Promise((done) => { answer = done; }));
      stop = onRefresh(load);
    });
    afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); reload.mockRestore(); document.head.innerHTML = ''; });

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
      await letGo();
      expect(html.dataset.pull).toBeUndefined();
      expect(html.style.getPropertyValue('--brand-line')).toBe('');
      expect(load).not.toHaveBeenCalled();
    });

    it.each([['the finger goes up', () => touch('touchmove', 60)], ['the system takes the touch', () => touch('touchcancel')]])('goes back when %s', async (why, go) => {
      await mount();
      await pullTo(260);
      await act(async () => { go(); });
      expect(html.dataset.pull).toBeUndefined();
      await letGo();
      expect(load).not.toHaveBeenCalled();
    });

    it('climbs until the new data is here, and the page stays the same page', async () => {
      const content = await mount();
      const inside = host.querySelector('article');
      await pullTo(260);
      await letGo();
      expect(html.dataset.pull).toBe('refreshing');
      expect(load).toHaveBeenCalledTimes(1);
      expect(content.style.transform).toBe('');
      expect(host.querySelector('[role="status"]').textContent).toBe('הנתונים מתרעננים');
      await wait(CLIMB_MS * 3 + 100);
      expect(html.dataset.pull).toBe('refreshing');
      // The answer comes in the middle of the fourth climb, and the line goes up to its place.
      await act(async () => { answer(); });
      expect(html.dataset.pull).toBe('refreshing');
      await wait(CLIMB_MS - 100);
      expect(html.dataset.pull).toBeUndefined();
      expect(host.querySelector('[role="status"]').textContent).toBe('');
      expect(host.querySelector('article')).toBe(inside);
      expect(reload).not.toHaveBeenCalled();
    });

    it('refreshes once, also when the page is pulled again meanwhile', async () => {
      await mount();
      await pullTo(260);
      await letGo();
      await pullTo(260);
      await letGo();
      expect(load).toHaveBeenCalledTimes(1);
      await act(async () => { answer(); });
      await wait(CLIMB_MS);
      await pullTo(260);
      await letGo();
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('loads the site again only for a new version of it', async () => {
      const page = (name) => `<script type="module" crossorigin src="/assets/${name}"></script>`;
      document.head.innerHTML = page('index-AAA.js');
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => page('index-BBB.js') })));
      await mount();
      await pullTo(260);
      await letGo();
      expect(reload).toHaveBeenCalledTimes(1);
      expect(html.dataset.pull).toBe('refreshing');
    });

    it('is quiet when the page is left before the answer', async () => {
      await mount();
      await pullTo(260);
      await letGo();
      await act(async () => { root.unmount(); });
      root = null;
      expect(html.dataset.pull).toBeUndefined();
      await act(async () => { answer(); });
      await wait(CLIMB_MS);
      expect(html.dataset.pull).toBeUndefined();
    });

    it('takes the place of the circle, which stays for a tablet', async () => {
      await mount();
      const circle = host.querySelector('[data-testid="pull-circle"]').className.split(' ');
      expect(circle).toContain('hidden');
      expect(circle).toContain('md:flex');
      const seen = () => host.querySelector('[data-testid="pull-circle"]').style.opacity;
      expect(seen()).toBe('0');
      await pullTo(260);
      await letGo();
      expect(seen()).toBe('1');
      await act(async () => { answer(); });
      await wait(CLIMB_MS);
      expect(seen()).toBe('0');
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
