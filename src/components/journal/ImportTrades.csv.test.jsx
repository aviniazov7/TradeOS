// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import toast from 'react-hot-toast';
import ImportTrades from './ImportTrades';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../shared/Modal', () => ({
  default: ({ isOpen, title, children }) => (isOpen ? <div role="dialog"><h2>{title}</h2>{children}</div> : null),
}));

const HEAD = 'Symbol,Open Time,Side,Entry Price,Qty,Exit Price';
const ROW = 'BTCUSDT,2026-05-10 14:22:11,Sell,60000,0.5,61000';
const BAD = 'BTCUSDT,2026-05-11 14:22:11,Sell,,0.5,61000';

let root;
let host;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.clearAllMocks();
});

async function open(lines, props) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<ImportTrades isOpen onClose={() => {}} {...props} />));
  const input = host.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [new File([lines.join('\n')], 'trades.csv', { type: 'text/csv' })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await vi.waitFor(() => { if (!host.textContent.includes('מיפוי עמודות')) throw new Error('not read yet'); });
}

describe('ImportTrades with a CSV file', () => {
  it('gives every field a whole row on a phone, and its list a name', async () => {
    await open([HEAD, ROW, ROW.replace('10', '11')], { onImportBulk: vi.fn() });
    const title = [...host.querySelectorAll('p')].find((p) => p.textContent === 'מיפוי עמודות');
    const grid = title.nextElementSibling;
    expect(grid.classList.contains('grid-cols-1')).toBe(true);
    expect(grid.classList.contains('sm:grid-cols-2')).toBe(true);
    expect(grid.classList.contains('grid-cols-2')).toBe(false);
    for (const field of grid.children) {
      const label = field.querySelector('label').firstChild.textContent.trim();
      expect(field.querySelector('button').getAttribute('aria-label')).toContain(label);
    }
    expect(grid.textContent).toContain('Entry Price');
  });

  it('speaks about one trade as one', async () => {
    const onImportBulk = vi.fn(async (trades) => trades.length);
    await open([HEAD, ROW, BAD], { onImportBulk });
    expect(host.textContent).toContain('אחת תקינהתיובא כקריפטו');
    expect(host.textContent).toContain('אחת תדולג');
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'ייבא עסקה אחת');
    await act(async () => { button.click(); });
    expect(onImportBulk).toHaveBeenCalledTimes(1);
    expect(toast.success.mock.calls[0][0]).toMatch(/^עסקה אחת יובאה · דולגו: /);
  });
});
