// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import AgentAvatar from './AgentAvatar';
import ThinkingIndicator from './ThinkingIndicator';
import PageHeader from './PageHeader';

let root;
let el;
async function render(ui) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(<LazyMotion features={domAnimation} strict>{ui}</LazyMotion>);
  });
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // happy-dom rejects framer-motion's cancelled animations on unmount; the
  // step text's fade is not what these tests check.
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

const avatars = () => [...el.querySelectorAll('[data-testid="coach-avatar"]')];

describe('the TradeAI avatar across the app', () => {
  it('thinks inside the "TradeAI is thinking" indicator', async () => {
    await render(<ThinkingIndicator steps={['קורא את היומן']} />);
    expect(avatars()).toHaveLength(1);
    expect(avatars()[0].dataset.thinking).toBe('true');
    expect(el.textContent).toContain('TradeAI');
  });

  it('takes the icon tile\'s place in a page header', async () => {
    await render(<PageHeader icon={Sparkles} avatar={<AgentAvatar size="w-full h-full" />} title="TradeAI" />);
    expect(el.querySelector('[data-testid="page-header-avatar"] [data-testid="coach-avatar"]')).toBeTruthy();
    // The lucide icon is not drawn next to it.
    expect(el.querySelector('svg.lucide')).toBeNull();
  });

  it('keeps the plain icon tile when a header has no avatar', async () => {
    await render(<PageHeader icon={Sparkles} title="אחר" />);
    expect(el.querySelector('[data-testid="page-header-avatar"]')).toBeNull();
    expect(el.querySelector('svg.lucide')).toBeTruthy();
  });

  it('gives every avatar on a page its own gradient and clip ids', async () => {
    await render(<><AgentAvatar /><AgentAvatar still /><AgentAvatar thinking /></>);
    const ids = [...el.querySelectorAll('[data-testid="coach-avatar"] [id]')].map((n) => n.id);
    expect(ids).toHaveLength(9);
    expect(new Set(ids).size).toBe(9);
    for (const a of avatars()) {
      const own = [...a.querySelectorAll('[id]')].map((n) => n.id);
      for (const ref of a.innerHTML.match(/url\(#([^)]+)\)/g)) {
        expect(own).toContain(ref.slice(5, -1));
      }
    }
  });
});
