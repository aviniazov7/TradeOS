// @vitest-environment happy-dom
import { act } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import ExchangeSearch from './ExchangeSearch';

describe('ExchangeSearch Vantage', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  async function render(props = {}) {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const onChange = props.onChange || (() => {});
    await act(async () => { root.render(<ExchangeSearch value="" onChange={onChange} {...props} />); });
    return {
      el,
      async unmount() {
        await act(async () => { root.unmount(); });
        el.remove();
      },
    };
  }

  async function type(input, value) {
    await act(async () => {
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it('finds Vantage from the shared broker list and uses the local mark', async () => {
    document.documentElement.classList.remove('light');
    const view = await render();
    const input = view.el.querySelector('input');
    await type(input, 'vantage');
    expect(view.el.textContent).toContain('Vantage');
    expect(view.el.textContent).toContain('ברוקרים');
    const img = view.el.querySelector('img');
    expect(img.getAttribute('src')).toBe('/logos/exchanges/vantage.svg');
    expect(img.closest('span').className).not.toContain('bg-white/10');
    const option = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('Vantage'));
    expect(option).toBeTruthy();
    await view.unmount();
  });

  it.each([
    ['קולמקס', 'Colmex Pro', 'colmexpro'],
    ['מיטב', 'מיטב טרייד', 'meitav'],
    ['Meitav', 'מיטב טרייד', 'meitav'],
    ['IBI', 'IBI טרייד', 'ibi'],
    ['פסגות', 'פסגות טרייד', 'psagot'],
    ['אקסלנס', 'אקסלנס טרייד', 'excellence'],
    ['Interactive Israel', 'אינטראקטיב ישראל', 'interisrael'],
  ])('finds the Israeli broker for "%s" under ברוקרים', async (query, label, value) => {
    const picked = [];
    const view = await render({ onChange: (v) => picked.push(v) });
    await type(view.el.querySelector('input'), query);
    expect(view.el.textContent).toContain('ברוקרים');
    const option = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes(label));
    expect(option).toBeTruthy();
    // Bundled icon where we have one; Interactive Israel still uses its favicon.
    const src = option.querySelector('img').getAttribute('src');
    expect(src).toEqual(value === 'interisrael' ? expect.stringContaining('favicons?domain=') : `/logos/exchanges/${value}.png`);
    await act(async () => { option.click(); });
    expect(picked.at(-1)).toBe(value);
    await view.unmount();
  });
});
