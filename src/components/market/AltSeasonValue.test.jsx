// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

// Synthetic data only: no market feeds are touched by this component.
vi.mock('../../services/globalMarket', () => ({ fetchGlobalMarket: vi.fn(async () => null) }));
vi.mock('./MarketSessionsCard', () => ({ default: () => null }));
vi.mock('../money/BigMoney', () => ({ default: () => null }));

const { AltSeasonValue } = await import('./MarketOverview');

describe('Alt Season value', () => {
  let el;
  let root;
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => {
    act(() => { root.unmount(); });
    el.remove();
  });

  function render(index) {
    el = document.createElement('div');
    el.setAttribute('dir', 'rtl');
    document.body.appendChild(el);
    root = createRoot(el);
    act(() => { root.render(<AltSeasonValue index={index} />); });
    return el.querySelector('[data-testid="alt-season-value"]');
  }

  it('keeps the score before its scale in an LTR isolate ("84/100")', () => {
    const value = render(84);
    expect(value.getAttribute('dir')).toBe('ltr');
    // The score is the first piece (RollingNumber keeps its value in sr-only).
    expect(value.firstElementChild.querySelector('.sr-only').textContent).toBe('84');
    // The scale is the last child, so LTR order paints it after the score.
    expect(value.lastElementChild.textContent).toBe('/100');
  });
});
