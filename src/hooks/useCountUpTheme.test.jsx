// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useCountUp } from './useCountUp';
import { useTheme } from './useTheme';

const auth = vi.hoisted(() => ({ user: { uid: 'u1' } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove('light');
  auth.user = { uid: 'u1' };
});

function Probe({ useHook, args, seen }) {
  const value = useHook(...args);
  useEffect(() => { seen.push(value); });
  return null;
}
async function render(useHook, args, seen) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<Probe useHook={useHook} args={args} seen={seen} />); });
}

function mockReducedMotion(matches) {
  window.matchMedia = vi.fn(() => ({ matches, addEventListener() {}, removeEventListener() {} }));
}

describe('useCountUp', () => {
  it('shows the target at once with reduced motion', async () => {
    mockReducedMotion(true);
    const seen = [];
    await render(useCountUp, [42], seen);
    expect(seen).toEqual([42]);
    await render(useCountUp, [50], seen);
    expect(seen.at(-1)).toBe(50);
  });

  it('counts up to the target over the duration', async () => {
    mockReducedMotion(false);
    let now = 0;
    const frames = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const runFrame = async (t) => { now = t; const cb = frames.shift(); await act(async () => { cb(t); }); };
    const seen = [];
    await render(useCountUp, [100, 900], seen);
    expect(seen.at(-1)).toBe(0);
    await runFrame(450);
    expect(seen.at(-1)).toBeGreaterThan(0);
    expect(seen.at(-1)).toBeLessThan(100);
    await runFrame(900);
    expect(seen.at(-1)).toBe(100);
    expect(frames).toHaveLength(0);
  });
});

describe('useTheme', () => {
  it('reads each account its own saved theme', async () => {
    localStorage.setItem('tradeos_theme_u1', 'light');
    localStorage.setItem('tradeos_theme_u2', 'dark');
    const seen = [];
    await render(useTheme, [], seen);
    expect(seen.at(-1).theme).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    auth.user = { uid: 'u2' };
    await render(useTheme, [], seen);
    expect(seen.at(-1).theme).toBe('dark');
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });

  it('never saves the previous account theme under the new account', async () => {
    localStorage.setItem('tradeos_theme_u1', 'light');
    const seen = [];
    await render(useTheme, [], seen);
    const spy = vi.spyOn(localStorage, 'setItem');
    auth.user = { uid: 'u2' };
    await render(useTheme, [], seen);
    const u2Writes = spy.mock.calls.filter(([k]) => k === 'tradeos_theme_u2');
    expect(u2Writes.length).toBeGreaterThan(0);
    expect(u2Writes.every(([, v]) => v === 'dark')).toBe(true);
  });

  it('toggles and saves the theme', async () => {
    const seen = [];
    await render(useTheme, [], seen);
    expect(seen.at(-1).isDark).toBe(true);
    await act(async () => { seen.at(-1).toggleTheme(); });
    expect(seen.at(-1).theme).toBe('light');
    expect(localStorage.getItem('tradeos_theme_u1')).toBe('light');
  });

  it('is dark and saves nothing when signed out', async () => {
    auth.user = null;
    const seen = [];
    await render(useTheme, [], seen);
    expect(seen.at(-1).theme).toBe('dark');
    expect(localStorage.length).toBe(0);
  });
});
