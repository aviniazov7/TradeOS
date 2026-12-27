// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const files = vi.hoisted(() => ({ docs: {}, sheets: null, rates: [], asked: [] }));
vi.mock('./firestoreService', () => ({
  getUserProfile: async () => null,
  getUserCollectionDocs: async (_uid, name) => {
    if (files.docs[name] instanceof Error) throw files.docs[name];
    return files.docs[name] || [];
  },
}));
vi.mock('./fxService', () => ({ getUsdRates: () => files.rates, loadUsdRates: async (year) => { files.asked.push(year); } }));
vi.mock('./xlsxSafe', () => ({ buildXlsx: (sheets) => { files.sheets = sheets; return new Uint8Array(); } }));

import { EXPORT_KINDS, exportToExcel, loadExportData } from './exportService';

const forex = (pair, over) => ({
  id: pair, pair, assetClass: 'futures_cme', direction: 'long', status: 'closed', result: 'win', quantity: 0.1,
  entryDate: '2026-12-20T09:00:00.000Z', exitDate: '2026-12-20T12:00:00.000Z', source: 'manual', ...over,
});

const USER = { uid: 'u1', email: 'someone@example.com', metadata: {} };
const EVERYTHING = EXPORT_KINDS.map(({ id }) => id);

async function rows(name = 'עסקאות') {
  await exportToExcel(USER, { ...await loadExportData(USER), kinds: EVERYTHING });
  const [header, ...list] = files.sheets.find((sheet) => sheet.name === name).rows;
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

  it('says in which journal every trade and every backtest is', async () => {
    files.docs = {
      journals: [{ id: 'j1', name: 'Main' }], trades: [{ id: 'a', pair: 'BTCUSDT', journalId: 'j1' }, { id: 'b', pair: 'ETHUSDT' }, { id: 'e', pair: 'XRPUSDT', journalId: 'gone' }],
      backtestJournals: [{ id: 'j1', name: 'Tests' }], backtests: [{ id: 'c', pair: 'SOLUSDT', backtestJournalId: 'j1' }],
    };
    expect((await rows()).map((trade) => trade['יומן'])).toEqual(['Main', 'בלי יומן', 'יומן שנמחק']);
    expect((await rows('בקטסטים')).map((trade) => trade['יומן'])).toEqual(['Tests']);
  });

  it('has the notebook, the income and expenses, and the morning and evening journals', async () => {
    files.docs = {
      notebookEntries: [{ id: 'n', title: 'Plan', body: 'Wait', tags: ['a', 'b'], date: '2026-12-20', journalName: 'Main' }],
      businessEntries: [{ id: 'b', kind: 'expense', category: 'challenge_fee', amount: 99.5, currency: 'USD', date: '2026-12-01', note: '', journalId: null }],
      morningJournals: [{ id: 'm', date: '2026-12-21', emotion: 'calm', readinessLevel: 8, sleepQuality: 'good', marketBias: 'bullish', rulesChecked: ['x'], mainGoal: 'Focus', thingsIAppreciate: ['one', '', ''] }],
      // An entry of an old version of the page.
      eveningJournals: [{ id: 'e', createdAt: { toDate: () => new Date(2026, 11, 22, 21) }, emotionAfter: 'tired', followedPlan: false, dayRating: 6, lessonsLearned: 'Rest' }],
    };
    expect(await rows('מחברת')).toEqual([{ 'תאריך': '20/12/2026', 'כותרת': 'Plan', 'תוכן': 'Wait', 'תגיות': 'a, b', 'יומן': 'Main' }]);
    expect(await rows('הכנסות והוצאות')).toEqual([{ 'תאריך': '01/12/2026', 'סוג': 'הוצאה', 'קטגוריה': 'דמי אתגר', 'סכום': 99.5, 'מטבע': 'USD', 'הערה': '' }]);
    expect((await rows('יומן בוקר'))[0]).toMatchObject({ 'תאריך': '21/12/2026', 'מצב רגשי': 'רגוע/ה', 'מוכנות (1-10)': 8, 'שינה': 'טובה', 'הטיית שוק': 'שורי', 'כללים': 'x', 'הכוונה שלי להיום': 'Focus', 'מה אני מעריך': 'one' });
    expect((await rows('יומן ערב'))[0]).toMatchObject({ 'תאריך': '22/12/2026', 'דירוג היום (1-10)': 6, 'רגש': 'עייפות', 'עמידה בתוכנית': 'לא', 'הלקח שלי למחר': 'Rest' });
  });

  it('has the prices of a backtest trade, and an empty place for one that was not filled in', async () => {
    files.docs = { backtests: [{ id: 'a', pair: 'XAUUSD', entryPrice: 4399.57, stopLoss: 4405, takeProfit: null }] };
    expect((await rows('בקטסטים'))[0]).toMatchObject({ 'מחיר כניסה': 4399.57, 'סטופ': 4405, 'יעד': '', 'מחיר יציאה': '' });
  });

  it('has the newest first, and no made up hour on a day that was saved with none', async () => {
    files.docs = { backtests: [{ id: 'a', pair: 'A', date: '2026-02-01' }, { id: 'b', pair: 'B', date: '2026-03-01T10:20:30' }, { id: 'c', pair: 'C' }, { id: 'd', pair: 'D', date: '2026-02-20' }] };
    expect((await rows('בקטסטים')).map((trade) => [trade['מטבע'], trade['תאריך']])).toEqual([['B', '01/03/2026 10:20'], ['D', '20/02/2026'], ['A', '01/02/2026'], ['C', '']]);
  });

  it('has only what was picked', async () => {
    const day = '2026-12-20T09:00:00.000Z';
    files.docs = {
      journals: [{ id: 'j1', name: 'Main' }, { id: 'j2', name: 'Gold' }],
      trades: [{ id: 'a', pair: 'BTCUSDT', journalId: 'j1', entryDate: day }, { id: 'b', pair: 'XAUUSD', journalId: 'j2', entryDate: day }, { id: 'c', pair: 'EURUSD', journalId: 'j2', entryDate: '2025-02-01T09:00:00.000Z' }],
      backtests: [{ id: 'd', pair: 'SOLUSDT', date: day }],
    };
    const { data, failed } = await loadExportData(USER);
    expect(failed).toEqual([]);
    const sheets = async (choice) => { const { total } = await exportToExcel(USER, { data, ...choice }); return [total, ...files.sheets.map((sheet) => `${sheet.name} ${sheet.rows.length - 1}`)]; };
    expect(await sheets({ kinds: EVERYTHING })).toEqual([6, 'סיכום 5', 'עסקאות 3', 'יומנים 2', 'בקטסטים 1']);
    expect(await sheets({ kinds: ['trades'] })).toEqual([3, 'עסקאות 3']);
    expect(await sheets({ kinds: ['trades', 'backtests'], journals: { trades: ['j2'] }, year: 2026 })).toEqual([2, 'עסקאות 1', 'בקטסטים 1']);
    // Without the account, the file has no email in it, and can be handed over.
    expect(JSON.stringify(files.sheets)).not.toContain('someone@example.com');
  });

  it('goes on without what did not load, and says what it was', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    files.docs = { trades: [{ id: 'a', pair: 'BTCUSDT', journalId: 'j1' }], journals: new Error('offline'), backtests: [{ id: 'b' }], backtestJournals: new Error('offline') };
    const { data, failed } = await loadExportData(USER);
    expect(failed.sort()).toEqual(['backtests', 'journals']);
    // A journal is not called deleted because the list of journals did not load.
    expect((await rows())[0]['יומן']).toBe('');
    expect(data.trades).toHaveLength(1);
    vi.restoreAllMocks();
  });
});
