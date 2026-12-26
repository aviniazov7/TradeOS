// @vitest-environment happy-dom
import { act, useEffect, useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { EMPTY_CONTEXT, SETUP_TYPES } from '../../utils/tradeContext';

const list = vi.hoisted(() => ({ add: null }));
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: ['Breakout', 'Pullback'], addSetupType: list.add, removeSetupType: () => {} }),
}));

import MarketContextFields from './MarketContextFields';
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

let form;
const keepForm = (value) => { form = value; };
function Form({ initial, onValue }) {
  const [value, setValue] = useState(initial);
  useEffect(() => { onValue(value); }, [onValue, value]);
  return <MarketContextFields value={value} onChange={(field, answer) => setValue((f) => ({ ...f, [field]: answer }))} />;
}
const fields = (initial = {}) => show(<Form initial={{ ...EMPTY_CONTEXT, ...initial }} onValue={keepForm} />);
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const press = (text) => act(() => { button(text).click(); });

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { list.add = vi.fn(); });
afterEach(() => { view?.unmount(); view = null; });

describe('MarketContextFields', () => {
  it('opens with nothing chosen and says it is not required', () => {
    const el = fields();
    expect(el.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(el.textContent).toContain('לא חובה');
    for (const text of ['Market Regime', 'Setup Type', 'Direction Bias', 'Trending', 'Range', 'High Volatility', 'Low Volatility']) expect(el.textContent).toContain(text);
    expect(el.querySelectorAll('[required], [aria-required="true"]')).toHaveLength(0);
  });

  it('chooses one answer, replaces it, and clears it with a second press', () => {
    fields();
    press('Trending');
    expect(form.marketRegime).toBe('Trending');
    press('Range');
    expect(form.marketRegime).toBe('Range');
    expect(button('Range').getAttribute('aria-pressed')).toBe('true');
    expect(button('Trending').getAttribute('aria-pressed')).toBe('false');
    press('Bearish');
    press('Range');
    expect(form).toEqual({ marketRegime: '', setupType: '', directionBias: 'Bearish' });
  });

  it('chooses a setup type from the list and clears it', () => {
    const el = fields();
    expect(button('נקה')).toBeUndefined();
    press('בחר...');
    press('Pullback');
    expect(form.setupType).toBe('Pullback');
    press('נקה');
    expect(form.setupType).toBe('');
    expect(el.textContent).not.toContain('נקה');
  });

  it('keeps a saved answer that is not one of the choices', () => {
    fields({ marketRegime: 'Choppy', setupType: 'פריצה עם נפח' });
    expect(button('Choppy').getAttribute('aria-pressed')).toBe('true');
    expect(button('פריצה עם נפח')).toBeTruthy();
    press('Choppy');
    expect(form.marketRegime).toBe('');
  });

  it('shows Bullish in green, Bearish in red and Neutral in yellow, chosen or not', () => {
    fields();
    const tones = { Bullish: 'text-long', Bearish: 'text-short', Neutral: 'text-flat' };
    for (const [name, tone] of Object.entries(tones)) {
      const classes = () => button(name).className.split(' ');
      expect(classes(), name).toContain(tone);
      expect(classes(), name).toContain('bg-bg-tertiary');
      press(name);
      expect(classes(), name).toContain(tone);
      expect(classes(), name).not.toContain('bg-bg-tertiary');
      expect(classes().join(' '), name).not.toContain('accent-primary');
    }
    // The other questions keep the color of the site.
    press('Trending');
    expect(button('Trending').className).toContain('text-accent-primary');
  });

  it('has a yellow for the day and one for the night', () => {
    const css = readFileSync(resolve(cwd(), 'src/styles/tokens.css'), 'utf8');
    const [night, day, ...more] = [...css.matchAll(/--status-flat: (#[0-9a-f]{6});/g)].map(([, color]) => color);
    expect(more).toEqual([]);
    expect(night).not.toBe(day);
    expect(readFileSync(resolve(cwd(), 'src/index.css'), 'utf8')).toContain('--color-flat: var(--status-flat);');
  });

  it('never submits the form it sits in', () => {
    const el = fields({ setupType: 'Pullback' });
    expect([...el.querySelectorAll('button')].filter((b) => b.type !== 'button')).toEqual([]);
  });
});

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

  it('draws nothing for an old trade', () => {
    expect(show(<MarketContextLine trade={{ pair: 'EURUSD', session: 'London' }} />).innerHTML).toBe('');
  });
});
