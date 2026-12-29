// @vitest-environment happy-dom
import { act } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import SelectDropdown from './SelectDropdown';

function render(ui) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(ui); });
  return {
    unmount() {
      act(() => { root.unmount(); });
      el.remove();
    },
  };
}

const options = [
  { value: 'a', label: 'אחת' },
  { value: 'b', label: 'שתיים' },
];

function key(target, keyName) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }));
  });
}

describe('SelectDropdown', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('opens from the keyboard and chooses the next row with Enter', () => {
    const onChange = vi.fn();
    const view = render(
      <SelectDropdown id="pick" ariaLabel="בחירה" value="a" onChange={onChange} options={options} />,
    );
    const btn = document.getElementById('pick');
    key(btn, 'ArrowDown');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[role="listbox"]')).toBeTruthy();
    key(document, 'ArrowDown');
    key(document, 'Enter');
    expect(onChange).toHaveBeenCalledWith('b');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.querySelector('select')).toBeNull();
    view.unmount();
  });

  it('closes on Escape without the key reaching a parent dialog', () => {
    const onChange = vi.fn();
    let escaped = 0;
    const onDoc = (e) => { if (e.key === 'Escape') escaped += 1; };
    document.addEventListener('keydown', onDoc);
    const view = render(
      <SelectDropdown id="pick" ariaLabel="בחירה" value="a" onChange={onChange} options={options} />,
    );
    act(() => { document.getElementById('pick').click(); });
    key(document, 'Escape');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(escaped).toBe(0);
    document.removeEventListener('keydown', onDoc);
    view.unmount();
  });

  it('opens a menu that is wider than a narrow trigger, from its right side and inside the screen', () => {
    const menu = (trigger, menuMinWidth) => {
      const view = render(<SelectDropdown id="pick" ariaLabel="בחירה" value="a" onChange={() => {}} options={options} menuMinWidth={menuMinWidth} />);
      const btn = document.getElementById('pick');
      btn.getBoundingClientRect = () => ({ top: 10, bottom: 40, width: trigger.right - trigger.left, ...trigger });
      act(() => { btn.click(); });
      const { left, width } = document.querySelector('[data-popover] > div').style;
      view.unmount();
      return [left, width];
    };
    expect(menu({ left: 600, right: 700 }, 224)).toEqual(['476px', '224px']);
    expect(menu({ left: 20, right: 120 }, 224)).toEqual(['8px', '224px']);
    expect(menu({ left: 400, right: 700 }, 224)).toEqual(['400px', '300px']);
    expect(menu({ left: 600, right: 700 }, undefined)).toEqual(['600px', '100px']);
  });

  it('does not open while it is disabled', () => {
    const view = render(<SelectDropdown id="pick" ariaLabel="בחירה" value="a" onChange={() => {}} options={options} disabled />);
    act(() => { document.getElementById('pick').click(); });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    view.unmount();
  });

  it('darkens the page behind its menu, unless what is behind has to be seen', () => {
    const behind = (dim) => {
      const view = render(<SelectDropdown id="pick" ariaLabel="בחירה" value="a" onChange={() => {}} options={options} dim={dim} />);
      act(() => { document.getElementById('pick').click(); });
      const { className } = document.querySelector('[data-popover]');
      view.unmount();
      return className;
    };
    expect(behind(undefined)).toContain('bg-black/40');
    expect(behind(false)).not.toContain('bg-');
    expect(behind(false)).toContain('fixed inset-0'); // a press next to it still closes it
  });

  it('skips section headers when moving with the arrow keys', () => {
    const onChange = vi.fn();
    const grouped = [
      { header: 'חוזים עתידיים' },
      { value: 'ES', label: 'ES' },
      { header: 'CFD / פורקס' },
      { value: 'XAUUSD', label: 'XAUUSD' },
    ];
    const view = render(
      <SelectDropdown id="pick" ariaLabel="מכשיר" value="ES" onChange={onChange} options={grouped} />,
    );
    act(() => { document.getElementById('pick').click(); });
    expect(document.querySelector('[role="listbox"]').textContent).toContain('CFD / פורקס');
    key(document, 'ArrowDown');
    key(document, 'Enter');
    expect(onChange).toHaveBeenCalledWith('XAUUSD');
    view.unmount();
  });
});
