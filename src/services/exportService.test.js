// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const files = vi.hoisted(() => ({ docs: {}, sheets: null, rates: [], asked: [] }));
vi.mock('./firestoreService', () => ({
  getUserProfile: async () => null,
  getUserCollectionDocs: async (_uid, name) => files.docs[name] || [],
}));
vi.mock('./fxService', () => ({ getUsdRates: () => files.rates, loadUsdRates: async (year) => { files.asked.push(year); } }));
vi.mock('./xlsxSafe', () => ({ buildXlsx: (sheets) => { files.sheets = sheets; return new Uint8Array(); } }));

import { exportToExcel } from './exportService';

const forex = (pair, over) => ({
  id: pair, pair, assetClass: 'futures_cme', direction: 'long', status: 'closed', result: 'win', quantity: 0.1,
  entryDate: '2026-12-20T09:00:00.000Z', exitDate: '2026-12-20T12:00:00.000Z', source: 'manual', ...over,
});

async function rows() {
  await exportToExcel({ uid: 'u1', metadata: {} });
  const [header, ...list] = files.sheets.find((sheet) => sheet.name === 'עסקאות').rows;
  return list.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i]])));
}

describe('the Excel file of a user', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => {};
    Object.assign(files, { docs: {}, sheets: null, rates: [], asked: [] });
  });

  it('has an old trade in yen in dollars, like the journal', async () => {
    // 20,000 yen of profit and 5 dollars of costs, on a day a dollar was 152 yen.
    files.docs.trades = [forex('USDJPY', { entryPrice: 150, exitPrice: 152, stopLoss: 149, pnl: 20000, netPnl: 19995, fees: 5, positionSize: 1500000, contract: { symbol: 'USDJPY', pointValue: 100000, contracts: 0.1, tickSize: 0.001 } })];
    const [trade] = await rows();
    expect(trade['P&L ברוטו ($)']).toBeCloseTo(131.58, 2);
    expect(trade['P&L נטו ($)']).toBeCloseTo(126.58, 2);
    expect(trade['גודל פוזיציה ($)']).toBe(10000);
    expect(trade['עמלות']).toBe(5);
  });

  it('leaves the money out while the exchange rate of a trade is not known', async () => {
    const euro = forex('EURJPY', { entryPrice: 160, exitPrice: 161, stopLoss: 159, pnl: 10000, netPnl: 9995, fees: 5, positionSize: 1600000, contract: { symbol: 'EURJPY', pointValue: 100000, contracts: 0.1, tickSize: 0.001 } });
    files.docs.trades = [euro];
    let [trade] = await rows();
    expect(files.asked).toEqual([2026]);
    for (const name of ['גודל פוזיציה ($)', 'P&L ברוטו ($)', 'P&L נטו ($)', 'עמלות', 'סוואפ']) expect(trade[name], name).toBe('');
    // The rest of the trade is there.
    expect(trade).toMatchObject({ 'מטבע': 'EURJPY', 'מחיר כניסה': 160, 'מחיר יציאה': 161 });
    files.rates = [{ JPY: { '2026-12-18': 0.0065 } }];
    [trade] = await rows();
    expect(trade['P&L ברוטו ($)']).toBeCloseTo(65, 2);
  });

  it('has the other trades as they are', async () => {
    files.docs.trades = [{ id: 'b', pair: 'BTCUSDT', direction: 'long', status: 'closed', result: 'win', entryPrice: 100, exitPrice: 110, quantity: 2, positionSize: 200, pnl: 20, netPnl: 18.5, commission: 1, swap: 0.5, fees: 1.5, entryDate: '2026-12-20T09:00:00.000Z' }];
    const [trade] = await rows();
    expect(trade).toMatchObject({ 'גודל פוזיציה ($)': 200, 'P&L ברוטו ($)': 20, 'P&L נטו ($)': 18.5, 'עמלות': 1, 'סוואפ': -0.5 });
    expect(files.asked).toEqual([]);
  });
});
