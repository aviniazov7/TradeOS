// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const CDN = 'https://coin-images.coingecko.com/coins/images/';

async function render(pair) {
  vi.resetModules();
  const { default: CoinIcon } = await import('./CoinIcon');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<CoinIcon pair={pair} />); });
  return {
    el,
    img: () => el.querySelector('img'),
    async unmount() {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('CoinIcon logos', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws the real logo for coins that used to get a letter badge', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    for (const [pair, id] of [['HBARUSDT', '3688'], ['LDOUSDT', '13573'], ['FARTCOINUSDT', '50891'], ['LUNA2USDT', '25767']]) {
      const view = await render(pair);
      await vi.waitFor(() => expect(view.img()?.getAttribute('src')).toContain(`${CDN}${id}/small/`));
      expect(view.el.textContent).toBe('');
      await view.unmount();
    }
  });

  it('shows the logo a search finds for a coin outside the bundled map', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ coins: [{ id: 'biconomy', symbol: 'BICO', market_cap_rank: 1100, large: `${CDN}21061/large/biconomy.png` }] }),
    })));
    const view = await render('BICOUSDT');
    await vi.waitFor(() => expect(view.img()?.getAttribute('src')).toBe(`${CDN}21061/small/biconomy.png`));
    await view.unmount();
  });

  it('falls back to the letter badge when the only logo fails to load', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    const view = await render('LDOUSDT');
    await vi.waitFor(() => expect(view.img()).not.toBeNull());
    await act(async () => { view.img().dispatchEvent(new Event('error')); });
    await vi.waitFor(() => expect(view.img()).toBeNull());
    expect(view.el.textContent).toBe('LD');
    await view.unmount();
  });
});
