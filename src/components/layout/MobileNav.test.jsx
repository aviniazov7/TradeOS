// @vitest-environment happy-dom
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import MobileNav from './MobileNav';

// The account in this test has no exchange connected: the case that used to
// show the floating "חיבור בורסה" chip above the tab bar.
const getConnectedExchanges = vi.fn(async () => []);
vi.mock('../../services/exchangeService', () => ({
  getConnectedExchanges: (...args) => getConnectedExchanges(...args),
}));

async function mount(path) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <LazyMotion features={domAnimation} strict>
          <MobileNav />
        </LazyMotion>
      </MemoryRouter>,
    );
  });
  return {
    el,
    cleanup: async () => {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('MobileNav', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    }
  });

  it.each(['/', '/journal', '/journal?tab=exchange', '/trade-ai', '/mentality'])(
    'shows no floating connect chip over the page at %s',
    async (path) => {
      const view = await mount(path);
      const nav = view.el.querySelector('nav[aria-label="ניווט ראשי"]');
      expect(nav).toBeTruthy();
      expect(view.el.querySelector('[data-testid="mobile-connect-exchange"]')).toBeNull();
      expect(view.el.querySelector('a[href="/journal?tab=exchange"]')).toBeNull();
      expect(view.el.textContent).not.toContain('חיבור בורסה');
      await view.cleanup();
    },
  );

  it('keeps the four tabs and the centre new-trade action', async () => {
    const view = await mount('/');
    const hrefs = [...view.el.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/journal', '/journal?new=1', '/trade-ai', '/market']);
    expect(view.el.querySelector('a[aria-label="עסקה חדשה"]')).toBeTruthy();
    await view.cleanup();
  });

  it.each([
    ['/', 'בית'],
    ['/weekly', 'בית'],
    ['/journal?tab=exchange', 'יומן'],
    ['/news', 'שוק'],
    ['/profile', undefined],
  ])('marks the tab a page lives under: %s', async (path, label) => {
    const view = await mount(path);
    const marked = [...view.el.querySelectorAll('nav a')].filter((a) => a.querySelector('.font-semibold'));
    expect(marked.map((a) => a.textContent)).toEqual(label ? [label] : []);
    await view.cleanup();
  });

  it('has no frame, by night and by day', async () => {
    const view = await mount('/');
    const bar = view.el.querySelector('nav > div');
    expect(bar.className).not.toMatch(/(^|\s)(border|ring)/);
    expect(bar.style.border).toBe('');
    expect(bar.style.boxShadow).toBe('var(--nav-shadow)');
    // A line inside the edge, or a shadow with no blur, would draw the frame again.
    const shadows = [...readFileSync(resolve(cwd(), 'src/styles/tokens.css'), 'utf8').matchAll(/--nav-shadow: ([^;]+);/g)].map((m) => m[1]);
    expect(shadows).toHaveLength(2);
    for (const shadow of shadows) expect(shadow).toMatch(/^0 \d+px [1-9]\d*px rgba\([^)]+\)$/);
    await view.cleanup();
  });

  it('does not query the connected exchanges on every navigation', async () => {
    getConnectedExchanges.mockClear();
    const view = await mount('/journal');
    expect(getConnectedExchanges).not.toHaveBeenCalled();
    await view.cleanup();
  });

  it('drops the CSS that lifted the removed chip', () => {
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    expect(css).not.toContain('mobile-connect-chip');
  });
});
