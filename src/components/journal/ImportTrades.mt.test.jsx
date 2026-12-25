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

// A synthetic MT4 detailed statement: two closed trades, one unsupported symbol.
const MT4 = `<html><body><table>
<tr><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td>Close Time</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr><td>1</td><td>2026.12.01 09:30:00</td><td>buy</td><td>0.10</td><td>eurusd</td><td>1.09500</td><td>1.09000</td><td>0.00000</td><td>2026.12.01 14:00:00</td><td>1.10000</td><td>-0.70</td><td>0.00</td><td>-0.30</td><td>50.00</td></tr>
<tr><td>2</td><td>2026.12.02 10:00:00</td><td>sell</td><td>0.50</td><td>GOLD</td><td>2050.10</td><td>0.00</td><td>0.00</td><td>2026.12.02 11:15:00</td><td>2045.10</td><td>-3.50</td><td>0.00</td><td>0.00</td><td>250.00</td></tr>
<tr><td>3</td><td>2026.12.03 12:00:00</td><td>buy</td><td>0.20</td><td>OILCASH</td><td>70.10</td><td>0.00</td><td>0.00</td><td>2026.12.03 13:00:00</td><td>70.50</td><td>0.00</td><td>0.00</td><td>0.00</td><td>80.00</td></tr>
</table></body></html>`;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.clearAllMocks();
});

function render(props) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<ImportTrades isOpen onClose={() => {}} {...props} />));
}

async function pickFile(name, text) {
  const input = host.querySelector('input[type="file"]');
  const file = new File([text], name, { type: 'text/html' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await vi.waitFor(() => {
    if (!host.textContent.includes('תקינות') && !toast.error.mock.calls.length) throw new Error('not read yet');
  });
}

describe('ImportTrades with a MetaTrader report', () => {
  it('accepts HTML reports next to CSV', () => {
    render({ onImportBulk: vi.fn() });
    expect(host.querySelector('input[type="file"]').getAttribute('accept')).toContain('.htm');
    expect(host.textContent).toContain('MT4 / MT5');
  });

  it('tells where MetaTrader 5 connects without files, by the name of the tab in this journal', () => {
    const shown = (assetClass) => {
      render({ onImportBulk: vi.fn(), assetClass });
      const text = host.textContent;
      act(() => root.unmount());
      host.remove();
      root = null;
      return text;
    };
    expect(shown('futures_cme')).toContain('בטאב ברוקר ביומן מחברים את MetaTrader 5');
    expect(shown('crypto')).toContain('בטאב בורסה ביומן מחברים את MetaTrader 5');
    // A stock journal has no such tab, and must not be sent to one.
    expect(shown('stocks')).not.toContain('מחברים את MetaTrader 5');
  });

  it('previews the closed trades without column mapping and imports them as CFDs', async () => {
    const onImportBulk = vi.fn(async (trades) => trades.length);
    render({ onImportBulk, assetClass: 'crypto' });
    await pickFile('Statement.htm', MT4);

    expect(host.textContent).toContain('MetaTrader 4');
    expect(host.textContent).toContain('2 תקינות');
    expect(host.textContent).toContain('OILCASH');
    expect(host.textContent).not.toContain('מיפוי עמודות');

    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'ייבא 2 עסקאות');
    await act(async () => { button.click(); });

    expect(onImportBulk).toHaveBeenCalledTimes(1);
    const [trades] = onImportBulk.mock.calls[0];
    expect(trades.map((t) => [t.pair, t.assetClass, t.source])).toEqual([
      ['EURUSD', 'futures_cme', 'mt_import'],
      ['XAUUSD', 'futures_cme', 'mt_import'],
    ]);
    expect(toast.success).toHaveBeenCalledWith('2 עסקאות יובאו · דולגו: 1 סימבול שלא נתמך', expect.anything());
  });

  it('says so when the HTML file has no closed trades', async () => {
    render({ onImportBulk: vi.fn() });
    await pickFile('empty.html', '<html><body><table><tr><td>nothing</td></tr></table></body></html>');
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(String(toast.error.mock.calls[0][0])).toContain('לא נמצאו עסקאות סגורות');
    expect(host.textContent).not.toContain('MetaTrader 4');
  });
});
