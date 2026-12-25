import { describe, it, expect } from 'vitest';
import {
  isSelectableTradeTime,
  isOnOrAfterMinute,
  isAfterMinute,
  startOfLocalDay,
  exitPickerInjectTimes,
  partialExitDefaultDate,
  syncPartialExitDates,
  entryPriceProblem,
  riskSizedNotional,
  aggregateFills,
  exitsClosedPercent,
  syncExitSize,
  remainderClose,
  storedExit,
  tradePrefillFromCalculator,
  normalizeCommissions,
  hasCommissionPreset,
  estimateCommission,
  buildChecklistRows,
  checklistAdherence,
  loadLastTradeChoices,
  saveLastTradeChoices,
  triggerFitsStrategy,
  triggersForStrategy,
  freshTradeChoices,
  parseInstrumentSize,
  defaultInstrumentChoice,
  formContractSpec,
  canMoveStopToBreakeven,
  riskBudgetCheck,
  riskToStop,
  stopDistancePct,
  rMultiple,
  plannedRewardRisk,
  closeDateWithoutExitPrice,
  dropAutoCloseDate,
} from './tradeFormHelpers';
import { computeTradeFields } from './calculations';
import { getContractSpec, instrumentMenuOptions } from './constants';

describe('aggregateFills', () => {
  it('returns the size-weighted average entry and total size', () => {
    const agg = aggregateFills([{ price: 100, quantity: 1 }, { price: 110, quantity: 3 }]);
    expect(agg.quantity).toBe(4);
    expect(agg.price).toBeCloseTo(107.5, 10);
    expect(agg.notional).toBeCloseTo(430, 10);
  });

  it('accepts strings and ignores invalid fills', () => {
    const agg = aggregateFills([
      { price: '50', quantity: '2' },
      { price: '', quantity: '5' },
      { price: '60', quantity: '0' },
      { price: '-1', quantity: '1' },
      null,
    ]);
    expect(agg.quantity).toBe(2);
    expect(agg.price).toBe(50);
  });

  it('is all zero with no valid fill', () => {
    expect(aggregateFills([])).toEqual({ price: 0, quantity: 0, notional: 0 });
    expect(aggregateFills(undefined)).toEqual({ price: 0, quantity: 0, notional: 0 });
  });

  it('a single fill is unchanged (legacy trades keep their numbers)', () => {
    expect(aggregateFills([{ price: 123.45, quantity: 0.5 }])).toEqual({ price: 123.45, quantity: 0.5, notional: 61.725 });
  });

  it('feeds computeTradeFields: partial exits work against the aggregate', () => {
    // Long 1 @ 100, add 1 @ 120 → 2 @ 110. 50% out at 130, 50% at 100.
    const agg = aggregateFills([{ price: 100, quantity: 1 }, { price: 120, quantity: 1 }]);
    const r = computeTradeFields({
      direction: 'long', entryPrice: agg.price, quantity: agg.quantity, leverage: 1, fees: 0,
      stopLoss: 90, exits: [{ price: 130, percent: 50 }, { price: 100, percent: 50 }],
    });
    // (130-110)*1 + (100-110)*1 = 10
    expect(r.pnl).toBeCloseTo(10, 10);
  });
});

describe('exitsClosedPercent', () => {
  it('sums percents for crypto/stocks', () => {
    expect(exitsClosedPercent([{ percent: '50' }, { percent: 25 }, { percent: '' }])).toBe(75);
  });
  it('uses contracts against the total for futures', () => {
    expect(exitsClosedPercent([{ contracts: 1 }, { contracts: '2' }], { isFutures: true, totalContracts: 3 })).toBe(100);
    expect(exitsClosedPercent([{ contracts: 1 }], { isFutures: true, totalContracts: 0 })).toBe(0);
  });
});

describe('syncExitSize', () => {
  it('derives quantity from a percent of the position', () => {
    const next = syncExitSize({ price: '110', percent: '', quantity: '' }, 'percent', '25', 4);
    expect(next.percent).toBe('25');
    expect(next.quantity).toBe('1');
  });
  it('derives percent from a quantity', () => {
    const next = syncExitSize({ price: '110' }, 'quantity', '0.5', 2);
    expect(next.quantity).toBe('0.5');
    expect(next.percent).toBe('25');
  });
  it('leaves the other field blank when the position size is unknown', () => {
    expect(syncExitSize({}, 'quantity', '1', 0).percent).toBe('');
    expect(syncExitSize({}, 'percent', '50', 0).quantity).toBe('');
  });
});

describe('remainderClose', () => {
  it('closes the whole position at the stop without a take-profit', () => {
    expect(remainderClose({ kind: 'stop', stop: 95, usedPercent: 0, totalUnits: 10 })).toEqual({
      price: 95, percent: 100, quantity: '10', date: null, kind: 'stop',
    });
  });
  it('closes only the remainder after a partial take-profit', () => {
    const row = remainderClose({ kind: 'price', price: '90', usedPercent: 40, totalUnits: 10 });
    expect(row.price).toBe(90);
    expect(row.percent).toBe(60);
    expect(row.quantity).toBe('6');
    expect(row.kind).toBe('price');
  });
  it('is null without a price or when the position is already closed', () => {
    expect(remainderClose({ kind: 'stop', stop: '', usedPercent: 0, totalUnits: 1 })).toBeNull();
    expect(remainderClose({ kind: 'price', price: 0, usedPercent: 0 })).toBeNull();
    expect(remainderClose({ kind: 'stop', stop: 90, usedPercent: 100, totalUnits: 1 })).toBeNull();
    expect(remainderClose({ kind: 'nope', stop: 90 })).toBeNull();
  });
  it('closes the remaining futures contracts', () => {
    const row = remainderClose({
      kind: 'stop', stop: 4000, isFutures: true, usedContracts: 1, totalContracts: 3,
    });
    expect(row.contracts).toBe(2);
    expect(row.percent).toBeCloseTo(66.666666, 4);
    expect(row.kind).toBe('stop');
  });
});

describe('storedExit', () => {
  it('keeps quantity, date and a stop-hit kind', () => {
    const date = new Date('2026-01-02T00:00:00Z');
    expect(storedExit({ price: '100', percent: '40', quantity: '0.4', date, kind: 'stop' })).toEqual({
      price: 100, percent: 40, quantity: 0.4, date, kind: 'stop',
    });
  });
  it('drops a price-only planned target', () => {
    expect(storedExit({ price: '110', percent: '', quantity: '' })).toBeNull();
  });
});

describe('tradePrefillFromCalculator', () => {
  it('seeds a new trade from a valid calculator result', () => {
    const seed = tradePrefillFromCalculator(
      { direction: 'short', entryPrice: '100', stopLoss: '110', leverage: '5', targetPrice: '80' },
      { quantity: 2.5, riskAmount: 25, error: null },
    );
    expect(seed).toEqual({
      direction: 'short',
      entryPrice: '100',
      stopLoss: '110',
      leverage: '5',
      riskAmount: '25.00',
      quantity: '2.5',
      targetPrice: '80',
    });
  });
  it('returns null when the calculator rejected the stop', () => {
    expect(tradePrefillFromCalculator(
      { direction: 'long', entryPrice: '100', stopLoss: '110' },
      { error: 'בלונג הסטופ חייב להיות מתחת למחיר הכניסה' },
    )).toBeNull();
    expect(tradePrefillFromCalculator({ entryPrice: '', stopLoss: '' }, { quantity: 1 })).toBeNull();
  });
});

describe('commission presets', () => {
  it('normalizes to non-negative numbers', () => {
    expect(normalizeCommissions({ cryptoMakerPct: '0.02', cryptoTakerPct: -1, stockPerShare: 'x' })).toEqual({
      cryptoMakerPct: 0.02, cryptoTakerPct: 0, stockPerShare: 0, stockMinPerOrder: 0, futuresPerContractSide: 0,
    });
  });

  it('detects a preset per asset class', () => {
    const p = { cryptoTakerPct: 0.05, stockMinPerOrder: 1 };
    expect(hasCommissionPreset('crypto', p)).toBe(true);
    expect(hasCommissionPreset('stocks', p)).toBe(true);
    expect(hasCommissionPreset('futures_cme', p)).toBe(false);
    expect(hasCommissionPreset('crypto', null)).toBe(false);
  });

  it('returns null without a preset or size', () => {
    expect(estimateCommission({ assetClass: 'crypto', preset: {}, fills: [{ price: 100, quantity: 1 }] })).toBeNull();
    expect(estimateCommission({ assetClass: 'crypto', preset: { cryptoTakerPct: 0.05 }, fills: [] })).toBeNull();
  });

  describe('crypto (% of notional)', () => {
    const preset = { cryptoMakerPct: 0.02, cryptoTakerPct: 0.05 };
    it('market entry: taker in + taker out on the entry notional when still open', () => {
      // 1 BTC @ 50,000 → 50,000 × 0.05% × 2 = 50
      expect(estimateCommission({ assetClass: 'crypto', preset, orderType: 'market', fills: [{ price: 50000, quantity: 1 }] })).toBe(50);
    });
    it('limit entry uses maker on the way in', () => {
      // 50,000 × 0.02% + 50,000 × 0.05% = 10 + 25 = 35
      expect(estimateCommission({ assetClass: 'crypto', preset, orderType: 'limit', fills: [{ price: 50000, quantity: 1 }] })).toBe(35);
    });
    it('prices recorded exits at their exit price and the rest at entry', () => {
      // in: 100×2 = 200 × 0.05% = 0.1 ; out: 1@120 = 120 + 1@100 (remainder) = 100 → 220 × 0.05% = 0.11
      expect(estimateCommission({
        assetClass: 'crypto', preset, fills: [{ price: 100, quantity: 2 }], exits: [{ price: 120, quantity: 1 }],
      })).toBe(0.21);
    });
    it('sums every scale-in fill', () => {
      // 1@100 + 1@200 = 300 in, 300 out at avg 150 → 600 × 0.05% = 0.3
      expect(estimateCommission({
        assetClass: 'crypto', preset, fills: [{ price: 100, quantity: 1 }, { price: 200, quantity: 1 }],
      })).toBe(0.3);
    });
  });

  describe('stocks ($ per share, min per order)', () => {
    const preset = { stockPerShare: 0.005, stockMinPerOrder: 1 };
    it('applies the per-order minimum on small orders', () => {
      // 100 sh: 0.5 → min 1, twice (in + out) = 2
      expect(estimateCommission({ assetClass: 'stocks', preset, fills: [{ price: 10, quantity: 100 }] })).toBe(2);
    });
    it('uses per-share above the minimum', () => {
      // 1000 sh: 5 in + 5 out = 10
      expect(estimateCommission({ assetClass: 'stocks', preset, fills: [{ price: 10, quantity: 1000 }] })).toBe(10);
    });
    it('every fill and every exit is its own order', () => {
      // fills 1000 (5) + 100 (min 1); exits 600 (3) + remainder 500 (2.5) = 11.5
      expect(estimateCommission({
        assetClass: 'stocks', preset,
        fills: [{ price: 10, quantity: 1000 }, { price: 11, quantity: 100 }],
        exits: [{ price: 12, quantity: 600 }],
      })).toBe(11.5);
    });
    it('no remainder order once fully exited', () => {
      expect(estimateCommission({
        assetClass: 'stocks', preset, fills: [{ price: 10, quantity: 1000 }], exits: [{ price: 12, quantity: 1000 }],
      })).toBe(10);
    });
  });

  describe('futures ($ per contract per side)', () => {
    it('charges both sides on the total contracts', () => {
      // 3 contracts (2 + 1 add) × $2.25 × 2 = 13.5
      expect(estimateCommission({
        assetClass: 'futures_cme', preset: { futuresPerContractSide: 2.25 },
        fills: [{ price: 5000, quantity: 2 }, { price: 5010, quantity: 1 }],
        exits: [{ price: 5020, quantity: 3 }],
      })).toBe(13.5);
    });
    it('scales a fractional CFD lot', () => {
      // 0.1 lot × $3 per side × 2 = $0.60
      expect(estimateCommission({
        assetClass: 'futures_cme', preset: { futuresPerContractSide: 3 },
        fills: [{ price: 4020, quantity: 0.1 }],
        exits: [{ price: 3991.8, quantity: 0.1 }],
      })).toBeCloseTo(0.6, 5);
    });
  });
});

describe('CFD size and Vantage defaults', () => {
  it('keeps fractional lots and whole futures contracts', () => {
    expect(parseInstrumentSize('0.1', { kind: 'cfd' })).toBeCloseTo(0.1, 8);
    expect(parseInstrumentSize('0.01', { kind: 'cfd' })).toBeCloseTo(0.01, 8);
    expect(parseInstrumentSize('1.9', { kind: 'cfd' })).toBeCloseTo(1.9, 8);
    expect(parseInstrumentSize('0.1', { symbol: 'ES' })).toBe(0);
    expect(parseInstrumentSize('2', null)).toBe(2);
  });

  it('opens a Vantage journal on XAUUSD in lots, then remembers the last instrument', () => {
    expect(defaultInstrumentChoice({ assetClass: 'futures_cme', broker: 'Vantage' })).toEqual({
      pair: 'XAUUSD', direction: '', contracts: '0.1', fractional: true,
    });
    expect(defaultInstrumentChoice({ assetClass: 'futures_cme', broker: 'tradovate' })).toMatchObject({
      pair: 'ES', contracts: '1', fractional: false,
    });
    const again = defaultInstrumentChoice({
      assetClass: 'futures_cme',
      broker: 'vantage',
      last: { instrument: 'NAS100', direction: 'short', broker: 'vantage' },
    });
    expect(again).toEqual({ pair: 'NAS100', direction: 'short', contracts: '0.1', fractional: true });
    // A different broker does not inherit the Vantage instrument.
    expect(defaultInstrumentChoice({
      assetClass: 'futures_cme',
      broker: 'tradovate',
      last: { instrument: 'XAUUSD', direction: 'short', broker: 'vantage' },
    }).pair).toBe('ES');
  });

  it('lists gold, silver and the nasdaq CFD with the right point values, grouped after futures', () => {
    expect(getContractSpec('XAUUSD')).toMatchObject({ pointValue: 100, kind: 'cfd' });
    expect(getContractSpec('XAU/USD')?.symbol).toBe('XAUUSD');
    expect(getContractSpec('XAGUSD').pointValue).toBe(5000);
    expect(getContractSpec('NAS100')).toMatchObject({ pointValue: 1, note: '$1/pt' });
    expect(getContractSpec('US100').pointValue).toBe(1);
    expect(getContractSpec('GC').kind).toBeUndefined();
    const menu = instrumentMenuOptions();
    const headers = menu.filter((row) => row.header).map((row) => row.header);
    expect(headers).toEqual(['חוזים עתידיים', 'CFD / פורקס']);
    expect(menu.find((row) => row.value === 'XAUUSD').label).toBe('XAUUSD · Gold · 100 oz/lot');
    expect(menu.find((row) => row.value === 'XAGUSD').label).toBe('XAGUSD · Silver · 5000 oz/lot');
    expect(menu.find((row) => row.value === 'NAS100').label).toBe('NAS100 · Nasdaq · $1/pt');
    expect(menu.find((row) => row.value === 'US100').label).toBe('US100 · Nasdaq · $1/pt');
    expect(menu.find((row) => row.value === 'ES').label).toBe('ES · S&P · $50/pt');
    expect(menu.find((row) => row.value === 'MES').label).toBe('MES · Micro S&P · $5/pt');
    expect(menu.find((row) => row.value === 'GC').label).toBe('GC · Gold · $100/pt');
    expect(menu.find((row) => row.value === 'MYM').label).toBe('MYM · Micro Dow · $0.5/pt');
    for (const row of menu) {
      if (row.header) continue;
      expect(row.dir).toBe('ltr');
      expect(row.label).not.toMatch(/[\u0590-\u05FF]/);
    }
    const xau = menu.findIndex((row) => row.value === 'XAUUSD');
    const gc = menu.findIndex((row) => row.value === 'GC');
    const cfdHeader = menu.findIndex((row) => row.header === 'CFD / פורקס');
    expect(gc).toBeGreaterThan(-1);
    expect(xau).toBeGreaterThan(cfdHeader);
    expect(cfdHeader).toBeGreaterThan(gc);
  });
});

describe('formContractSpec', () => {
  const synced = (contract, trade = {}) => ({
    pair: contract.symbol, direction: 'long', entryPrice: 100, exitPrice: 101, pnlFromExchange: 50, contract, ...trade,
  });

  it('uses our list for a new trade and for a trade typed by hand', () => {
    expect(formContractSpec('XAUUSD')).toBe(getContractSpec('XAUUSD'));
    expect(formContractSpec('USDJPY', { pair: 'USDJPY', contract: { symbol: 'USDJPY', pointValue: 9, tickSize: 1 } }))
      .toBe(getContractSpec('USDJPY'));
    expect(formContractSpec('BTCUSDT')).toBeNull();
    expect(formContractSpec('')).toBeNull();
  });

  it('keeps what a point was worth in the account of a trade the broker sent', () => {
    const trade = synced({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(formContractSpec('USDJPY', trade)).toEqual({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, kind: 'cfd' });
    // An index with another contract size.
    const index = synced({ symbol: 'NAS100', pointValue: 20, tickSize: 0.01, contracts: 0.5, kind: 'cfd' });
    expect(formContractSpec('NAS100', index)).toEqual({ symbol: 'NAS100', pointValue: 20, tickSize: 0.01, kind: 'cfd' });
    // Nothing differs from our list, so its note still fits.
    const gold = synced({ symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.1, kind: 'cfd' });
    expect(formContractSpec('XAUUSD', gold)).toMatchObject({ pointValue: 100, note: '100 oz/lot' });
  });

  it('knows an instrument that only the broker has', () => {
    const trade = synced({ symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' });
    expect(formContractSpec('BTCUSD', trade)).toEqual({ symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, kind: 'cfd' });
    expect(formContractSpec('BTCUSD')).toBeNull();
  });

  it('goes back to our list when another instrument is chosen', () => {
    const trade = synced({ symbol: 'USDJPY', pointValue: 668.9, tickSize: 0.001, contracts: 1, kind: 'cfd' });
    expect(formContractSpec('EURUSD', trade)).toBe(getContractSpec('EURUSD'));
  });

  it('leaves CME contracts as they are', () => {
    const trade = synced({ symbol: 'NQ', pointValue: 19, tickSize: 0.25, contracts: 1 });
    expect(formContractSpec('NQ', trade)).toBe(getContractSpec('NQ'));
  });

  it('turns the yen of an older MetaTrader report into the money the broker paid', () => {
    // 1 lot of USDJPY from 150.00 to 150.50, paid $332: imported with 100,000 yen a point.
    const old = synced(
      { symbol: 'USDJPY', pointValue: 100000, tickSize: 0.001, contracts: 1 },
      { entryPrice: 150, exitPrice: 150.5, pnlFromExchange: 332 },
    );
    expect(formContractSpec('USDJPY', old)).toEqual({ symbol: 'USDJPY', pointValue: 664, tickSize: 0.001, kind: 'cfd' });
    // Closed where it was opened: nothing to work it out from.
    expect(formContractSpec('USDJPY', { ...old, exitPrice: 150, pnlFromExchange: 0 })).toBe(getContractSpec('USDJPY'));
  });
});

describe('plan checklist', () => {
  it('keeps plan order, restores ticks and keeps items the plan dropped', () => {
    const rows = buildChecklistRows(['HTF trend', 'POI', 'RR 1:2'], [
      { item: 'POI', done: true }, { item: 'Old item', done: true }, { item: 'RR 1:2', done: false },
    ]);
    expect(rows).toEqual([
      { item: 'HTF trend', done: false },
      { item: 'POI', done: true },
      { item: 'RR 1:2', done: false },
      { item: 'Old item', done: true },
    ]);
  });

  it('dedupes and drops blank items', () => {
    expect(buildChecklistRows(['a', ' a ', '', null], null)).toEqual([{ item: 'a', done: false }]);
  });

  it('adherence is the ticked share, null when empty', () => {
    expect(checklistAdherence([{ item: 'a', done: true }, { item: 'b', done: false }, { item: 'c', done: true }])).toBe(67);
    expect(checklistAdherence([])).toBeNull();
  });
});

describe('remembered choices', () => {
  const memStorage = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  };

  it('round-trips per journal', () => {
    const s = memStorage();
    saveLastTradeChoices('j1', { strategy: 'SMC', timeframe: '1H', trigger: 'BOS' }, s);
    saveLastTradeChoices('j2', { strategy: 'Wyckoff', timeframe: '1D', trigger: '' }, s);
    expect(loadLastTradeChoices('j1', s)).toEqual({
      strategy: 'SMC', timeframe: '1H', trigger: 'BOS', instrument: '', direction: '', broker: '',
    });
    expect(loadLastTradeChoices('j2', s)).toEqual({
      strategy: 'Wyckoff', timeframe: '1D', trigger: '', instrument: '', direction: '', broker: '',
    });
    expect(loadLastTradeChoices('j3', s)).toBeNull();
  });

  it('remembers broker, instrument and direction without dropping the setup', () => {
    const s = memStorage();
    saveLastTradeChoices('j1', { strategy: 'Wyckoff', timeframe: '15m', trigger: 'Spring' }, s);
    saveLastTradeChoices('j1', { instrument: 'XAUUSD', direction: 'short', broker: 'vantage' }, s);
    expect(loadLastTradeChoices('j1', s)).toEqual({
      strategy: 'Wyckoff', timeframe: '15m', trigger: 'Spring',
      instrument: 'XAUUSD', direction: 'short', broker: 'vantage',
    });
  });

  it('survives broken or missing storage', () => {
    const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(loadLastTradeChoices('j1', throwing)).toBeNull();
    expect(() => saveLastTradeChoices('j1', {}, throwing)).not.toThrow();
    const bad = { getItem: () => '{not json', setItem: () => {} };
    expect(loadLastTradeChoices('j1', bad)).toBeNull();
  });
});

describe('fresh trade choices', () => {
  it('keeps only the timeframe', () => {
    expect(freshTradeChoices({
      strategy: 'Order Block', trigger: 'Spring', direction: 'short', timeframe: '15m',
    })).toEqual({ strategy: '', trigger: '', direction: '', timeframe: '15m' });
    expect(freshTradeChoices(null).timeframe).toBe('4H');
  });

  it('rejects a Wyckoff trigger on another strategy and keeps a custom one', () => {
    expect(triggerFitsStrategy('Order Block', 'Spring')).toBe(false);
    expect(triggerFitsStrategy('AMD', 'LPSY')).toBe(false);
    expect(triggerFitsStrategy('', 'Spring')).toBe(false);
    expect(triggerFitsStrategy('Wyckoff', 'Spring')).toBe(true);
    expect(triggerFitsStrategy('ויקוף', 'SOS')).toBe(true);
    expect(triggerFitsStrategy('Order Block', 'BOS')).toBe(true);
    expect(triggerFitsStrategy('Order Block', 'breakout')).toBe(true);
    expect(triggerFitsStrategy('Order Block', 'LPS')).toBe(false);
    expect(triggerFitsStrategy('Order Block', 'UTAD')).toBe(false);
    expect(triggerFitsStrategy('Wyckoff', 'UTAD/LPSY short')).toBe(true);
    expect(triggerFitsStrategy('Order Block', '')).toBe(true);
  });

  it('hides Wyckoff events until the strategy is Wyckoff, but keeps a saved value', () => {
    const all = ['Spring', 'LPSY', 'BOS'];
    expect(triggersForStrategy('Order Block', all)).toEqual(['BOS']);
    expect(triggersForStrategy('Wyckoff', all)).toEqual(['Spring', 'LPSY', 'BOS']);
    expect(triggersForStrategy('Order Block', all, 'Spring')).toEqual(['BOS', 'Spring']);
  });
});

describe('canMoveStopToBreakeven', () => {
  it('true for a trade with a risk-side stop', () => {
    expect(canMoveStopToBreakeven({ direction: 'long', entryPrice: 100, stopLoss: 95 })).toBe(true);
    expect(canMoveStopToBreakeven({ direction: 'short', entryPrice: 100, stopLoss: 105 })).toBe(true);
  });
  it('false once the stop is at entry', () => {
    expect(canMoveStopToBreakeven({ direction: 'long', entryPrice: 100, stopLoss: 100, originalStopLoss: 95 })).toBe(false);
  });
  it('true for a trailed stop that still has an original risk stop', () => {
    expect(canMoveStopToBreakeven({ direction: 'long', entryPrice: 100, stopLoss: 102, originalStopLoss: 95 })).toBe(true);
  });
  it('false without any defined risk', () => {
    expect(canMoveStopToBreakeven({ direction: 'long', entryPrice: 100, stopLoss: 0 })).toBe(false);
    expect(canMoveStopToBreakeven({ direction: 'long', entryPrice: 0, stopLoss: 95 })).toBe(false);
  });
});

describe('ticket summary', () => {
  it('riskBudgetCheck: % of balance, flagged past a percent limit', () => {
    const settings = { riskType: 'percent', riskValue: 1, currentBalance: 10000 };
    expect(riskBudgetCheck(50, settings)).toMatchObject({ severity: 'info', exceeds: false, limitLabel: '1%', message: 'סיכון 0.5% מהתיק' });
    expect(riskBudgetCheck(150, settings)).toMatchObject({ severity: 'warning', exceeds: true });
    expect(riskBudgetCheck(250, settings).severity).toBe('critical');
    expect(riskBudgetCheck(250, settings).percent).toBeCloseTo(2.5, 10);
  });
  it('riskBudgetCheck: fixed-$ limit without a balance, null when nothing to say', () => {
    expect(riskBudgetCheck(120, { riskType: 'fixed', riskValue: 100 })).toMatchObject({ severity: 'warning', percent: null, limitLabel: '$100' });
    expect(riskBudgetCheck(201, { riskType: 'fixed', riskValue: 100 }).severity).toBe('critical');
    expect(riskBudgetCheck(80, { riskType: 'fixed', riskValue: 100 })).toBeNull();
    expect(riskBudgetCheck(0, { riskType: 'percent', riskValue: 1, currentBalance: 1000 })).toBeNull();
    expect(riskBudgetCheck('', undefined)).toBeNull();
  });
  it('riskBudgetCheck: a blank opening balance is a hint, not a percent of P&L', () => {
    const r = riskBudgetCheck(50, { riskType: 'percent', riskValue: 1, currentBalance: 0, balanceKnown: false });
    expect(r.missingBalance).toBe(true);
    expect(r.percent).toBeNull();
    expect(r.message).toMatch(/יתרה התחלתית/);
  });
  it('riskSizedNotional ignores a stop on the wrong side', () => {
    expect(riskSizedNotional('long', 100, 95, 50)).toBeCloseTo(1000, 6);
    expect(riskSizedNotional('long', 100, 110, 50)).toBeNull();
    expect(riskSizedNotional('short', 100, 90, 50)).toBeNull();
    expect(riskSizedNotional('short', 100, 110, 50)).toBeCloseTo(500, 6);
  });
  it('entryPriceProblem distinguishes empty, negative and zero', () => {
    expect(entryPriceProblem('')).toMatch(/להזין/);
    expect(entryPriceProblem('-3')).toMatch(/שלילי/);
    expect(entryPriceProblem('0')).toMatch(/גדול מ-0/);
    expect(entryPriceProblem('100.5')).toBeNull();
  });
  it('riskToStop and stopDistancePct', () => {
    expect(riskToStop({ entry: 100, stop: 95, units: 4 })).toBe(20);
    // ES: 10 points × $50 × 2 contracts
    expect(riskToStop({ entry: 5000, stop: 4990, units: 2, pointValue: 50 })).toBe(1000);
    // XAUUSD: 10 points × $100 × 0.1 lot
    expect(riskToStop({ entry: 4020, stop: 4030, units: 0.1, pointValue: 100 })).toBeCloseTo(100, 6);
    expect(riskToStop({ entry: 100, stop: 0, units: 4 })).toBe(0);
    expect(stopDistancePct(100, 95)).toBeCloseTo(5, 10);
    expect(stopDistancePct(100, '')).toBeNull();
  });
  it('rMultiple is signed by direction', () => {
    expect(rMultiple('long', 100, 95, 110)).toBeCloseTo(2, 10);
    expect(rMultiple('long', 100, 95, 95)).toBeCloseTo(-1, 10);
    expect(rMultiple('short', 100, 105, 90)).toBeCloseTo(2, 10);
    expect(rMultiple('long', 100, 100, 110)).toBeNull();
    // The owner's INJ example: long 7.715, stop 7.652, out at 7.65 → just past −1R
    expect(rMultiple('long', 7.715, 7.652, 7.65)).toBeCloseTo(-1.0317, 3);
  });
  it('plannedRewardRisk: TP1 and the blended target', () => {
    const base = { direction: 'long', entry: 100, stop: 95 };
    // Equal blend of 110 and 120 → 115 → 3R
    expect(plannedRewardRisk({ ...base, targets: [{ price: 110 }, { price: 120 }] })).toEqual({ tp1: 2, blended: 3 });
    // 25% at 110, the other 75% at 120 → 117.5 → 3.5R
    const r = plannedRewardRisk({ ...base, targets: [{ price: 110, weight: 25 }, { price: 120 }] });
    expect(r.blended).toBeCloseTo(3.5, 10);
    expect(plannedRewardRisk({ ...base, targets: [] })).toEqual({ tp1: null, blended: null });
    expect(plannedRewardRisk({ ...base, stop: 0, targets: [{ price: 110 }] })).toEqual({ tp1: null, blended: null });
  });
});

describe('closeDateWithoutExitPrice', () => {
  it('requires an exit price when a close date is set', () => {
    expect(closeDateWithoutExitPrice({ exitDate: new Date(), pricedExit: false })).toBe('כדי לשמור תאריך סגירה צריך מחיר יציאה');
  });
  it('allows a close date that has an exit price', () => {
    expect(closeDateWithoutExitPrice({ exitDate: new Date(), pricedExit: true })).toBeNull();
  });
  it('ignores an empty close date and imported closes that have no exit price', () => {
    expect(closeDateWithoutExitPrice({ exitDate: null, pricedExit: false })).toBeNull();
    expect(closeDateWithoutExitPrice({ exitDate: new Date(), pricedExit: false, keepsImportedClose: true })).toBeNull();
  });
});

describe('isSelectableTradeTime', () => {
  const now = new Date(2026, 9, 9, 14, 30);
  it('blocks a later hour today', () => {
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 15, 0), { now })).toBe(false);
  });
  it('allows earlier hours today and past days', () => {
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 14, 15), { now })).toBe(true);
    expect(isSelectableTradeTime(new Date(2026, 9, 8, 23, 45), { now })).toBe(true);
  });
  it('blocks an exit before the entry', () => {
    const min = new Date(2026, 9, 9, 10, 0);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 9, 45), { now, min })).toBe(false);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 10, 0), { now, min })).toBe(true);
  });
  it('treats the same minute as the entry as selectable', () => {
    const min = new Date(2026, 9, 9, 10, 0, 40);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 10, 0, 0), { now, min })).toBe(true);
    expect(isOnOrAfterMinute(min, new Date(2026, 9, 9, 10, 0, 5))).toBe(true);
    expect(isOnOrAfterMinute(min, new Date(2026, 9, 9, 9, 59, 50))).toBe(false);
  });
  it('allows any non-future time on a day after the entry', () => {
    const min = new Date(2026, 9, 8, 18, 0);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 9, 0), { now, min })).toBe(true);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 15, 0), { now, min })).toBe(false);
    expect(startOfLocalDay(min).getDate()).toBe(8);
    expect(isAfterMinute(new Date(2026, 9, 9, 14, 31), now)).toBe(true);
    expect(isAfterMinute(now, now)).toBe(false);
  });
  it('rejects invalid input', () => {
    expect(isSelectableTradeTime(null, { now })).toBe(false);
    expect(isSelectableTradeTime(new Date('x'), { now })).toBe(false);
  });
  it('injects the off-grid minute so the same minute as entry stays pickable', () => {
    const entry = new Date(2026, 9, 9, 14, 32, 40);
    const clock = new Date(2026, 9, 9, 14, 32, 55);
    const times = exitPickerInjectTimes(clock, entry, clock);
    expect(times).toHaveLength(1);
    expect(times[0].getHours()).toBe(14);
    expect(times[0].getMinutes()).toBe(32);
    expect(isSelectableTradeTime(times[0], { now: clock, min: entry })).toBe(true);
    // 15-minute neighbours are the ones the picker used to leave as the only choices.
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 14, 30), { now: clock, min: entry })).toBe(false);
    expect(isSelectableTradeTime(new Date(2026, 9, 9, 14, 45), { now: clock, min: entry })).toBe(false);
    expect(exitPickerInjectTimes(new Date(2026, 9, 10, 9, 0), entry, clock)).toEqual([]);
  });
});

describe('partial exit default datetime', () => {
  const entry = new Date(2026, 9, 26, 22, 7);
  const close = new Date(2026, 9, 26, 22, 9);

  it('uses the close, and the entry when there is no close', () => {
    const fromClose = partialExitDefaultDate(close, entry);
    expect(fromClose.getTime()).toBe(close.getTime());
    expect(fromClose).not.toBe(close);
    expect(partialExitDefaultDate(null, entry).getTime()).toBe(entry.getTime());
    expect(partialExitDefaultDate(null, null)).toBeNull();
  });

  it('seeds an empty row on the close and follows a later close', () => {
    const seeded = syncPartialExitDates([{ date: null, dateEdited: false }], close, entry);
    expect(seeded[0].date.getTime()).toBe(close.getTime());
    expect(seeded[0].dateEdited).toBeFalsy();
    expect(isOnOrAfterMinute(entry, seeded[0].date)).toBe(true);
    const later = new Date(2026, 9, 26, 22, 20);
    const moved = syncPartialExitDates(seeded, later, entry);
    expect(moved[0].date.getTime()).toBe(later.getTime());
    expect(moved[0].date).not.toBe(later);
  });

  it('does not move a time the user edited, or a row already on the default', () => {
    const custom = new Date(2026, 9, 26, 22, 15);
    const edited = [{ date: custom, dateEdited: true }];
    expect(syncPartialExitDates(edited, close, entry)).toBe(edited);
    const aligned = [{ date: close, dateEdited: false }];
    expect(syncPartialExitDates(aligned, close, entry)).toBe(aligned);
  });

  it('falls back to the entry when the close is cleared', () => {
    const rows = [{ date: new Date(close.getTime()), dateEdited: false }];
    const next = syncPartialExitDates(rows, null, entry);
    expect(next[0].date.getTime()).toBe(entry.getTime());
  });

  it('treats midnight of the entry day as before the entry', () => {
    const midnight = new Date(2026, 9, 26, 0, 0);
    expect(isOnOrAfterMinute(entry, midnight)).toBe(false);
    expect(isOnOrAfterMinute(entry, partialExitDefaultDate(close, entry))).toBe(true);
  });

  it('injects the close minute so the partial-exit list is not stuck at 00:00', () => {
    const times = exitPickerInjectTimes(close, entry, close, close);
    expect(times.map((t) => `${t.getHours()}:${t.getMinutes()}`)).toEqual(['22:7', '22:9']);
  });
});

describe('dropAutoCloseDate', () => {
  const close = new Date(2026, 11, 8, 10, 0);

  it('clears a close date the form filled on its own', () => {
    const next = dropAutoCloseDate({ exitDate: close, exitDateEdited: false, additionalExits: [] });
    expect(next.exitDate).toBeNull();
  });
  it('keeps a close date the trader picked', () => {
    const form = { exitDate: close, exitDateEdited: true, additionalExits: [] };
    expect(dropAutoCloseDate(form)).toBe(form);
  });
  it('keeps the close date while a priced partial exit still needs it', () => {
    const form = { exitDate: close, additionalExits: [{ price: '2660', contracts: '0.05' }] };
    expect(dropAutoCloseDate(form)).toBe(form);
  });
  it('leaves a form with no close date alone, and survives junk exits', () => {
    const empty = { exitDate: null, additionalExits: [] };
    expect(dropAutoCloseDate(empty)).toBe(empty);
    expect(dropAutoCloseDate({ exitDate: close, additionalExits: 'oops' }).exitDate).toBeNull();
    expect(dropAutoCloseDate(undefined)).toBeUndefined();
  });
});
