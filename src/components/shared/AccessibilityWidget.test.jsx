// @vitest-environment happy-dom
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import AccessibilityWidget from './AccessibilityWidget';

async function mount(path = '/journal') {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <AccessibilityWidget />
      </MemoryRouter>,
    );
  });
  return {
    cleanup: async () => {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('AccessibilityWidget', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('marks the corner button so the push banner can lift it', async () => {
    const view = await mount('/journal');
    const fab = document.querySelector('[data-testid="a11y-fab"]');
    expect(fab).toBeTruthy();
    expect(fab.className).toContain('a11y-fab');
    expect(fab.className).toContain('left-3');
    expect(fab.className).toContain('bottom-[calc(env(safe-area-inset-bottom,0px)+6.25rem)]');
    expect(fab.getAttribute('aria-label')).toBe('פתיחת תפריט נגישות');
    await view.cleanup();
  });

  it.each(['/', '/journal', '/trade-ai', '/login', '/welcome'])('is on every page and every screen: %s', async (path) => {
    const view = await mount(path);
    const fab = document.querySelector('[data-testid="a11y-fab"]');
    expect(fab.className).not.toMatch(/(^|[\s:])hidden(\s|$)/);
    const menu = () => document.querySelector('[role="dialog"][aria-label="תפריט נגישות"]');
    expect(menu()).toBeNull();
    await act(async () => { fab.click(); });
    expect(menu()).toBeTruthy();
    await view.cleanup();
  });

  it('sits above the box of the chat on a phone, and above the push banner when that is open', () => {
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    const chat = css.indexOf('html[data-chat-box] .a11y-fab {');
    expect(chat).toBeGreaterThan(0);
    expect(css.slice(chat, css.indexOf('}', chat))).toContain('var(--chat-box, 4.125rem)');
    expect(css.lastIndexOf('@media', chat)).toBe(css.lastIndexOf('@media (max-width: 767px)', chat));
    // The two rules weigh the same, so the one of the banner has to come later.
    expect(css.indexOf("html[data-push-nudge='open'] .a11y-fab")).toBeGreaterThan(chat);
  });

  it.each(['/login', '/welcome', '/demo', '/share/abc', '/redeem/CODE', '/accessibility'])('does not reserve nav clearance on pages without the tab bar: %s', async (path) => {
    const view = await mount(path);
    const fab = document.querySelector('[data-testid="a11y-fab"]');
    expect(fab.className).toContain('bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]');
    expect(fab.className).not.toContain('6.25rem');
    await view.cleanup();
  });
});
