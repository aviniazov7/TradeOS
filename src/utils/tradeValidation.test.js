import { describe, expect, it } from 'vitest';
import { inspectApiTradePatch, prepareApiTrade, storedTradeInput } from './tradeValidation';

const base = {
  journalId: 'journal-1',
  pair: 'BTCUSDT',
  direction: 'long',
  entryPrice: 100,
  quantity: 1,
  stopLoss: 90,
};

describe('prepareApiTrade', () => {
  it('accepts a crypto trade and defaults the fields the rules require', () => {
    const out = prepareApiTrade(base);
    expect(out.ok).toBe(true);
    expect(out.trade).toMatchObject({
      journalId: 'journal-1',
      fees: 0,
      leverage: 1,
      status: 'open',
      assetClass: 'crypto',
      source: 'manual',
      originalStopLoss: 90,
      exitPrice: 0,
    });
  });

  it('rejects the shapes firestore.rules would reject', () => {
    expect(prepareApiTrade({ ...base, journalId: '' }).error).toMatch(/journalId/);
    expect(prepareApiTrade({ ...base, entryPrice: 0 }).error).toMatch(/entryPrice/);
    expect(prepareApiTrade({ ...base, quantity: -1 }).error).toMatch(/quantity/);
    expect(prepareApiTrade({ ...base, stopLoss: -1 }).error).toMatch(/stopLoss/);
    expect(prepareApiTrade({ ...base, fees: -1 }).error).toMatch(/fees/);
    expect(prepareApiTrade({ ...base, direction: 'up' }).error).toMatch(/direction/);
    expect(prepareApiTrade({ ...base, pair: '' }).error).toMatch(/pair/);
    expect(prepareApiTrade({ ...base, pair: 'X'.repeat(31) }).error).toMatch(/pair/);
    expect(prepareApiTrade({ ...base, leverage: 201 }).error).toMatch(/leverage/);
    expect(prepareApiTrade({ ...base, leverage: 0 }).error).toMatch(/leverage/);
    expect(prepareApiTrade({ ...base, status: 'cancelled' }).error).toMatch(/status/);
    expect(prepareApiTrade({
      ...base,
      assetClass: 'futures_cme',
      contract: { contracts: 1, pointValue: 0, tickSize: 0.25 },
    }).error).toMatch(/contract/);
    expect(prepareApiTrade({
      ...base,
      tradingViewUrls: ['http://tradingview.com/chart'],
    }).error).toMatch(/tradingview/i);
  });

  it('coerces numeric strings and closes a trade that has an exit', () => {
    const out = prepareApiTrade({ ...base, entryPrice: '100', quantity: '2', exitPrice: 110, fees: '0.5' });
    expect(out.ok).toBe(true);
    expect(out.trade.entryPrice).toBe(100);
    expect(out.trade.quantity).toBe(2);
    expect(out.trade.fees).toBe(0.5);
    expect(out.trade.status).toBe('closed');
  });

  it('makes the total from a commission and a swap', () => {
    expect(prepareApiTrade({ ...base, commission: 0.7, swap: '2' }).trade)
      .toMatchObject({ commission: 0.7, swap: 2, fees: 2.7 });
    // One part is enough, and a total that says something else gives way.
    expect(prepareApiTrade({ ...base, commission: 0.7, fees: 9 }).trade)
      .toMatchObject({ commission: 0.7, swap: 0, fees: 0.7 });
    // Paid to the trader: the total stops at 0, where the rules want it.
    expect(prepareApiTrade({ ...base, commission: 0.7, swap: -2 }).trade)
      .toMatchObject({ commission: 0.7, swap: -2, fees: 0 });
    expect(prepareApiTrade({ ...base, swap: 'free' }).error).toMatch(/swap/);
  });

  it('leaves a trade with only a total as it was', () => {
    for (const extra of [{}, { commission: null, swap: '' }]) {
      const { trade } = prepareApiTrade({ ...base, fees: 3, ...extra });
      expect(trade.fees).toBe(3);
      expect(trade).not.toHaveProperty('commission');
      expect(trade).not.toHaveProperty('swap');
    }
  });

  it('carries a stored commission and swap into a patch only while they are the total', () => {
    const stored = { ...base, commission: 0.7, swap: 2, fees: 2.7 };
    expect(storedTradeInput(stored, { notes: 'x' })).toMatchObject({ commission: 0.7, swap: 2 });
    expect(storedTradeInput(stored, { swap: 1 })).toMatchObject({ commission: 0.7 });
    expect(storedTradeInput(stored, { fees: 1 })).not.toHaveProperty('commission');
    // A sync wrote a new total over them.
    expect(storedTradeInput({ ...stored, fees: 8 }, { notes: 'x' })).not.toHaveProperty('swap');
  });

  it('drops unknown fields so callers cannot set derived pnl', () => {
    const out = prepareApiTrade({ ...base, pnl: 9999, netPnl: 9999, role: 'admin' });
    expect(out.ok).toBe(true);
    expect(out.trade.pnl).toBeUndefined();
    expect(out.trade.role).toBeUndefined();
    expect(out.trade.custom).toBeUndefined();
    expect(inspectApiTradePatch({ pnl: 1 }).ok).toBe(false);
  });

  it('accepts custom answers that match the defined fields and rejects the rest', () => {
    const customFields = [
      { id: 'f1', name: 'סשן', type: 'select', options: ['לונדון', 'ניו יורק'] },
      { id: 'f2', name: 'ציון', type: 'number' },
    ];
    const rejected = prepareApiTrade({ ...base, custom: { f1: 'secret' } });
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toMatch(/custom\.f1/);
    expect(prepareApiTrade({ ...base, custom: { f9: 'x' } }, { customFields }).ok).toBe(false);
    expect(prepareApiTrade({ ...base, custom: { f1: 'אסיה' } }, { customFields }).error).toMatch(/options/);
    const out = prepareApiTrade({ ...base, custom: { f1: 'לונדון', f2: '2', extra: true } }, { customFields });
    expect(out.ok).toBe(false);
    const ok = prepareApiTrade({ ...base, custom: { f1: 'לונדון', f2: '2' } }, { customFields });
    expect(ok.ok).toBe(true);
    expect(ok.trade.custom).toEqual({ f1: 'לונדון', f2: 2 });
    expect(prepareApiTrade({ ...base, custom: {} }, { customFields }).trade.custom).toBeNull();
    expect(inspectApiTradePatch({ custom: { f1: 'לונדון' } }).ok).toBe(true);
    const kept = prepareApiTrade(
      { ...base, custom: { f1: 'אסיה', f2: 2 } },
      { customFields, previousCustom: { f1: 'אסיה' }, customSent: true },
    );
    expect(kept.trade.custom).toEqual({ f1: 'אסיה', f2: 2 });
  });

  it('stores mistakes as an array from a string, a comma-separated string, an array, or null', () => {
    expect(prepareApiTrade({ ...base, mistakes: 'early_exit' }).trade.mistakes).toEqual(['early_exit']);
    expect(prepareApiTrade({ ...base, mistakes: ' early_exit, moved_sl\nearly_exit ' }).trade.mistakes).toEqual([
      'early_exit',
      'moved_sl',
    ]);
    expect(prepareApiTrade({ ...base, mistakes: [' moved_sl ', 'fomo_entry', 'moved_sl'] }).trade.mistakes).toEqual([
      'moved_sl',
      'fomo_entry',
    ]);
    expect(prepareApiTrade({ ...base, mistakes: null }).trade.mistakes).toEqual([]);
    expect(prepareApiTrade({ ...base, mistakes: '' }).trade.mistakes).toEqual([]);
    expect(prepareApiTrade(base).trade.mistakes).toBeUndefined();
    expect(prepareApiTrade({ ...base, mistakes: { key: 'moved_sl' } }).error).toMatch(/mistakes/);
    expect(prepareApiTrade({ ...base, mistakes: ['early_exit', 1] }).error).toMatch(/string/);
  });

  it('ignores pnlFromExchange from a public API client', () => {
    const out = prepareApiTrade({ ...base, exitPrice: 110, pnlFromExchange: -999 });
    expect(out.ok).toBe(true);
    expect(out.trade.pnlFromExchange).toBeUndefined();
    expect(prepareApiTrade({ ...base, pnlFromExchange: 'nope' }).ok).toBe(true);
  });
});
