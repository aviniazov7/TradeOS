// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  buildIbkrImportTrades, describeIbkrSkipped, looksLikeIbkrFlex, parseFlexDateTime, parseIbkrFlex,
} from './ibkrFlex';

// Synthetic Flex reports. Account ids, prices and trade ids are made up.
const trade = (a) => `<Trade ${Object.entries({
  accountId: 'U0000001', currency: 'USD', assetCategory: 'STK', multiplier: '1', levelOfDetail: 'EXECUTION', ...a,
}).map(([k, v]) => `${k}="${v}"`).join(' ')} />`;

const xml = (...trades) => `<?xml version="1.0" encoding="UTF-8"?>
<FlexQueryResponse queryName="TradeOS" type="AF">
  <FlexStatements count="1">
    <FlexStatement accountId="U0000001" fromDate="20250101" toDate="20251231">
      <Trades>
        ${trades.join('\n        ')}
      </Trades>
    </FlexStatement>
  </FlexStatements>
</FlexQueryResponse>`;

const build = (text, opts) => buildIbkrImportTrades(parseIbkrFlex(text).executions, opts);

describe('parseFlexDateTime', () => {
  it('reads the Flex formats as New York time', () => {
    // Winter: New York is UTC-5.
    expect(parseFlexDateTime('20250115;093015').toISOString()).toBe('2025-01-15T14:30:15.000Z');
    expect(parseFlexDateTime('2025-01-15, 09:30:15').toISOString()).toBe('2025-01-15T14:30:15.000Z');
    expect(parseFlexDateTime('01/15/2025;09:30:15').toISOString()).toBe('2025-01-15T14:30:15.000Z');
    // Summer: UTC-4.
    expect(parseFlexDateTime('2025-07-15 09:30:15').toISOString()).toBe('2025-07-15T13:30:15.000Z');
    // The day after the March change.
    expect(parseFlexDateTime('20250310;093000').toISOString()).toBe('2025-03-10T13:30:00.000Z');
    expect(parseFlexDateTime('', '20250115', '160000').toISOString()).toBe('2025-01-15T21:00:00.000Z');
    expect(parseFlexDateTime('20250115').toISOString()).toBe('2025-01-15T05:00:00.000Z');
  });

  it('rejects what it cannot read', () => {
    expect(parseFlexDateTime('')).toBeNull();
    expect(parseFlexDateTime('15 Jan 2025')).toBeNull();
    expect(parseFlexDateTime('20251315;093000')).toBeNull();
  });
});

describe('looksLikeIbkrFlex', () => {
  it('recognises XML and CSV Flex reports only', () => {
    expect(looksLikeIbkrFlex(xml(trade({})))).toBe(true);
    expect(looksLikeIbkrFlex('"ClientAccountID","AssetClass","Symbol","DateTime","Quantity","TradePrice","Buy/Sell"\n')).toBe(true);
    expect(looksLikeIbkrFlex('Symbol,Side,Price,Qty\nBTCUSDT,Buy,1,2\n')).toBe(false);
    expect(looksLikeIbkrFlex('<html><table><tr><td>1</td></tr></table></html>')).toBe(false);
  });
});

describe('buildIbkrImportTrades', () => {
  it('turns opening and closing fills into one trade with the gross P&L and commissions as fees', () => {
    const { trades, counts } = build(xml(
      trade({ symbol: 'AAPL', conid: '1', tradeID: '11', dateTime: '20250115;100000', quantity: '100', buySell: 'BUY', tradePrice: '150', ibCommission: '-1', openCloseIndicator: 'O' }),
      trade({ symbol: 'AAPL', conid: '1', tradeID: '12', dateTime: '20250116;110000', quantity: '-100', buySell: 'SELL', tradePrice: '155', ibCommission: '-1.2', openCloseIndicator: 'C' }),
    ));
    expect(counts).toEqual({});
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({
      pair: 'AAPL', direction: 'long', assetClass: 'stocks', marketType: 'spot',
      entryPrice: 150, exitPrice: 155, quantity: 100, positionSize: 15000, leverage: 1,
      fees: 2.2, pnlFromExchange: 500, status: 'closed', source: 'ibkr_import',
    });
    expect(trades[0].entryDate.toISOString()).toBe('2025-01-15T15:00:00.000Z');
    expect(trades[0].exitDate.toISOString()).toBe('2025-01-16T16:00:00.000Z');
    expect(trades[0].contract).toBeUndefined();
  });

  it('averages scaled entries and handles a short', () => {
    const { trades } = build(xml(
      trade({ symbol: 'MSFT', conid: '2', tradeID: '21', dateTime: '20250201;100000', quantity: '50', tradePrice: '100', ibCommission: '-0.5', openCloseIndicator: 'O' }),
      trade({ symbol: 'MSFT', conid: '2', tradeID: '22', dateTime: '20250201;100500', quantity: '50', tradePrice: '102', ibCommission: '-0.5', openCloseIndicator: 'O' }),
      trade({ symbol: 'MSFT', conid: '2', tradeID: '23', dateTime: '20250201;113000', quantity: '-100', tradePrice: '105', ibCommission: '-1', openCloseIndicator: 'C' }),
      trade({ symbol: 'TSLA', conid: '3', tradeID: '31', dateTime: '20250203;100000', quantity: '-10', tradePrice: '200', ibCommission: '-1', openCloseIndicator: 'O' }),
      trade({ symbol: 'TSLA', conid: '3', tradeID: '32', dateTime: '20250203;120000', quantity: '10', tradePrice: '190', ibCommission: '-1', openCloseIndicator: 'C' }),
    ));
    const msft = trades.find((t) => t.pair === 'MSFT');
    expect(msft).toMatchObject({ direction: 'long', entryPrice: 101, exitPrice: 105, quantity: 100, pnlFromExchange: 400, fees: 2 });
    const tsla = trades.find((t) => t.pair === 'TSLA');
    expect(tsla).toMatchObject({ direction: 'short', entryPrice: 200, exitPrice: 190, quantity: 10, pnlFromExchange: 100, fees: 2 });
  });

  it('splits a fill that flips the position into a close and a new trade', () => {
    const { trades, counts } = build(xml(
      trade({ symbol: 'NVDA', conid: '4', tradeID: '41', dateTime: '20250301;100000', quantity: '10', tradePrice: '50', ibCommission: '-1', openCloseIndicator: 'O' }),
      trade({ symbol: 'NVDA', conid: '4', tradeID: '42', dateTime: '20250301;110000', quantity: '-15', tradePrice: '55', ibCommission: '-1.5', openCloseIndicator: 'C;O' }),
      trade({ symbol: 'NVDA', conid: '4', tradeID: '43', dateTime: '20250301;120000', quantity: '5', tradePrice: '53', ibCommission: '-0.5', openCloseIndicator: 'C' }),
    ));
    expect(counts).toEqual({});
    expect(trades.map((t) => [t.direction, t.quantity, t.entryPrice, t.exitPrice, t.pnlFromExchange, t.fees])).toEqual([
      ['long', 10, 50, 55, 50, 2],
      ['short', 5, 55, 53, 10, 1],
    ]);
  });

  it('imports CME futures with a contract block and the file multiplier', () => {
    const { trades } = build(xml(
      trade({ assetCategory: 'FUT', symbol: 'ESH5', underlyingSymbol: 'ES', multiplier: '50', conid: '5', tradeID: '51', dateTime: '20250110;093100', quantity: '2', tradePrice: '5000', ibCommission: '-4.5', openCloseIndicator: 'O' }),
      trade({ assetCategory: 'FUT', symbol: 'ESH5', underlyingSymbol: 'ES', multiplier: '50', conid: '5', tradeID: '52', dateTime: '20250110;101500', quantity: '-2', tradePrice: '5010', ibCommission: '-4.5', openCloseIndicator: 'C' }),
      trade({ assetCategory: 'FUT', symbol: 'MNQM5', multiplier: '2', conid: '6', tradeID: '61', dateTime: '20250110;093100', quantity: '-3', tradePrice: '20000', ibCommission: '-1.5', openCloseIndicator: 'O' }),
      trade({ assetCategory: 'FUT', symbol: 'MNQM5', multiplier: '2', conid: '6', tradeID: '62', dateTime: '20250110;094000', quantity: '3', tradePrice: '19990', ibCommission: '-1.5', openCloseIndicator: 'C' }),
    ));
    const es = trades.find((t) => t.pair === 'ES');
    expect(es).toMatchObject({
      assetClass: 'futures_cme', marketType: 'futures', quantity: 2, pnlFromExchange: 1000, fees: 9,
      contract: { symbol: 'ES', pointValue: 50, tickSize: 0.25, contracts: 2 },
    });
    const mnq = trades.find((t) => t.pair === 'MNQ');
    expect(mnq).toMatchObject({ direction: 'short', pnlFromExchange: 60, contract: { symbol: 'MNQ', pointValue: 2, contracts: 3 } });
  });

  it('skips with a reason what it cannot import', () => {
    const { trades, counts, unknownSymbols } = build(xml(
      // Closing fills of a position opened before the report.
      trade({ symbol: 'AMD', conid: '7', tradeID: '71', dateTime: '20250105;100000', quantity: '-20', tradePrice: '120', openCloseIndicator: 'C' }),
      // Still open at the end.
      trade({ symbol: 'META', conid: '8', tradeID: '81', dateTime: '20250105;100000', quantity: '5', tradePrice: '600', openCloseIndicator: 'O' }),
      // An option, a non-USD stock, an unknown futures root.
      trade({ assetCategory: 'OPT', symbol: 'AAPL  250117C00150000', multiplier: '100', conid: '9', tradeID: '91', dateTime: '20250105;100000', quantity: '1', tradePrice: '2.5', openCloseIndicator: 'O' }),
      trade({ symbol: 'TEVA', currency: 'ILS', conid: '10', tradeID: '101', dateTime: '20250105;100000', quantity: '10', tradePrice: '60', openCloseIndicator: 'O' }),
      trade({ assetCategory: 'FUT', symbol: 'ZZH5', underlyingSymbol: 'ZZ', multiplier: '10', conid: '11', tradeID: '111', dateTime: '20250105;100000', quantity: '1', tradePrice: '10', openCloseIndicator: 'O' }),
      // Order-level rows are summaries of executions and are ignored.
      trade({ symbol: 'AMD', conid: '7', tradeID: '', levelOfDetail: 'ORDER', dateTime: '20250105;100000', quantity: '-20', tradePrice: '120', openCloseIndicator: 'C' }),
    ));
    expect(trades).toEqual([]);
    expect(counts).toEqual({ opened_before: 1, still_open: 1, unsupported_asset: 1, non_usd: 1, unknown_symbol: 1 });
    expect(unknownSymbols).toEqual(['ZZ']);
    expect(describeIbkrSkipped(counts)).toBe('אופציות או סוג נכס שלא נתמך (1) · חוזה עתידי לא מוכר (1) · מטבע שאינו דולר (1) · עסקה שנפתחה לפני תחילת הדוח (1) · עסקה שעדיין פתוחה (1)');
  });

  it('does not import the same report twice', () => {
    const report = xml(
      trade({ symbol: 'AAPL', conid: '1', tradeID: '11', dateTime: '20250115;100000', quantity: '100', tradePrice: '150', openCloseIndicator: 'O' }),
      trade({ symbol: 'AAPL', conid: '1', tradeID: '12', dateTime: '20250116;110000', quantity: '-100', tradePrice: '155', openCloseIndicator: 'C' }),
    );
    const first = build(report);
    const again = build(report, { existingTrades: first.trades });
    expect(again.trades).toEqual([]);
    expect(again.counts).toEqual({ duplicate: 1 });
  });

  it('every trade passes the Firestore trade rule shape', () => {
    const { trades } = build(xml(
      trade({ symbol: 'AAPL', conid: '1', tradeID: '11', dateTime: '20250115;100000', quantity: '100', tradePrice: '150', ibCommission: '0.3', openCloseIndicator: 'O' }),
      trade({ symbol: 'AAPL', conid: '1', tradeID: '12', dateTime: '20250116;110000', quantity: '-100', tradePrice: '149', ibCommission: '0.2', openCloseIndicator: 'C' }),
    ));
    // A commission rebate is added to the P&L, never stored as negative fees.
    expect(trades[0]).toMatchObject({ fees: 0, pnlFromExchange: -99.5 });
    for (const t of trades) {
      expect(t.entryPrice).toBeGreaterThan(0);
      expect(t.quantity).toBeGreaterThan(0);
      expect(t.stopLoss).toBeGreaterThanOrEqual(0);
      expect(t.fees).toBeGreaterThanOrEqual(0);
      expect(['long', 'short']).toContain(t.direction);
      expect(t.pair.length).toBeGreaterThan(0);
      expect(t.pair.length).toBeLessThanOrEqual(30);
      expect(t.leverage).toBe(1);
    }
  });
});

describe('CSV Flex reports', () => {
  const header = '"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","Conid","Multiplier","TradeID","DateTime","Buy/Sell","Quantity","TradePrice","IBCommission","Open/CloseIndicator","LevelOfDetail"';
  const rows = [
    '"U0000001","USD","STK","AAPL","1","1","11","20250115;100000","BUY","100","150","-1","O","EXECUTION"',
    '"U0000001","USD","STK","AAPL","1","1","12","20250116;110000","SELL","-100","155","-1","C","EXECUTION"',
  ];

  it('reads a plain CSV export', () => {
    const parsed = parseIbkrFlex([header, ...rows].join('\n'));
    expect(parsed).toMatchObject({ format: 'csv', accounts: ['U0000001'] });
    const { trades } = buildIbkrImportTrades(parsed.executions);
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({ pair: 'AAPL', pnlFromExchange: 500, fees: 2 });
  });

  it('reads a CSV with header and trailer records, and ignores other sections', () => {
    const text = [
      '"BOF","U0000001","TradeOS","1","20250101","20251231"',
      '"BOA","U0000001"',
      '"BOS","POST","Open Positions"',
      '"HEADER","POST","ClientAccountID","Symbol","Quantity","MarkPrice"',
      '"DATA","POST","U0000001","AAPL","300","170"',
      '"EOS","POST","1"',
      '"BOS","TRNT","Trades"',
      `"HEADER","TRNT",${header}`,
      ...rows.map((r) => `"DATA","TRNT",${r}`),
      '"EOS","TRNT","2"',
      '"EOA","U0000001"',
      '"EOF","1"',
    ].join('\n');
    expect(looksLikeIbkrFlex(text)).toBe(true);
    const parsed = parseIbkrFlex(text);
    expect(parsed.executions).toHaveLength(2);
    expect(buildIbkrImportTrades(parsed.executions).trades[0]).toMatchObject({ pair: 'AAPL', quantity: 100, pnlFromExchange: 500 });
  });

  it('reads an unsigned quantity from the Buy/Sell column', () => {
    const text = [header, rows[0], rows[1].replace('"SELL","-100"', '"SELL","100"')].join('\n');
    const { trades } = buildIbkrImportTrades(parseIbkrFlex(text).executions);
    expect(trades[0]).toMatchObject({ direction: 'long', quantity: 100, pnlFromExchange: 500 });
  });
});
