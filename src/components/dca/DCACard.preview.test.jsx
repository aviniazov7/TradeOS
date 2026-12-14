// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import DCACard from './DCACard';

// The new-average preview is memoized on the amount, the entries and the coin
// count (which already reflects the price). Typing a new price must still
// update it, and a plan with no entries list must still work.

function setInput(input, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(el) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function previewValue(label) {
  const span = [...document.querySelectorAll('span')].find((s) => s.textContent === label);
  return span ? span.nextElementSibling.textContent : null;
}

describe('DCACard entry preview', () => {
  let view;

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => {
    if (!view) return;
    act(() => { view.unmount(); });
    view = null;
  });

  function render(plan) {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(<DCACard plan={plan} onAddEntry={() => {}} onEdit={() => {}} onDelete={() => {}} currentPrice={50000} />);
    });
    view = { unmount() { root.unmount(); el.remove(); } };
    const open = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('הוסף רכישה'));
    click(open);
    const [amount, price] = document.querySelectorAll('input[type="number"]');
    return { amount, price };
  }

  it('updates the new average when only the price changes', () => {
    const { amount, price } = render({
      id: 'p1', coin: 'BTC', status: 'active', amountPerEntry: 100,
      entries: [{ amount: 100, coins: 0.002, price: 50000 }],
    });
    setInput(amount, '100');
    setInput(price, '25000');
    expect(previewValue('כמות שתיקנה:')).toBe('0.004 BTC');
    expect(previewValue('מחיר ממוצע חדש:')).toBe('$33,333.33');

    setInput(price, '50000');
    expect(previewValue('כמות שתיקנה:')).toBe('0.002 BTC');
    expect(previewValue('מחיר ממוצע חדש:')).toBe('$50,000.00');
  });

  it('works for a plan without an entries list', () => {
    const { amount, price } = render({ id: 'p2', coin: 'ETH', status: 'active', amountPerEntry: 100 });
    setInput(amount, '100');
    setInput(price, '2000');
    expect(previewValue('מחיר ממוצע חדש:')).toBe('$2,000.00');
  });
});
