// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  buildMtImportTrades, decodeStatementBytes, describeMtSkipped, looksLikeHtml, mtInstrumentFor, parseMtStatement,
} from './mtStatement';
import { buildStoredTrade } from './tradeDoc';

// Synthetic statements in the layout the terminals write. Account details are fake.
const MT4 = `<html><head><title>Statement: 1234567 - Demo Trader</title></head><body>
<table width=820 cellspacing=1 cellpadding=3 border=0>
<tr align=left><td colspan=2><b>Account: 1234567</b></td><td colspan=5><b>Name: Demo Trader</b></td><td colspan=2><b>Currency: USD</b></td><td colspan=2><b>Leverage: 1:500</b></td><td colspan=3 align=right><b>2026 December 9, 23:59</b></td></tr>
<tr align=left><td colspan=13><b>Closed Transactions:</b></td></tr>
<tr align=center bgcolor="#C0C0C0"><td>Ticket</td><td nowrap>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td nowrap>Close Time</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr bgcolor="#FFFFFF" align=right><td title="#1">10000001</td><td class=msdate nowrap>2026.12.01 09:30:00</td><td>buy</td><td class=mspt>0.10</td><td>eurusd</td><td>1.09500</td><td>1.09000</td><td>1.10500</td><td class=msdate nowrap>2026.12.01 14:00:00</td><td>1.10000</td><td class=mspt>-0.70</td><td class=mspt>0.00</td><td class=mspt>-0.30</td><td class=mspt>50.00</td></tr>
<tr bgcolor="#E0E0E0" align=right><td>10000002</td><td class=msdate nowrap>2026.12.02 10:00:00</td><td>sell</td><td class=mspt>0.50</td><td>XAUUSD.r</td><td>2 050.10</td><td>0.00</td><td>0.00</td><td class=msdate nowrap>2026.12.02 11:15:00</td><td>2 045.10</td><td class=mspt>-3.50</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>250.00</td></tr>
<tr bgcolor="#FFFFFF" align=right><td>10000003</td><td class=msdate nowrap>2026.12.03 08:00</td><td>sell</td><td class=mspt>1.00</td><td>gbpjpy</td><td>190.500</td><td>191.000</td><td>0.000</td><td class=msdate nowrap>2026.12.04 08:00</td><td>190.000</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>4.20</td><td class=mspt>333.33</td></tr>
<tr bgcolor="#E0E0E0" align=right><td>10000004</td><td class=msdate nowrap>2026.12.03 12:00:00</td><td>buy</td><td class=mspt>0.20</td><td>OILCASH</td><td>70.10</td><td>0.00</td><td>0.00</td><td class=msdate nowrap>2026.12.03 13:00:00</td><td>70.50</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>80.00</td></tr>
<tr bgcolor="#FFFFFF" align=right><td>10000005</td><td class=msdate nowrap>2026.12.01 00:00:00</td><td>balance</td><td colspan=10 align=left>Deposit</td><td class=mspt>1 000.00</td></tr>
<tr bgcolor="#E0E0E0" align=right><td>10000006</td><td class=msdate nowrap>2026.12.04 09:00:00</td><td>buy limit</td><td class=mspt>0.10</td><td>eurusd</td><td>1.08000</td><td>0.00</td><td>0.00</td><td class=msdate nowrap>2026.12.04 18:00:00</td><td colspan=4 align=center>cancelled</td><td>0.00</td></tr>
<tr align=right><td colspan=10>&nbsp;</td><td class=mspt>-4.20</td><td class=mspt>0.00</td><td class=mspt>3.90</td><td class=mspt>713.33</td></tr>
<tr align=left><td colspan=13><b>Open Trades:</b></td></tr>
<tr bgcolor="#FFFFFF" align=right><td>10000007</td><td class=msdate nowrap>2026.12.09 10:00:00</td><td>buy</td><td class=mspt>0.10</td><td>eurusd</td><td>1.10100</td><td>0.00</td><td>0.00</td><td>&nbsp;</td><td>1.10200</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>0.00</td><td class=mspt>10.00</td></tr>
<tr align=left><td colspan=13><b>Working Orders:</b></td></tr>
</table></body></html>`;

const MT5 = `<html><head><title>Trade History Report</title></head><body><table>
<tr><th colspan="14"><div><b>Trade History Report</b></div></th></tr>
<tr><th colspan="14"><div><b>Positions</b></div></th></tr>
<tr bgcolor="#E5F0FC"><td nowrap><b>Time</b></td><td><b>Position</b></td><td><b>Symbol</b></td><td><b>Type</b></td><td><b>Volume</b></td><td><b>Price</b></td><td><b>S / L</b></td><td><b>T / P</b></td><td><b>Time</b></td><td><b>Price</b></td><td><b>Commission</b></td><td><b>Swap</b></td><td colspan="2"><b>Profit</b></td></tr>
<tr bgcolor="#FFFFFF" align="right"><td>2026.12.05 09:00:00</td><td>555001</td><td>NAS100</td><td>buy</td><td class="hidden" colspan="8"></td><td>2</td><td>18 000.5</td><td>17 950.0</td><td></td><td>2026.12.05 10:30:00</td><td>18 040.5</td><td>-1.00</td><td>0.00</td><td colspan="2">80.00</td></tr>
<tr bgcolor="#F7F7F7" align="right"><td>2026.12.06 15:00:00</td><td>555002</td><td>EURUSDm</td><td>sell</td><td class="hidden" colspan="8"></td><td>0.3</td><td>1.10000</td><td></td><td></td><td>2026.12.06 16:00:00</td><td>1.10200</td><td>0.00</td><td>0.00</td><td colspan="2">-60.00</td></tr>
<tr><th colspan="14"><div><b>Orders</b></div></th></tr>
<tr bgcolor="#FFFFFF" align="right"><td>2026.12.05 09:00:00</td><td>777001</td><td>NAS100</td><td>buy</td><td>2 / 2</td><td>market</td><td></td><td></td><td>2026.12.05 09:00:00</td><td>filled</td><td></td></tr>
<tr><th colspan="14"><div><b>Deals</b></div></th></tr>
<tr bgcolor="#FFFFFF" align="right"><td>2026.12.05 09:00:00</td><td>888001</td><td>NAS100</td><td>buy</td><td>in</td><td>2</td><td>18 000.5</td><td>777001</td><td>-1.00</td><td>0.00</td><td>0.00</td><td>0.00</td><td>10 000.00</td><td></td></tr>
<tr><th colspan="14"><div><b>Open Positions</b></div></th></tr>
<tr bgcolor="#FFFFFF" align="right"><td>2026.12.09 09:00:00</td><td>555003</td><td>EURUSD</td><td>buy</td><td>0.1</td><td>1.10000</td><td></td><td></td><td>1.10100</td><td>0.00</td><td>10.00</td><td></td></tr>
</table></body></html>`;

function utf16le(text) {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff; out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[3 + i * 2] = code >> 8;
  }
  return out;
}

describe('MetaTrader symbols', () => {
  it('maps broker spellings to a listed CFD', () => {
    expect(mtInstrumentFor('eurusd')?.symbol).toBe('EURUSD');
    expect(mtInstrumentFor('EURUSD.r')?.symbol).toBe('EURUSD');
    expect(mtInstrumentFor('EURUSDm')?.symbol).toBe('EURUSD');
    expect(mtInstrumentFor('XAUUSD+')?.symbol).toBe('XAUUSD');
    expect(mtInstrumentFor('XAUUSD-ECN')?.symbol).toBe('XAUUSD');
    expect(mtInstrumentFor('GOLD')?.symbol).toBe('XAUUSD');
    expect(mtInstrumentFor('US30.cash')?.symbol).toBe('US30');
    expect(mtInstrumentFor('USTEC')?.symbol).toBe('NAS100');
    expect(mtInstrumentFor('DE40')?.symbol).toBe('GER40');
    expect(mtInstrumentFor('gbpjpy')?.symbol).toBe('GBPJPY');
    expect(mtInstrumentFor('GBPJPYpro')?.symbol).toBe('GBPJPY');
    expect(mtInstrumentFor('OILCASH')).toBeNull();
    expect(mtInstrumentFor('BTCUSD')).toBeNull();
    expect(mtInstrumentFor('')).toBeNull();
  });

  it('gives JPY crosses a 0.001 tick and the quote currency', () => {
    const spec = mtInstrumentFor('GBPJPY');
    expect(spec).toMatchObject({ pointValue: 100000, tickSize: 0.001, currency: 'JPY', kind: 'cfd' });
    expect(mtInstrumentFor('EURGBP')).toMatchObject({ tickSize: 0.00001, currency: 'GBP' });
  });
});

describe('MetaTrader file decoding', () => {
  it('reads the UTF-16LE file MT5 writes', () => {
    const text = decodeStatementBytes(utf16le(MT5));
    expect(text).toContain('Trade History Report');
    expect(looksLikeHtml(text)).toBe(true);
  });

  it('reads UTF-16LE without a BOM and plain UTF-8', () => {
    expect(decodeStatementBytes(utf16le('<html><body>x</body></html>').subarray(2))).toBe('<html><body>x</body></html>');
    expect(decodeStatementBytes(new TextEncoder().encode('﻿pair,entry\nBTC,1'))).toBe('pair,entry\nBTC,1');
  });

  it('falls back to a single-byte code page for an MT4 file that is not UTF-8', () => {
    const latin = new Uint8Array([0x3c, 0x62, 0x3e, 0xe9, 0x3c, 0x2f, 0x62, 0x3e]); // <b>é</b> in windows-1252
    expect(decodeStatementBytes(latin, { fallback: 'windows-1252' })).toBe('<b>é</b>');
  });

  it('tells a CSV from an HTML report', () => {
    expect(looksLikeHtml('pair,entry,exit\nBTCUSDT,1,2')).toBe(false);
    expect(looksLikeHtml(MT4)).toBe(true);
  });
});

describe('MT4 detailed statement', () => {
  const { platform, rows } = parseMtStatement(MT4);

  it('reads only the closed buy and sell trades', () => {
    expect(platform).toBe('mt4');
    expect(rows.map((r) => r.ticket)).toEqual(['10000001', '10000002', '10000003', '10000004']);
    expect(rows[0]).toMatchObject({
      direction: 'long', lots: 0.1, symbol: 'eurusd', openPrice: 1.095, stopLoss: 1.09, takeProfit: 1.105,
      closePrice: 1.1, commission: -0.7, taxes: 0, swap: -0.3, profit: 50,
    });
    expect(rows[1]).toMatchObject({ direction: 'short', openPrice: 2050.1, closePrice: 2045.1, profit: 250 });
  });

  it('builds trades that keep the statement P&L', () => {
    const plan = buildMtImportTrades(rows, { existingTrades: [] });
    expect(plan.trades).toHaveLength(3);
    expect(plan.counts).toEqual({ unknown_symbol: 1 });
    expect(plan.unknownSymbols).toEqual(['OILCASH']);
    const [eur, gold, gj] = plan.trades;
    expect(eur).toMatchObject({
      pair: 'EURUSD', direction: 'long', assetClass: 'futures_cme', status: 'closed', source: 'mt_import',
      entryPrice: 1.095, exitPrice: 1.1, stopLoss: 1.09, originalStopLoss: 1.09, takeProfit: 1.105,
      quantity: 0.1, commission: 0.7, swap: 0.3, fees: 1, pnlFromExchange: 50,
      contract: { symbol: 'EURUSD', pointValue: 100000, tickSize: 0.00001, contracts: 0.1 },
    });
    expect(eur.entryDate).toEqual(new Date(2026, 11, 1, 9, 30, 0));
    expect(eur.exitDate).toEqual(new Date(2026, 11, 1, 14, 0, 0));
    expect(gold).toMatchObject({ pair: 'XAUUSD', direction: 'short', stopLoss: 0, commission: 3.5, swap: 0, fees: 3.5, pnlFromExchange: 250 });
    expect(gold.takeProfit).toBeUndefined();
    // A swap that was paid to the trader. The fees are never negative, so the swap itself says it.
    expect(gj).toMatchObject({ pair: 'GBPJPY', commission: 0, swap: -4.2, fees: 0, pnlFromExchange: 333.33 });
  });

  it('stores net P&L equal to profit + commission + taxes + swap', () => {
    const plan = buildMtImportTrades(rows, { existingTrades: [] });
    const stored = plan.trades.map((t) => buildStoredTrade(t, { journalId: 'j1', now: new Date(2026, 11, 9) }));
    expect(stored[0].netPnl).toBeCloseTo(49, 6);
    expect(stored[1].netPnl).toBeCloseTo(246.5, 6);
    expect(stored[2].netPnl).toBeCloseTo(337.53, 6);
    expect(stored[0].result).toBe('win');
    expect(stored[0].journalId).toBe('j1');
  });

  it('passes the shape the Firestore trade rule checks', () => {
    for (const t of buildMtImportTrades(rows).trades) {
      expect(t.entryPrice).toBeGreaterThan(0);
      expect(t.quantity).toBeGreaterThan(0);
      expect(t.stopLoss).toBeGreaterThanOrEqual(0);
      expect(t.fees).toBeGreaterThanOrEqual(0);
      expect(['long', 'short']).toContain(t.direction);
      expect(t.pair.length).toBeGreaterThan(0);
      expect(t.pair.length).toBeLessThanOrEqual(30);
      expect(t.contract.contracts).toBeGreaterThan(0);
      expect(t.contract.pointValue).toBeGreaterThan(0);
      expect(t.contract.tickSize).toBeGreaterThan(0);
    }
  });

  it('skips trades already imported from the same statement', () => {
    const first = buildMtImportTrades(rows);
    const again = buildMtImportTrades(rows, { existingTrades: first.trades });
    expect(again.trades).toHaveLength(0);
    expect(again.counts).toEqual({ unknown_symbol: 1, duplicate: 3 });
    expect(describeMtSkipped(again.counts)).toBe('סימבול שלא נתמך (1) · עסקה שכבר קיימת ביומן (3)');
  });
});

describe('MT5 report', () => {
  it('reads the Positions section and ignores orders, deals and open positions', () => {
    const { platform, rows } = parseMtStatement(decodeStatementBytes(utf16le(MT5)));
    expect(platform).toBe('mt5');
    expect(rows.map((r) => r.ticket)).toEqual(['555001', '555002']);
    expect(rows[0]).toMatchObject({
      direction: 'long', lots: 2, symbol: 'NAS100', openPrice: 18000.5, stopLoss: 17950, takeProfit: 0,
      closePrice: 18040.5, commission: -1, swap: 0, profit: 80,
    });
    const plan = buildMtImportTrades(rows);
    expect(plan.trades.map((t) => [t.pair, t.direction, t.quantity, t.fees, t.pnlFromExchange])).toEqual([
      ['NAS100', 'long', 2, 1, 80],
      ['EURUSD', 'short', 0.3, 0, -60],
    ]);
  });

  it('returns nothing for a page that is not a statement', () => {
    expect(parseMtStatement('<html><body><table><tr><td>hello</td></tr></table></body></html>')).toEqual({ platform: null, rows: [] });
    expect(parseMtStatement('')).toEqual({ platform: null, rows: [] });
  });

  it('rejects rows with a zero price or size', () => {
    const plan = buildMtImportTrades([{
      ticket: '1', openTime: '2026.12.01 10:00:00', closeTime: '2026.12.01 11:00:00', direction: 'long',
      lots: 0, symbol: 'EURUSD', openPrice: 1.1, closePrice: 1.2, stopLoss: 0, takeProfit: 0,
      commission: 0, taxes: 0, swap: 0, profit: 10,
    }]);
    expect(plan.trades).toHaveLength(0);
    expect(plan.counts).toEqual({ invalid_row: 1 });
  });
});
