// @vitest-environment happy-dom
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const quotes = { prices: {}, loading: false, failed: false, retry: () => {} };
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ profile: { settings: { assetClasses: ['futures_cme'] } } }) }));
vi.mock('../../hooks/useWorkerQuotes', () => ({ useWorkerQuotes: (path) => (path === '/fut/quotes' ? quotes : { ...quotes, prices: {} }) }));
vi.mock('../../services/coingeckoApi', () => ({ fetchPrices: vi.fn(async () => ({})) }));

const { default: PriceTicker } = await import('./PriceTicker');
const { useTicker } = await import('../../hooks/useTicker');
const Strip = () => <PriceTicker ticker={useTicker()} />;

let root;
let el;
const show = async (symbols) => {
  quotes.prices = Object.fromEntries(symbols.map((symbol, i) => [symbol, { price: 100 + i, change24h: 1 }]));
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<Strip />); });
};

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

// The whole strip is thousands of pixels wide. Safari on a phone draws a surface of that size
// in tiles, and they went blank while the page scrolled.
describe('the moving strip', () => {
  it('is made of small parts, and only moves them', async () => {
    await show(['ES', 'NQ', 'YM', 'RTY', 'CL', 'GC', 'SI', 'NG']);
    const strip = el.querySelector('.ticker-scroll');
    const parts = [...strip.children];
    expect(parts.every((part) => part.className === 'ticker-part')).toBe(true);
    expect(Math.max(...parts.map((part) => part.children.length))).toBeLessThanOrEqual(4);
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.ticker-part \{[^}]*will-change: transform/);
  });

  it('is the same list twice, so that the loop has no seam', async () => {
    await show(['ES', 'NQ', 'YM', 'RTY', 'CL', 'GC']);
    const texts = [...el.querySelectorAll('.ticker-part')].map((part) => part.textContent);
    expect(texts).toHaveLength(4);
    expect(texts.slice(0, 2)).toEqual(texts.slice(2));
    for (const symbol of ['ES', 'NQ', 'YM', 'RTY', 'CL', 'GC']) expect(texts.slice(0, 2).join('')).toContain(symbol);
  });

  it('does not move with too few quotes', async () => {
    await show(['ES', 'NQ']);
    expect(el.querySelector('.ticker-scroll')).toBeNull();
    expect(el.textContent).toContain('ES');
  });
});
