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

// A synthetic Flex report: a stock round trip, a futures round trip, an
// option (unsupported) and a position still open.
const t = (a) => `<Trade accountId="U0000001" currency="USD" levelOfDetail="EXECUTION" ${a} />`;
const FLEX = `<?xml version="1.0" encoding="UTF-8"?>
<FlexQueryResponse queryName="TradeOS" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000001"><Trades>
${t('assetCategory="STK" symbol="AAPL" conid="1" multiplier="1" tradeID="1" dateTime="20261201;100000" quantity="10" tradePrice="200" ibCommission="-1" openCloseIndicator="O"')}
${t('assetCategory="STK" symbol="AAPL" conid="1" multiplier="1" tradeID="2" dateTime="20261202;100000" quantity="-10" tradePrice="210" ibCommission="-1" openCloseIndicator="C"')}
${t('assetCategory="FUT" symbol="MESH7" underlyingSymbol="MES" conid="2" multiplier="5" tradeID="3" dateTime="20261203;093000" quantity="1" tradePrice="6000" ibCommission="-0.6" openCloseIndicator="O"')}
${t('assetCategory="FUT" symbol="MESH7" underlyingSymbol="MES" conid="2" multiplier="5" tradeID="4" dateTime="20261203;100000" quantity="-1" tradePrice="6004" ibCommission="-0.6" openCloseIndicator="C"')}
${t('assetCategory="OPT" symbol="SPY 261218C00600000" conid="3" multiplier="100" tradeID="5" dateTime="20261204;100000" quantity="1" tradePrice="3" ibCommission="-0.7" openCloseIndicator="O"')}
${t('assetCategory="STK" symbol="MSFT" conid="4" multiplier="1" tradeID="6" dateTime="20261204;100000" quantity="5" tradePrice="400" ibCommission="-1" openCloseIndicator="O"')}
</Trades></FlexStatement></FlexStatements></FlexQueryResponse>`;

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
  const file = new File([text], name, { type: 'text/xml' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await vi.waitFor(() => {
    if (!host.textContent.includes('Interactive Brokers ·') && !toast.error.mock.calls.length) throw new Error('not read yet');
  });
}

describe('ImportTrades with an Interactive Brokers Flex report', () => {
  it('accepts XML files and explains how to export from IBKR', () => {
    render({ onImportBulk: vi.fn() });
    expect(host.querySelector('input[type="file"]').getAttribute('accept')).toContain('.xml');
    expect(host.querySelector('[data-testid="ibkr-help"]').textContent).toContain('Flex Queries');
  });

  it('previews round trips without column mapping and imports stocks and futures', async () => {
    const onImportBulk = vi.fn(async (trades) => trades.length);
    render({ onImportBulk, assetClass: 'stocks' });
    await pickFile('TradeOS.xml', FLEX);

    expect(host.textContent).toContain('Interactive Brokers · 6 ביצועים נמצאו');
    expect(host.textContent).toContain('2 תקינות');
    expect(host.textContent).toContain('אחת תדולג (אופציות או סוג נכס שלא נתמך)');
    expect(host.textContent).toContain('אחת תדולג (עסקה שעדיין פתוחה)');
    expect(host.querySelector('[data-testid="ibkr-note"]')).toBeTruthy();
    expect(host.textContent).not.toContain('מיפוי עמודות');

    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'ייבא 2 עסקאות');
    await act(async () => { button.click(); });

    const [trades] = onImportBulk.mock.calls[0];
    expect(trades.map((x) => [x.pair, x.assetClass, x.pnlFromExchange, x.source])).toEqual([
      ['AAPL', 'stocks', 100, 'ibkr_import'],
      ['MES', 'futures_cme', 20, 'ibkr_import'],
    ]);
    expect(toast.success).toHaveBeenCalledWith(
      '2 עסקאות יובאו · דולגו: אופציות או סוג נכס שלא נתמך (1) · עסקה שעדיין פתוחה (1)',
      expect.anything(),
    );
  });

  it('says what to fix when the report has no executions', async () => {
    render({ onImportBulk: vi.fn() });
    await pickFile('empty.xml', '<?xml version="1.0"?><FlexQueryResponse><FlexStatements count="0"></FlexStatements></FlexQueryResponse>');
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Execution'), expect.anything());
  });
});
