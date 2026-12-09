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
    popover: () => el.querySelector('#trade-filters-popover'),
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

function mouseDown(node) {
  act(() => { node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
}

function escape() {
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
}

describe('desktop trade filters', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(async () => {
    await view?.unmount();
    view = null;
    document.querySelectorAll('[data-popover]').forEach((n) => n.remove());
  });

  it('shows only a compact "מסנן" button, no always-visible bar', () => {
    render(EMPTY);
    const desktop = view.desktop();
    expect(view.toggle()).toBeTruthy();
    expect(view.toggle().getAttribute('aria-expanded')).toBe('false');
    expect(desktop.querySelector('input')).toBeNull();
    expect(desktop.textContent).not.toContain('Long');
    expect(view.popover()).toBeNull();
  });

  it('opens the popover with search and the filters, and filters from it', () => {
    render(EMPTY);
    click(view.toggle());
    expect(view.toggle().getAttribute('aria-expanded')).toBe('true');
    const pop = view.popover();
    expect(pop).toBeTruthy();
    expect(pop.getAttribute('role')).toBe('dialog');
    expect(pop.querySelector('input[aria-label="חיפוש עסקאות"]')).toBeTruthy();
    for (const label of ['Long', 'Short', 'רווח', 'הפסד', 'פתוחות', 'סגורות']) {
      expect(pop.textContent).toContain(label);
    }
    const long = [...pop.querySelectorAll('button')].find((b) => b.textContent === 'Long');
    click(long);
    expect(view.onChange).toHaveBeenCalledWith({ ...EMPTY, direction: 'long' });
  });

  it('floats on the opaque overlay surface above the table, not the see-through card surface', () => {
    render(EMPTY);
    click(view.toggle());
    const cls = view.popover().className.split(/\s+/);
    expect(cls).toContain('bg-bg-overlay');
    expect(cls).not.toContain('bg-bg-secondary');
    expect(cls).toContain('z-50');
    expect(cls).toContain('absolute');
  });

  it('closes on a click outside and on Escape, and stays open on a click inside', () => {
    render(EMPTY);
    click(view.toggle());
    mouseDown(view.popover());
    expect(view.popover()).toBeTruthy();
    mouseDown(document.body);
    expect(view.popover()).toBeNull();

    click(view.toggle());
    expect(view.popover()).toBeTruthy();
    escape();
    expect(view.popover()).toBeNull();
  });

  it('stays open while a dropdown opened from it is still open', () => {
    render(EMPTY);
    click(view.toggle());
    const menu = document.createElement('div');
    menu.setAttribute('data-popover', '');
    document.body.appendChild(menu);
    mouseDown(menu);
    escape();
    expect(view.popover()).toBeTruthy();
    menu.remove();
    escape();
    expect(view.popover()).toBeNull();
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

  it('shows the timeframe, mistake and custom chips inside the popover', () => {
    const filters = { ...EMPTY, timeframe: '4H', mistake: 'fomo', customField: 'f1', customValue: 'A', customLabel: 'Grade A' };
    render(filters);
    click(view.toggle());
    const pop = view.popover();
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
