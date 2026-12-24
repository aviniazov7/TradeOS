// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';

vi.mock('../../services/groqApi', () => ({ sendMessageStream: vi.fn() }));
vi.mock('../../services/coingeckoApi', () => ({ fetchCoinChart: vi.fn() }));
vi.mock('../../hooks/useAiUsage', () => ({
  useAiUsage: () => ({ loading: false, limit: 200, used: 0, premium: true, refresh: vi.fn() }),
}));

const { default: AIChat } = await import('./AIChat');

const STORAGE_KEY = 'tradeos-ai-conversations';
const conversation = (id, title, updatedAt) => ({
  id, title, updatedAt, messages: [{ role: 'user', text: `${title} - שאלה` }, { role: 'assistant', text: `${title} - תשובה` }],
});

let root;
let el;
const button = (name) => [...document.body.querySelectorAll('button')].find((node) => node.title === name || node.textContent.startsWith(name));
const click = (node) => act(async () => { node.click(); });
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY)).map(({ id }) => id);

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  window.HTMLElement.prototype.animate = () => ({
    cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
    finished: Promise.resolve(), ready: Promise.resolve(), currentTime: 0, playState: 'finished',
  });
});
beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify([conversation('b', 'ביטקוין', 2000), conversation('a', 'זהב', 1000)]));
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(<LazyMotion features={domAnimation} strict><AIChat trades={[]} /></LazyMotion>);
  });
  await click(button('היסטוריית שיחות'));
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  localStorage.clear();
});

describe('a new chat', () => {
  it('opens at its title, and a saved one at its last answer', async () => {
    const down = vi.fn();
    const before = window.HTMLElement.prototype.scrollIntoView;
    window.HTMLElement.prototype.scrollIntoView = down;
    try {
      await act(async () => { root.unmount(); });
      localStorage.clear();
      root = createRoot(el);
      await act(async () => {
        root.render(<LazyMotion features={domAnimation} strict><AIChat trades={[]} /></LazyMotion>);
      });
      expect(down).not.toHaveBeenCalled();
      await act(async () => { root.unmount(); });
      localStorage.setItem(STORAGE_KEY, JSON.stringify([conversation('a', 'זהב', 1000)]));
      root = createRoot(el);
      await act(async () => {
        root.render(<LazyMotion features={domAnimation} strict><AIChat trades={[]} /></LazyMotion>);
      });
      expect(el.textContent).toContain('זהב - תשובה');
      expect(down).toHaveBeenCalled();
    } finally {
      window.HTMLElement.prototype.scrollIntoView = before;
    }
  });
});

describe('the list of conversations', () => {
  it('opens a conversation and closes', async () => {
    await click(button('זהב'));
    expect(el.textContent).toContain('זהב - תשובה');
    expect(button('ביטקוין')).toBeUndefined();
  });

  it('deletes a conversation without opening it, and stays open for the next one', async () => {
    await click([...document.body.querySelectorAll('button')].filter((node) => node.title === 'מחק שיחה').pop());
    expect(saved()).toEqual(['b']);
    expect(el.textContent).not.toContain('זהב - תשובה');
    expect(button('ביטקוין')).toBeTruthy();
    expect(button('זהב')).toBeUndefined();
  });

  it('closes with Escape and with a click beside it', async () => {
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(button('זהב')).toBeUndefined();
    await click(button('היסטוריית שיחות'));
    expect(button('זהב')).toBeTruthy();
    await click(document.body.querySelector('.fixed.inset-0'));
    expect(button('זהב')).toBeUndefined();
  });
});
