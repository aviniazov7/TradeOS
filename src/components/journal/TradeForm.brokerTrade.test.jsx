// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';
import { safePnl, signedTradeR } from '../../utils/calculations';
import { buildMtImportTrades } from '../../utils/mtStatement';
import { buildStoredTrade } from '../../utils/tradeDoc';

vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: [], addStrategy: () => {}, removeStrategy: () => {} }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: ['1H', '4H'], addTimeframe: () => {}, removeTimeframe: () => {} }),
}));
vi.mock('../../hooks/useUserTriggers', () => ({
  useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }),
}));
vi.mock('../../hooks/useUserTags', () => ({
  useUserTags: () => ({ allTags: [], addTag: () => {}, removeTag: () => {} }),
}));
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: [], addSetupType: () => {}, removeSetupType: () => {} }),
}));
vi.mock('../../hooks/useUserSetups', () => ({
  useUserSetups: () => ({ allSetups: [], addSetup: () => {}, removeSetup: () => {} }),
}));
vi.mock('../../hooks/useUserMistakes', () => ({
  useUserMistakes: () => ({ allMistakes: [], addMistake: () => {}, removeMistake: () => {} }),
}));
vi.mock('../../hooks/useTradingPlans', () => ({
  useTradingPlans: () => ({ plans: [] }),
}));
// No exchange rate ever arrives here (see TradeForm.currency.test.jsx).
vi.mock('../../services/fxService', () => {
  const none = [];
  return { getUsdRates: () => none, loadUsdRates: async () => {}, subscribeUsdRates: () => () => {} };
});
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({
    activeJournal: { id: 'j1', exchange: 'vantage', assetClass: 'futures_cme' },
    activeJournalId: 'j1',
  }),
}));

// A trade that came from a broker must survive a note or a tag unchanged: the
// same size, point value, stop, target and profit that came with it.

const NOW = new Date('2026-12-23T10:00:00Z');

/** The stored trade of one row of a MetaTrader report. */
function fromReport(row) {
  const { trades: [trade] } = buildMtImportTrades([{
    ticket: '900100', symbol: 'XAUUSD', direction: 'long', lots: 0.1, openTime: '2026.12.22 13:30:00', closeTime: '2026.12.22 15:05:00',
    openPrice: 2650.1, closePrice: 2660.1, stopLoss: 2645.1, takeProfit: 2660.1, commission: -0.7, taxes: 0, swap: 0, profit: 100, ...row,
  }]);
  return { id: 'r1', ...buildStoredTrade(trade, { journalId: 'j1', now: NOW }) };
}

const YEN = { symbol: 'USDJPY', direction: 'short', lots: 1, openPrice: 150, closePrice: 149.5, stopLoss: 150.4, takeProfit: 0, commission: 0, profit: 334.45 };

/** A trade an import built itself, on an instrument that is not in our list. */
const imported = (trade) => ({
  id: 'i1',
  ...buildStoredTrade({
    assetClass: 'futures_cme', direction: 'long', status: 'closed', source: 'ibkr_import', leverage: 1, fees: 0, stopLoss: 0,
    entryDate: new Date('2026-12-22T13:30:00Z'), exitDate: new Date('2026-12-22T15:10:00Z'), ...trade,
  }, { journalId: 'j1', now: NOW }),
});

let view;
let onSave;

async function open(trade) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<TradeForm isOpen onClose={() => {}} onSave={onSave} trade={trade} journalAssetClass="futures_cme" />);
  });
  view = { async unmount() { await act(async () => { root.unmount(); }); el.remove(); } };
}

async function submit() {
  await act(async () => {
    document.getElementById('trade-ticket-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => { await Promise.resolve(); });
}

/** What the journal holds after the form's save (updateTrade changes only the fields it is given). */
async function saveWithNote(trade, note = 'נכנסתי מוקדם מדי') {
  await act(async () => { document.querySelector('[aria-label="פתיחת יומן ופסיכולוגיה"]').click(); });
  const box = document.querySelector('textarea[placeholder="מה למדת מהעסקה הזו?"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(box, note);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await submit();
  expect(onSave).toHaveBeenCalledTimes(1);
  const sent = onSave.mock.calls[0][0];
  expect(sent.notes).toBe(note);
  return { sent, after: buildStoredTrade({ ...trade, ...sent }, { journalId: 'j1', now: NOW }) };
}

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  onSave = vi.fn(async () => true);
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.useRealTimers();
});

describe('editing a trade that came from a broker', () => {
  it('keeps a gold trade exactly as the report has it', async () => {
    const trade = fromReport();
    await open(trade);
    const { sent, after } = await saveWithNote(trade);
    expect(sent).toMatchObject({
      pair: 'XAUUSD', direction: 'long', status: 'closed', quantity: 0.1, entryPrice: 2650.1, exitPrice: 2660.1,
      stopLoss: 2645.1, originalStopLoss: 2645.1, takeProfit: 2660.1, commission: 0.7, swap: 0, fees: 0.7, pnlFromExchange: 100,
      source: 'mt_import', contract: { symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.1, kind: 'cfd' },
    });
    expect(after).toMatchObject({ pnl: trade.pnl, netPnl: trade.netPnl, positionSize: trade.positionSize, result: 'win' });
    expect(signedTradeR(after)).toBeCloseTo(signedTradeR(trade), 6);
    expect(sent.entryDate).toEqual(trade.entryDate);
    expect(sent.exitDate).toEqual(trade.exitDate);
  });

  it.each([['charged', -1.25, 98.05], ['paid to the trader', 3.4, 102.7]])('shows a swap that was %s, and keeps the net of the broker', async (side, swap, net) => {
    const trade = fromReport({ swap });
    expect(trade).toMatchObject({ pnl: 100, netPnl: net });
    await open(trade);
    expect(document.getElementById('tt-fees').value).toBe('0.7');
    expect(document.getElementById('tt-swap').value).toBe(String(Math.abs(swap)));
    const { after } = await saveWithNote(trade);
    expect(after).toMatchObject({ pnl: 100, netPnl: net, commission: 0.7, swap: -swap });
  });

  it('shows the price it closed at, and not a trade that looks open', async () => {
    const trade = fromReport();
    await open(trade);
    expect(document.getElementById('tt-exit').value).toBe('2660.1');
    expect(document.querySelector('[aria-label="מחיר יעד 1"]')).toBeNull();
    const { sent } = await saveWithNote(trade);
    // One close date: the trade's. A second one, hidden among the exits, could disagree with it.
    expect(sent.exits).toEqual([{ price: 2660.1, percent: 100, contracts: 0.1, quantity: 0.1, kind: 'price' }]);
    expect(sent.exitDate).toEqual(trade.exitDate);
  });

  it('is not opened again by a price cleared by mistake', async () => {
    await open(fromReport());
    const input = document.getElementById('tt-exit');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]').textContent).toContain('צריך מחיר יציאה');
  });

  it('does not put a timeframe the trader never chose', async () => {
    const trade = { ...fromReport(), timeframe: '' };
    await open(trade);
    expect((await saveWithNote(trade)).sent.timeframe).toBe('');
  });

  it('keeps a yen pair in the money the broker paid', async () => {
    const trade = fromReport(YEN);
    await open(trade);
    // What the broker paid, in dollars, and no yen anywhere.
    const shown = document.body.textContent.replace(/[\u200e\u2066-\u2069]/g, '');
    expect(shown).toContain('$334.45');
    expect(shown).not.toContain('JPY 33');
    expect(shown).not.toContain('100000');
    const { sent, after } = await saveWithNote(trade);
    expect(sent.contract).toEqual({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(after).toMatchObject({ pnl: 334.45, netPnl: 334.45, positionSize: trade.positionSize });
  });

  it('keeps the profit of a yen pair from an older report in the totals', async () => {
    // Imported before the point value was taken from what the broker paid. The
    // trade had no `currency`, so it counted; an edit used to mark it as yen and drop it.
    const trade = { ...fromReport(YEN), contract: { symbol: 'USDJPY', pointValue: 100000, tickSize: 0.001, contracts: 1 } };
    await open(trade);
    const { sent, after } = await saveWithNote(trade);
    expect(sent.contract).toEqual({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(after.pnl).toBe(334.45);
    expect(safePnl(after)).toBe(334.45);
  });

  it('shows and saves an instrument that is not in our list', async () => {
    const trade = imported({
      pair: 'BTCUSD', entryPrice: 100000, exitPrice: 101000, stopLoss: 99000, quantity: 0.5, pnlFromExchange: 500,
      contract: { symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' },
    });
    await open(trade);
    expect(document.body.textContent).toContain('BTCUSD');
    expect(document.body.textContent).toContain('לוטים');
    const { sent, after } = await saveWithNote(trade);
    expect(sent).toMatchObject({
      pair: 'BTCUSD', quantity: 0.5, contract: { symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' },
    });
    expect(after).toMatchObject({ pnl: 500, positionSize: 50000, result: 'win' });
  });

  it('keeps every part of a position that was built and closed in parts', async () => {
    const at = (time) => new Date(`2026-12-22T${time}:00Z`);
    const trade = imported({
      pair: 'XAUUSD', entryPrice: 2652, exitPrice: 2666.666667, quantity: 0.3, pnlFromExchange: 440,
      contract: { symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.3, kind: 'cfd' },
      entries: [{ price: 2650, quantity: 0.2, date: at('13:30') }, { price: 2656, quantity: 0.1, date: at('13:50') }],
      exits: [{ price: 2660, contracts: 0.1, percent: 33.3333, date: at('14:30') }, { price: 2670, contracts: 0.2, percent: 66.6667, date: at('15:10') }],
    });
    await open(trade);
    expect(document.getElementById('tt-exit').value).toBe('');
    expect(document.body.textContent).toContain('נסגרה ביציאות חלקיות');
    expect(document.body.textContent).not.toContain('ריק = עסקה פתוחה');
    const { sent, after } = await saveWithNote(trade);
    expect(sent.quantity).toBeCloseTo(0.3, 8);
    expect(sent.contract.contracts).toBeCloseTo(0.3, 8);
    expect(sent.entries.map((e) => [e.price, e.quantity])).toEqual([[2650, 0.2], [2656, 0.1]]);
    expect(sent.exits.map((e) => [e.price, e.contracts])).toEqual([[2660, 0.1], [2670, 0.2]]);
    expect(after).toMatchObject({ pnl: 440, status: 'closed' });
  });
});
