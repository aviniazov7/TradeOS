// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TimeSelect from './TimeSelect';

let root;
let el;
function render(ui) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => { root.render(ui); });
}

describe('TimeSelect', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => { root.unmount(); }); el.remove(); });

  it('offers the whole day in half hours, on a 24-hour clock', () => {
    const onChange = vi.fn();
    render(<TimeSelect value="09:00" onChange={onChange} ariaLabel="מהשעה" />);
    act(() => { document.querySelector('button[aria-label="מהשעה"]').click(); });
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options).toHaveLength(48);
    expect(options[0].textContent).toBe('00:00');
    expect(options[47].textContent).toBe('23:30');
    act(() => { options[37].click(); });
    expect(onChange).toHaveBeenCalledWith('18:30');
  });

  it('keeps a saved time that is between the steps', () => {
    render(<TimeSelect value="00:21" onChange={() => {}} ariaLabel="שעה" />);
    expect(document.querySelector('button[aria-label="שעה"]').textContent).toBe('00:21');
    act(() => { document.querySelector('button[aria-label="שעה"]').click(); });
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(49);
  });
});
