// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';
import { brokerClock } from '../../utils/brokerClock';
import { safePnl, signedTradeR } from '../../utils/calculations';
import { closedLegs, readMt5Message, tradeFromLeg } from '../../utils/mt5Positions';
import { tradeInDollars } from '../../utils/tradeCurrency';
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

// A trade that a broker sent must survive a note or a tag unchanged: the same
// size, point value, stop, target and profit that came with it.

const NOW = new Date('2026-12-23T10:00:00Z');
const at = (iso) => Date.parse(iso) / 1000;
const ACCOUNT = { login: '5012345', server: 'Broker-Live', company: 'Broker Ltd', currency: 'USD', mode: 'real' };
const SYMBOLS = [
  { name: 'XAUUSD', digits: 2, contract: 100, tick: 0.01, tickValue: 1, profit: 'USD' },
  { name: 'USDJPY', digits: 3, contract: 100000, tick: 0.001, tickValue: 0.6689, profit: 'JPY' },
  { name: 'BTCUSD', digits: 2, contract: 1, tick: 0.01, tickValue: 0.01, profit: 'USD' },
];

/** The stored trade the Worker writes for one position of the program. */
function syncedTrade({ symbol = 'XAUUSD', opened, closed, currency = 'USD', deals }) {
  const row = (fields) => ({
    deal: '1', type: 'buy', entry: 'in', volume: 0.1, price: 1, sl: 0, tp: 0, commission: 0, fee: 0, swap: 0, profit: 0, reason: 'client', ...fields,
  });
  const message = readMt5Message({
    program: '1.0', account: { ...ACCOUNT, currency }, time: { broker: 0, utc: 0 }, symbols: SYMBOLS,
    positions: [{
      id: '900100', symbol, stop: 0,
      deals: deals ? deals.map(row) : [
        row({ time: at('2026-12-22T13:30:00Z'), ...opened }),
        row({ deal: '2', entry: 'out', time: at('2026-12-22T15:05:00Z'), ...closed }),
      ],
    }],
  });
  const [leg] = closedLegs(message.positions[0]).legs;
  const trade = tradeFromLeg(message.positions[0], leg, {
    symbols: message.symbols, currency: message.account.currency, clock: brokerClock(0, NOW.getTime() / 1000),
  });
  return { id: 'mt5_abc_900100', ...buildStoredTrade(trade, { journalId: 'j1', now: NOW }) };
}

const GOLD = {
  opened: { price: 2650.1, sl: 2645.1, tp: 2660.1, commission: -0.35 },
  closed: { type: 'sell', price: 2660.1, sl: 2651, tp: 2660.1, commission: -0.35, profit: 100, reason: 'tp' },
};
const YEN = {
  symbol: 'USDJPY',
  opened: { type: 'sell', volume: 1, price: 150, sl: 150.4 },
  closed: { type: 'buy', volume: 1, price: 149.5, sl: 150.4, profit: 334.45 },
};
const BITCOIN = {
  symbol: 'BTCUSD',
  opened: { volume: 0.5, price: 100000, sl: 99000 },
  closed: { type: 'sell', volume: 0.5, price: 101000, profit: 500 },
};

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

describe('editing a trade that came from MetaTrader', () => {
  it('keeps a gold trade exactly as the broker recorded it', async () => {
    const trade = syncedTrade(GOLD);
    await open(trade);
    const { sent, after } = await saveWithNote(trade);
    expect(sent).toMatchObject({
      pair: 'XAUUSD', direction: 'long', status: 'closed', quantity: 0.1, entryPrice: 2650.1, exitPrice: 2660.1,
      stopLoss: 2651, originalStopLoss: 2645.1, takeProfit: 2660.1, commission: 0.7, swap: 0, fees: 0.7, pnlFromExchange: 100,
      source: 'mt5_sync', externalId: 'mt5:900100',
      contract: { symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.1, kind: 'cfd' },
    });
    expect(after).toMatchObject({ pnl: trade.pnl, netPnl: trade.netPnl, positionSize: trade.positionSize, result: 'win', closeReason: 'target' });
    expect(signedTradeR(after)).toBeCloseTo(signedTradeR(trade), 6);
    expect(sent.entryDate).toEqual(trade.entryDate);
    expect(sent.exitDate).toEqual(trade.exitDate);
  });

  it.each([['charged', -1.25, 98.05], ['paid to the trader', 3.4, 102.7]])('shows a swap that was %s, and keeps the net of the broker', async (side, swap, net) => {
    const trade = syncedTrade({ ...GOLD, closed: { ...GOLD.closed, swap } });
    expect(trade).toMatchObject({ pnl: 100, netPnl: net });
    await open(trade);
    expect(document.getElementById('tt-fees').value).toBe('0.7');
    expect(document.getElementById('tt-swap').value).toBe(String(Math.abs(swap)));
    const { after } = await saveWithNote(trade);
    expect(after).toMatchObject({ pnl: 100, netPnl: net, commission: 0.7, swap: -swap });
  });

  it('shows the price it closed at, and not a trade that looks open', async () => {
    const trade = syncedTrade(GOLD);
    await open(trade);
    expect(document.getElementById('tt-exit').value).toBe('2660.1');
    expect(document.querySelector('[aria-label="מחיר יעד 1"]')).toBeNull();
    const { sent } = await saveWithNote(trade);
    // One close date: the trade's. A second one, hidden among the exits, could disagree with it.
    expect(sent.exits).toEqual([{ price: 2660.1, percent: 100, contracts: 0.1, quantity: 0.1, kind: 'price' }]);
    expect(sent.exitDate).toEqual(trade.exitDate);
  });

  it('is not opened again by a price cleared by mistake', async () => {
    await open(syncedTrade(GOLD));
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
    const trade = syncedTrade(GOLD);
    await open(trade);
    expect((await saveWithNote(trade)).sent.timeframe).toBe('');
  });

  it('keeps a yen pair in the money of the account', async () => {
    const trade = syncedTrade(YEN);
    await open(trade);
    // What the broker paid, in the account's money, and no yen anywhere.
    const shown = document.body.textContent.replace(/[\u200e\u2066-\u2069]/g, '');
    expect(shown).toContain('$334.45');
    expect(shown).not.toContain('JPY 33');
    expect(shown).not.toContain('100000');
    const { sent, after } = await saveWithNote(trade);
    expect(sent.contract).toEqual({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(after).toMatchObject({ pnl: 334.45, netPnl: 334.45, positionSize: trade.positionSize });
  });

  it('keeps the profit of a yen pair from an older report in the totals', async () => {
    // Imported before the point value was in the account's money. The trade had
    // no `currency`, so it counted; an edit used to mark it as yen and drop it.
    const trade = {
      ...syncedTrade(YEN), source: 'mt_import', externalId: undefined, timeframe: '4H',
      contract: { symbol: 'USDJPY', pointValue: 100000, tickSize: 0.001, contracts: 1 },
    };
    await open(trade);
    const { sent, after } = await saveWithNote(trade);
    expect(sent.contract).toEqual({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(after.pnl).toBe(334.45);
    expect(safePnl(after)).toBe(334.45);
  });

  it('shows and saves an instrument that is not in our list', async () => {
    const trade = syncedTrade(BITCOIN);
    await open(trade);
    expect(document.body.textContent).toContain('BTCUSD');
    expect(document.body.textContent).toContain('לוטים');
    const { sent, after } = await saveWithNote(trade);
    expect(sent).toMatchObject({
      pair: 'BTCUSD', quantity: 0.5, contract: { symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' },
    });
    expect(after).toMatchObject({ pnl: 500, positionSize: 50000, result: 'win' });
  });

  it('names the account money when it is not dollars', async () => {
    const trade = syncedTrade({ ...GOLD, currency: 'EUR' });
    await open(trade);
    const shown = document.body.textContent.replace(/[\u200e\u2066-\u2069]/g, '');
    expect(shown).toMatch(/EUR/);
    expect(shown).not.toMatch(/\$100(?!\d)/);
    const { after } = await saveWithNote(trade);
    expect(after).toMatchObject({ pnl: 100, accountCurrency: 'EUR', contract: { currency: 'EUR' } });
    // Nothing was turned in halves, so it is still turned whole when the rate arrives.
    expect(tradeInDollars(after, () => 1.07).pnl).toBeCloseTo(107, 8);
  });

  it('keeps the dollars and the rate of an account that is not in dollars', async () => {
    const trade = tradeInDollars(syncedTrade({ ...GOLD, currency: 'EUR' }), () => 1.07);
    await open(trade);
    const shown = document.body.textContent.replace(/[\u200e\u2066-\u2069]/g, '');
    expect(shown).toContain('+$107.00');
    expect(shown).toContain('1 EUR = 1.0700 USD');
    const { sent, after } = await saveWithNote(trade);
    expect(sent.contract).toEqual(trade.contract);
    expect(after.netPnl).toBeCloseTo(trade.netPnl, 8);
  });

  it('keeps every part of a position that was built and closed in parts', async () => {
    const trade = syncedTrade({
      deals: [
        { deal: '1', time: at('2026-12-22T13:30:00Z'), volume: 0.2, price: 2650, sl: 2640 },
        { deal: '2', time: at('2026-12-22T13:50:00Z'), volume: 0.1, price: 2656 },
        { deal: '3', time: at('2026-12-22T14:30:00Z'), type: 'sell', entry: 'out', volume: 0.1, price: 2660, profit: 80 },
        { deal: '4', time: at('2026-12-22T15:10:00Z'), type: 'sell', entry: 'out', volume: 0.2, price: 2670, profit: 360 },
      ],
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
