// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';
import { computeTradeFields } from '../../utils/calculations';

vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: [], addStrategy: () => {}, removeStrategy: () => {} }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: [], addTimeframe: () => {}, removeTimeframe: () => {} }),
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
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
// No exchange rate ever arrives here (see TradeForm.currency.test.jsx).
vi.mock('../../services/fxService', () => {
  const none = [];
  return { getUsdRates: () => none, loadUsdRates: async () => {}, subscribeUsdRates: () => () => {} };
});
const journal = vi.hoisted(() => ({ active: null }));
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ activeJournal: journal.active, activeJournalId: journal.active.id }),
}));

const GOLD_JOURNAL = { id: 'j-gold', exchange: 'vantage', assetClass: 'futures_cme' };
const COIN_JOURNAL = { id: 'j-coin', exchange: 'bybit', assetClass: 'crypto' };
const STOCK_JOURNAL = { id: 'j-stock', exchange: 'ibkr', assetClass: 'stocks' };

const field = (id) => document.getElementById(id);
const shown = (id) => document.querySelector(`[data-testid="${id}"]`).textContent
  .replace(/[\u200e\u200f\u2066-\u2069]/g, '');
const costsText = () => document.querySelector('[data-testid="trade-costs"]').textContent;
const lots = () => document.querySelector('#tt-field-contracts input');
const radio = (name) => [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.trim() === name);
const button = (name) => [...document.querySelectorAll('button')]
  .find((b) => b.textContent.trim() === name || b.getAttribute('aria-label') === name);

async function type(input, value) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const press = (el) => act(async () => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
});

let view = null;
let onSave;

/** The ticket on a journal, for a new trade or for one that is opened again. */
async function open(active, { trade = null } = {}) {
  journal.active = active;
  onSave = vi.fn(async () => true);
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <TradeForm isOpen onClose={() => {}} onSave={onSave} trade={trade} journalAssetClass={active.assetClass} />,
    );
  });
  view = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
}

async function reopen(active, trade) {
  await view();
  await open(active, { trade });
}

/** Presses save. Returns the trade as the journal stores it, or null when the ticket refused. */
async function save() {
  await act(async () => {
    field('trade-ticket-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => { await Promise.resolve(); });
  if (!onSave.mock.calls.length) return null;
  const data = onSave.mock.calls.at(-1)[0];
  const { pnl, netPnl, result } = computeTradeFields(data);
  return { ...data, pnl, netPnl, result };
}

// 0.1 lot of gold from 2000 to 2010 is $100 before costs.
async function goldTrade() {
  await open(GOLD_JOURNAL);
  await type(lots(), '0.1');
  await type(field('tt-entry'), '2000');
  await type(field('tt-exit'), '2010');
}

// A coin and a share close from the list of exits, not from an exit field.
async function closeAt(price) {
  await press(button('מחיר יציאה'));
  await type(document.querySelector('input[aria-label="מחיר יציאה"]'), price);
}

describe('commission, swap and net P&L on the trade ticket', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0));
    localStorage.clear();
  });

  afterEach(async () => {
    await view?.();
    view = null;
    vi.useRealTimers();
  });

  it('starts from zero costs, so the net is the gross', async () => {
    await goldTrade();
    expect(field('tt-fees').value).toBe('');
    expect(field('tt-swap').value).toBe('');
    expect(field('tt-net').value).toBe('');
    expect(shown('trade-gross')).toBe('+$100.00');
    expect(shown('trade-net')).toBe('+$100.00');

    const saved = await save();
    expect(saved).toMatchObject({ fees: 0, commission: 0, swap: 0, pnl: 100, netPnl: 100 });
    expect(saved).not.toHaveProperty('brokerNet');
  });

  it('takes the commission and the swap off the gross', async () => {
    await goldTrade();
    await type(field('tt-fees'), '0.7');
    await type(field('tt-swap'), '2');
    expect(shown('trade-gross')).toBe('+$100.00');
    expect(shown('trade-net')).toBe('+$97.30');
    // The empty net field shows what it would be.
    expect(field('tt-net').placeholder).toBe('97.30');

    const saved = await save();
    expect(saved).toMatchObject({ commission: 0.7, swap: 2, fees: 2.7, pnl: 100, result: 'win' });
    expect(saved.netPnl).toBeCloseTo(97.3, 10);
  });

  it('turns a small gross win into the loss it was after costs', async () => {
    await goldTrade();
    await type(field('tt-exit'), '2000.05');
    await type(field('tt-fees'), '0.7');
    expect(shown('trade-gross')).toBe('+$0.50');
    expect(shown('trade-net')).toBe('-$0.20');
    expect((await save()).result).toBe('loss');
  });

  it('works out the commission from the net the broker shows', async () => {
    await goldTrade();
    await type(field('tt-net'), '99.3');
    expect(field('tt-fees').value).toBe('0.7');
    expect(costsText()).toContain('לפי הנטו');
    expect(shown('trade-net')).toBe('+$99.30');

    const saved = await save();
    expect(saved).toMatchObject({ commission: 0.7, swap: 0, fees: 0.7, brokerNet: 99.3 });
    expect(saved.netPnl).toBeCloseTo(99.3, 10);
  });

  it('keeps that net when the swap or the exit changes, and moves the commission', async () => {
    await goldTrade();
    await type(field('tt-net'), '97.3');
    expect(field('tt-fees').value).toBe('2.7');
    await type(field('tt-swap'), '2');
    expect(field('tt-fees').value).toBe('0.7');
    await type(field('tt-exit'), '2011');
    expect(field('tt-fees').value).toBe('10.7');
    expect(shown('trade-net')).toBe('+$97.30');
  });

  it('goes back to the commission when one is typed, or on the button', async () => {
    await goldTrade();
    await type(field('tt-net'), '99.3');
    await type(field('tt-fees'), '5');
    expect(field('tt-net').value).toBe('');
    expect(shown('trade-net')).toBe('+$95.00');

    await type(field('tt-net'), '99.3');
    await press(button('לפי העמלה'));
    expect(field('tt-net').value).toBe('');
    expect(shown('trade-net')).toBe('+$95.00');
  });

  it('reads a cost copied with the minus of the statement as a charge', async () => {
    await goldTrade();
    await type(field('tt-fees'), '-0.7');
    await type(field('tt-swap'), '-2');
    expect(shown('trade-net')).toBe('+$97.30');
    expect(await save()).toMatchObject({ commission: 0.7, swap: 2, fees: 2.7 });
  });

  it('adds a swap that was paid to the trader, even past the commission', async () => {
    await goldTrade();
    expect(radio('זיכוי')).toBeUndefined();
    await type(field('tt-fees'), '0.7');
    await type(field('tt-swap'), '2');
    await press(radio('זיכוי'));
    expect(shown('trade-net')).toBe('+$101.30');

    // `fees` can not be negative, so the two parts carry the credit.
    const saved = await save();
    expect(saved).toMatchObject({ commission: 0.7, swap: -2, fees: 0 });
    expect(saved.netPnl).toBeCloseTo(101.3, 10);

    await reopen(GOLD_JOURNAL, { id: 't1', ...saved });
    expect(field('tt-swap').value).toBe('2');
    expect(radio('זיכוי').getAttribute('aria-checked')).toBe('true');
    expect(shown('trade-net')).toBe('+$101.30');
  });

  it('asks for the minus of a losing net instead of showing a huge credit', async () => {
    await goldTrade();
    await type(field('tt-exit'), '1995');
    await type(field('tt-net'), '50.7');
    expect(costsText()).toContain('כתוב אותו עם מינוס');
    await type(field('tt-net'), '-50.7');
    expect(costsText()).not.toContain('כתוב אותו עם מינוס');
    expect(field('tt-fees').value).toBe('0.7');
    expect(shown('trade-net')).toBe('-$50.70');
  });

  it('says so when the net is above the gross', async () => {
    await goldTrade();
    await type(field('tt-net'), '104');
    expect(costsText()).toContain('הנטו גבוה מהברוטו');
  });

  it('does not save a net from the broker without an exit price', async () => {
    await open(GOLD_JOURNAL);
    await type(field('tt-entry'), '2000');
    await type(field('tt-net'), '99.3');
    expect(costsText()).toContain('חסר מחיר יציאה');
    expect(await save()).toBeNull();
    expect(costsText()).toContain('כדי לחשב את העמלה מהנטו צריך מחיר יציאה');

    await type(lots(), '0.1');
    await type(field('tt-exit'), '2010');
    expect(costsText()).not.toContain('צריך מחיר יציאה');
    expect((await save()).commission).toBeCloseTo(0.7, 10);
  });

  it('keeps the commission of an open trade', async () => {
    await open(GOLD_JOURNAL);
    await type(field('tt-entry'), '2000');
    await type(field('tt-fees'), '0.7');
    expect(await save()).toMatchObject({ status: 'open', commission: 0.7, swap: 0, fees: 0.7 });
  });

  describe('an existing trade', () => {
    const stored = (over = {}) => ({
      id: 't1',
      journalId: 'j-gold',
      pair: 'XAUUSD',
      direction: 'long',
      assetClass: 'futures_cme',
      contract: { symbol: 'XAUUSD', contracts: 0.1, pointValue: 100, tickSize: 0.01, kind: 'cfd', currency: 'USD' },
      entryPrice: 2000,
      exitPrice: 2010,
      quantity: 0.1,
      stopLoss: 1995,
      originalStopLoss: 1995,
      status: 'closed',
      entryDate: new Date(2026, 11, 1, 10, 0),
      exitDate: new Date(2026, 11, 1, 12, 0),
      pnl: 100,
      netPnl: 100,
      fees: 0,
      ...over,
    });

    it('from before this field stays with a cost of 0 and the same shape', async () => {
      await open(GOLD_JOURNAL, { trade: stored() });
      expect(field('tt-fees').value).toBe('');
      expect(field('tt-swap').value).toBe('');
      expect(shown('trade-net')).toBe('+$100.00');

      const saved = await save();
      expect(saved).toMatchObject({ fees: 0, netPnl: 100 });
      for (const key of ['commission', 'swap', 'brokerNet']) expect(saved).not.toHaveProperty(key);
    });

    it('shows its old total as the commission and keeps its net', async () => {
      await open(GOLD_JOURNAL, { trade: stored({ fees: 5, netPnl: 95 }) });
      expect(field('tt-fees').value).toBe('5');
      expect(shown('trade-net')).toBe('+$95.00');
      const saved = await save();
      expect(saved).toMatchObject({ fees: 5, netPnl: 95 });
      expect(saved).not.toHaveProperty('commission');
    });

    it('gets its commission when the net of the broker is added later', async () => {
      await open(GOLD_JOURNAL, { trade: stored() });
      await type(field('tt-net'), '99.3');
      const saved = await save();
      expect(saved).toMatchObject({ fees: 0.7, brokerNet: 99.3 });
      expect(saved.netPnl).toBeCloseTo(99.3, 10);

      // The typed net comes back while it is still the net of the trade.
      await reopen(GOLD_JOURNAL, stored(saved));
      expect(field('tt-net').value).toBe('99.3');
      expect(field('tt-fees').value).toBe('0.7');
    });

    it('lets go of an old broker net when a commission replaces it', async () => {
      await open(GOLD_JOURNAL, { trade: stored({ fees: 0.7, commission: 0.7, swap: 0, brokerNet: 99.3, netPnl: 99.3 }) });
      expect(field('tt-net').value).toBe('99.3');
      await type(field('tt-fees'), '1');
      expect(await save()).toMatchObject({ commission: 1, fees: 1, brokerNet: null, netPnl: 99 });
    });

    it('closed by an exchange takes the costs off the P&L the exchange settled', async () => {
      await open(COIN_JOURNAL, {
        trade: {
          id: 't2', journalId: 'j-coin', pair: 'BTCUSDT', direction: 'long', assetClass: 'crypto', status: 'closed',
          source: 'bybit', externalId: 'x1', entryPrice: 100, exitPrice: 0, quantity: 2, leverage: 1, fees: 1,
          pnlFromExchange: 42, pnl: 42, netPnl: 41, entryDate: new Date(2026, 11, 1), exitDate: new Date(2026, 11, 2),
        },
      });
      expect(shown('trade-gross')).toBe('+$42.00');
      expect(shown('trade-net')).toBe('+$41.00');
      await type(field('tt-swap'), '3');
      expect(shown('trade-net')).toBe('+$38.00');
      expect(await save()).toMatchObject({ pnl: 42, netPnl: 38, commission: 1, swap: 3, fees: 4 });
    });
  });

  it('follows the commission preset until a commission or a net is typed', async () => {
    await open({ ...GOLD_JOURNAL, commissions: { futuresPerContractSide: 3.5 } });
    await type(lots(), '0.1');
    await type(field('tt-entry'), '2000');
    await type(field('tt-exit'), '2010');
    expect(field('tt-fees').value).toBe('0.7');
    expect(costsText()).toContain('פריסט');
    expect(shown('trade-net')).toBe('+$99.30');

    await type(field('tt-net'), '98');
    expect(field('tt-fees').value).toBe('2');
    await press(button('לפי העמלה'));
    expect(field('tt-fees').value).toBe('0.7');

    await type(field('tt-fees'), '1');
    expect(shown('trade-net')).toBe('+$99.00');
    await press(button('חישוב לפי פריסט העמלות'));
    expect(field('tt-fees').value).toBe('0.7');
    expect(await save()).toMatchObject({ commission: 0.7, swap: 0, fees: 0.7 });
  });

  it('works the same for a coin, where the swap is the funding', async () => {
    await open(COIN_JOURNAL);
    expect(costsText()).toContain('סוואפ / מימון');
    await type(field('tt-entry'), '100');
    await type(field('tt-qty'), '2');
    await closeAt('110');
    await type(field('tt-fees'), '0.5');
    await type(field('tt-swap'), '0.25');
    expect(shown('trade-gross')).toBe('+$20.00');
    expect(shown('trade-net')).toBe('+$19.25');
    expect(await save()).toMatchObject({ pnl: 20, netPnl: 19.25, commission: 0.5, swap: 0.25, fees: 0.75 });
  });

  it('works for a share too, which had no P&L at all', async () => {
    await open(STOCK_JOURNAL, { trade: {
      id: 't3', journalId: 'j-stock', pair: 'AAPL', direction: 'long', assetClass: 'stocks', status: 'open',
      entryPrice: 100, quantity: 10, stopLoss: 95, fees: 0, entryDate: new Date(2026, 11, 1),
    } });
    await closeAt('110');
    expect(shown('trade-gross')).toBe('+$100.00');
    await type(field('tt-net'), '98');
    expect(field('tt-fees').value).toBe('2');
    const saved = await save();
    expect(saved).toMatchObject({ pnl: 100, fees: 2, result: 'win' });
    expect(saved.netPnl).toBeCloseTo(98, 10);
  });

  it('does not take a net in dollars for a pair that waits for its exchange rate', async () => {
    await open(GOLD_JOURNAL, { trade: {
      id: 't4', journalId: 'j-gold', pair: 'EURJPY', direction: 'long', assetClass: 'futures_cme', status: 'closed',
      contract: { symbol: 'EURJPY', contracts: 0.1, pointValue: 100000, tickSize: 0.001, kind: 'cfd', currency: 'JPY' },
      entryPrice: 163, exitPrice: 163.2, quantity: 0.1, stopLoss: 162.9, fees: 0,
      pnl: 2000, netPnl: 2000, entryDate: new Date(2026, 11, 1), exitDate: new Date(2026, 11, 1, 2),
    } });
    expect(field('tt-net')).toBeNull();
    expect(costsText()).toContain('JPY');
    await type(field('tt-fees'), '100');
    expect(shown('trade-net')).toBe('+1,900.00 JPY');
  });
});
