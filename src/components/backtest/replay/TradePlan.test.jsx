// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradePlan from './TradePlan';

let root;
const field = (label) => document.querySelector(`input[aria-label="${label}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === text);
function type(label, value) {
  const input = field(label);
  act(() => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
}
function render(props) {
  const on = { onEntry: vi.fn(), onStop: vi.fn(), onRows: vi.fn(), onToEntry: vi.fn() };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<TradePlan trade={{ entry: 100, stop: 95 }} risk={5} decimals={1} rows={[{ price: 110, r: 2, percent: 50 }, { price: 120, r: 4, percent: 50 }]} toEntry {...on} {...props} />));
  return on;
}

describe('entry, stop and exits', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  it('uses the words of the journal form and shows the plan in R', () => {
    render();
    const text = document.body.textContent;
    for (const word of ['מחיר כניסה', 'סטופ לוס', 'מרחק לסטופ', 'רווח מתוכנן', 'יציאות', 'הוסף יעד (TP)']) expect(text).toContain(word);
    expect(text).toContain('5.00%');
    expect(text).toContain('+3R'); // half at 2R, half at 4R
  });

  it('sends only the number that was typed, so the other one is worked out again', () => {
    const on = render();
    type('R ביעד 1', '3');
    expect(on.onRows).toHaveBeenLastCalledWith([{ price: undefined, r: 3, percent: 50 }, { price: 120, r: 4, percent: 50 }]);
    type('מחיר יעד 2', '130');
    expect(on.onRows).toHaveBeenLastCalledWith([{ price: 110, r: 2, percent: 50 }, { price: 130, r: undefined, percent: 50 }]);
    type('אחוז ביעד 1', '30');
    expect(on.onRows).toHaveBeenLastCalledWith([{ price: 110, r: 2, percent: 30 }, { price: 120, r: 4, percent: 50 }]);
    type('סטופ לוס', '96');
    expect(on.onStop).toHaveBeenCalledWith(96);
  });

  it('ignores text that is not a number', () => {
    const on = render();
    type('סטופ לוס', 'abc');
    type('מחיר כניסה', '');
    expect(on.onStop).not.toHaveBeenCalled();
    expect(on.onEntry).not.toHaveBeenCalled();
    expect(field('סטופ לוס').value).toBe('95');
  });

  it('adds and removes a target', () => {
    const on = render({ rows: [{ price: 110, r: 2, percent: 50 }] });
    act(() => button('הסרת יעד 1').click());
    expect(on.onRows).toHaveBeenLastCalledWith([]);
    act(() => button('הוסף יעד (TP)').click());
    const [rows] = on.onRows.mock.calls.at(-1);
    expect(rows).toHaveLength(2);
    expect(rows[1].percent).toBe(50);
  });

  it('shows what was already closed and what stays without a target', () => {
    render({ onEntry: undefined, done: [{ price: 110, percent: 50, r: 2 }], left: 50, rows: [{ price: 120, r: 4, percent: 20 }] });
    expect(field('מחיר כניסה')).toBeNull(); // the entry is a fact by now
    expect(document.querySelector('[aria-label="יציאה שבוצעה"]').textContent).toContain('110.0');
    expect(document.body.textContent).toContain('50% נסגר');
    expect(document.body.textContent).toContain('היתרה (30%) נסגרת בסטופ או ידנית.');
  });
});
