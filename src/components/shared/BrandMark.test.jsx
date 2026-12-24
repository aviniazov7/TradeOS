// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import BrandMark, { HeaderMark } from './BrandMark';

let root;
let el;
const show = async (node) => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(node); });
};

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { sessionStorage.clear(); });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

describe('the mark of the phone header', () => {
  it('is the line of the chart alone, with nothing behind it', async () => {
    await show(<HeaderMark />);
    expect(el.textContent).toBe('TradeOS');
    const svg = el.querySelector('svg');
    expect(svg.querySelectorAll('rect, circle')).toHaveLength(0);
    expect(svg.style.boxShadow).toBe('');
    // The second one is the faint way ahead, which is seen only during a pull.
    const [track, line] = svg.querySelectorAll('path');
    expect(track.getAttribute('class')).toBe('brand-line-track');
    expect(line.getAttribute('d')).toBe(track.getAttribute('d'));
    expect(line.getAttribute('stroke')).toBe(`url(#${svg.querySelector('linearGradient').id})`);
  });

  it('climbs once on the page that a pull has loaded, and only there', async () => {
    const climbs = () => el.querySelector('[data-testid="brand-line"]').classList.contains('brand-line-once');
    sessionStorage.setItem('tradeos_climb', '1');
    await show(<HeaderMark />);
    expect(climbs()).toBe(true);
    await act(async () => { root.unmount(); });
    el.remove();
    await show(<HeaderMark />);
    expect(climbs()).toBe(false);
  });
});

it('keeps its tile on the login and landing pages', async () => {
  await show(<BrandMark size="lg" />);
  expect(el.querySelectorAll('rect')).toHaveLength(1);
  expect(el.textContent).toContain('יומן מסחר');
});
