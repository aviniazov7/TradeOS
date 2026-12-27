// @vitest-environment happy-dom
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { SETUP_TYPES } from '../../utils/tradeContext';
import MarketContextLine from './MarketContextLine';

let view;
function show(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(node); });
  view = { el, unmount() { act(() => { root.unmount(); }); el.remove(); } };
  return el;
}

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { view?.unmount(); view = null; });

describe('MarketContextLine', () => {
  it('shows the answers of a trade in full', () => {
    const el = show(<MarketContextLine trade={{ marketRegime: 'High Volatility', setupType: SETUP_TYPES[4] }} />);
    expect(el.textContent).toContain('Market Regime High Volatility');
    expect(el.textContent).toContain(`Setup Type ${SETUP_TYPES[4]}`);
    expect(el.textContent).not.toContain('Direction Bias');
    expect(el.querySelector('.truncate')).toBeNull();
  });

  it('gives the expected direction the color of its button', () => {
    const word = (trade) => { const el = show(<MarketContextLine trade={trade} />); const list = [...el.querySelectorAll('bdi')].map((b) => [b.textContent, b.className.match(/text-(long|short|flat|text-primary)/)[1]]); view.unmount(); view = null; return list; };
    expect(word({ directionBias: 'Bullish' })).toEqual([['Bullish', 'long']]);
    expect(word({ directionBias: 'Bearish' })).toEqual([['Bearish', 'short']]);
    expect(word({ directionBias: 'Neutral' })).toEqual([['Neutral', 'flat']]);
    // A setup type of the user's own that happens to have the same name.
    expect(word({ marketRegime: 'Range', setupType: 'Bullish', directionBias: 'Up' })).toEqual([['Range', 'text-primary'], ['Bullish', 'text-primary'], ['Up', 'text-primary']]);
  });

  it('has a yellow for the day and one for the night', () => {
    const css = readFileSync(resolve(cwd(), 'src/styles/tokens.css'), 'utf8');
    const [night, day, ...more] = [...css.matchAll(/--status-flat: (#[0-9a-f]{6});/g)].map(([, color]) => color);
    expect(more).toEqual([]);
    expect(night).not.toBe(day);
    expect(readFileSync(resolve(cwd(), 'src/index.css'), 'utf8')).toContain('--color-flat: var(--status-flat);');
  });

  it('draws nothing for an old trade', () => {
    expect(show(<MarketContextLine trade={{ pair: 'EURUSD', session: 'London' }} />).innerHTML).toBe('');
  });
});
