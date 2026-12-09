// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeFilters from './TradeFilters';

vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: ['Wyckoff'] }),
}));

const EMPTY = {
  search: '', direction: '', result: '', status: '', strategy: '', setup: '', tag: '', mistake: '',
  timeframe: '', month: '', from: '', to: '', customField: '', customValue: '', customLabel: '',
};

const TRADES = [
  { id: 't1', pair: 'BTCUSDT', entryDate: new Date(2026, 10, 3), tags: ['fomo'], trigger: 'LPS' },
];

let view;

function render(filters, onChange = vi.fn()) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const draw = (f) => act(() => { root.render(<TradeFilters filters={f} onChange={onChange} trades={TRADES} />); });
  draw(filters);
  view = {
    el,
    onChange,
    rerender: draw,
    desktop: () => el.querySelector('[data-testid="desktop-filters"]'),
    row: () => el.querySelector('#trade-filters-row'),
    toggle: () => [...el.querySelector('[data-testid="desktop-filters"]').querySelectorAll('button')]
      .find((b) => b.textContent.includes('מסנן')),
    async unmount() {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
  return view;
}

function click(node) {
  act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
}

describe('desktop trade filters', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(async () => {
    await view?.unmount();
    view = null;
    document.querySelectorAll('[data-popover]').forEach((n) => n.remove());
  });

  it('shows only a compact "מסנן" button until it is opened', () => {
    render(EMPTY);
    const desktop = view.desktop();
    expect(view.toggle()).toBeTruthy();
    expect(view.toggle().getAttribute('aria-expanded')).toBe('false');
    expect(desktop.querySelector('input')).toBeNull();
    expect(desktop.textContent).not.toContain('Long');
    expect(view.row()).toBeNull();
  });

  it('opens the filters as a row beside the button, in the page flow, not floating over the table', () => {
    render(EMPTY);
    click(view.toggle());
    expect(view.toggle().getAttribute('aria-expanded')).toBe('true');
    const row = view.row();
    expect(row).toBeTruthy();
    expect(row.getAttribute('role')).toBe('group');
    // Same line as the toggle: inside the flex row, no overlay positioning.
    expect(row.parentElement).toBe(view.desktop());
    expect(view.desktop().className).toContain('md:flex');
    for (const node of [row, ...row.querySelectorAll('*')]) {
      const cls = String(node.className || '');
      expect(cls).not.toMatch(/\babsolute\b/);
      expect(cls).not.toMatch(/\bz-50\b/);
    }
    expect(row.querySelector('input[aria-label="חיפוש עסקאות"]')).toBeTruthy();
    expect([...row.querySelectorAll('[role="group"]')].map((g) => g.getAttribute('aria-label')))
      .toEqual(['כיוון', 'תוצאה', 'סטטוס']);
    for (const label of ['Long', 'Short', 'רווח', 'הפסד', 'פתוחות', 'סגורות']) {
      expect(row.textContent).toContain(label);
    }
  });

  it('filters from the row and toggles a segment off on a second click', () => {
    render(EMPTY);
    click(view.toggle());
    const long = [...view.row().querySelectorAll('button')].find((b) => b.textContent === 'Long');
    click(long);
    expect(view.onChange).toHaveBeenLastCalledWith({ ...EMPTY, direction: 'long' });
    view.rerender({ ...EMPTY, direction: 'long' });
    const pressed = [...view.row().querySelectorAll('button')].find((b) => b.textContent === 'Long');
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    click(pressed);
    expect(view.onChange).toHaveBeenLastCalledWith(EMPTY);
  });

  it('stays open while the user works in it and closes from the button', () => {
    render(EMPTY);
    click(view.toggle());
    act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(view.row()).toBeTruthy();
    click(view.toggle());
    expect(view.row()).toBeNull();
  });

  it('counts active filters, search included, and clears them all', () => {
    render({ ...EMPTY, search: 'btc', direction: 'short', from: '2026-11-01', to: '2026-11-30' });
    const toggle = view.toggle();
    expect(toggle.textContent).toContain('3');
    const clear = view.desktop().querySelector('button[aria-label="נקה סינון"]');
    expect(clear).toBeTruthy();
    click(clear);
    expect(view.onChange).toHaveBeenCalledWith(EMPTY);
  });

  it('shows the timeframe, mistake and custom chips in the row', () => {
    const filters = { ...EMPTY, timeframe: '4H', mistake: 'fomo', customField: 'f1', customValue: 'A', customLabel: 'Grade A' };
    render(filters);
    click(view.toggle());
    const pop = view.row();
    expect(pop.textContent).toContain('4H');
    expect(pop.textContent).toContain('Grade A');
    const chip = [...pop.querySelectorAll('button')].find((b) => b.textContent.includes('4H'));
    click(chip);
    expect(view.onChange).toHaveBeenCalledWith({ ...filters, timeframe: '' });
  });
});

describe('mobile trade filters', () => {
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('keeps the collapsible "סינון" panel with the same fields', () => {
    render(EMPTY);
    const mobileToggle = [...view.el.querySelectorAll('button')].find((b) => b.textContent.includes('סינון'));
    expect(mobileToggle).toBeTruthy();
    click(mobileToggle);
    expect(mobileToggle.getAttribute('aria-expanded')).toBe('true');
    expect(view.el.querySelectorAll('input[aria-label="חיפוש עסקאות"]').length).toBe(1);
  });
});
