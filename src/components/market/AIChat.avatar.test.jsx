// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';

vi.mock('../../services/groqApi', () => ({ sendMessageStream: vi.fn() }));
vi.mock('../../services/coingeckoApi', () => ({ fetchCoinChart: vi.fn() }));
vi.mock('../../hooks/useAiUsage', () => ({
  useAiUsage: () => ({ loading: false, limit: 200, used: 0, premium: true, refresh: vi.fn() }),
}));

const { default: AIChat } = await import('./AIChat');

let root;
let el;
beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  localStorage.clear();
});

describe('TradeAI chat welcome', () => {
  it('shows the welcome text without a second avatar (the page header has one)', async () => {
    localStorage.clear();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => {
      root.render(<LazyMotion features={domAnimation} strict><AIChat trades={[]} /></LazyMotion>);
    });
    expect(el.textContent).toContain('הסוכן מכיר כל עסקה שלך');
    expect(el.querySelectorAll('[data-testid="coach-avatar"]')).toHaveLength(0);
  });
});
