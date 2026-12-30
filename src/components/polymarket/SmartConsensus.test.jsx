// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { LRM } from '../../utils/formatters';

const wallet = (n) => ({ wallet: `0x${String(n).repeat(40)}`, name: `Wallet ${n}`, profileImage: `https://pics.example/${n}.png` });

vi.mock('../../hooks/useSmartConsensus', () => ({
  useSmartConsensus: () => ({
    consensus: [{
      conditionId: '0x1', title: 'Example market', outcome: 'Yes', icon: '', curPrice: 0.5,
      holders: 3, valueUsd: 187000, pnlUsd: -9000, wallets: [wallet(1), wallet(2), wallet(3)],
    }],
    cohortSize: 20, loading: false, error: '', refetch: vi.fn(),
  }),
}));

import SmartConsensus from './SmartConsensus';

describe('SmartConsensus row', () => {
  let root;
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true; // no animation left to cancel on unmount
  });
  beforeEach(async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => {
      root.render(
        <LazyMotion features={domAnimation} strict>
          <MemoryRouter><SmartConsensus /></MemoryRouter>
        </LazyMotion>,
      );
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
  });

  it('shows a loss with the minus in front', () => {
    const loss = [...document.querySelectorAll('.text-loss')].find((n) => n.textContent.includes('$'));
    expect(loss.textContent).toBe(`${LRM}-$9.0K`);
  });

  // Tailwind 4 spaces a row with logical margins, which already follow RTL.
  // Reversing them again pulls the first picture over the text before it.
  it('does not reverse the overlap of the wallet pictures', () => {
    const stack = document.querySelector('img[title="Wallet 1"]').parentElement;
    expect(stack.querySelectorAll('img')).toHaveLength(3);
    expect(stack.className).not.toContain('space-x-reverse');
  });
});
