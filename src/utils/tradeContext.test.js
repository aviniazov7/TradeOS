import { describe, expect, it } from 'vitest';
import {
  CONTEXT_LABELS, DIRECTION_BIASES, EMPTY_CONTEXT, MARKET_REGIMES, MAX_CONTEXT_LENGTH, SETUP_TYPES,
  cleanContext, contextItems, contextToSave, readContext,
} from './tradeContext';
import { backtestTradeSnapshot } from './backtestForm';

// A trade from before the context fields: it has none of the three.
const OLD_TRADE = { id: 't1', pair: 'EURUSD', direction: 'long', strategy: 'Pullback', session: 'London', netPnl: 12 };

describe('the choices', () => {
  it('offers the four market regimes', () => {
    expect(MARKET_REGIMES).toEqual(['Trending', 'Range', 'High Volatility', 'Low Volatility']);
  });

  it('belongs to no single method, and every choice fits in the field', () => {
    const all = [...MARKET_REGIMES, ...DIRECTION_BIASES, ...SETUP_TYPES];
    expect(all.filter((name) => cleanContext(name) !== name)).toEqual([]);
    expect(SETUP_TYPES.join(' ')).not.toMatch(/wyckoff|spring|utad|order block|smc|ict/i);
  });
});

describe('readContext', () => {
  it('finds nothing on an old trade and does not guess', () => {
    expect(readContext(OLD_TRADE)).toEqual({ marketRegime: '', setupType: '', directionBias: '' });
    expect(readContext(null)).toEqual(EMPTY_CONTEXT);
    expect(readContext(undefined)).toEqual(EMPTY_CONTEXT);
  });

  it('reads one short line and nothing that is not text', () => {
    expect(cleanContext('  Mean \n  Reversion ')).toBe('Mean Reversion');
    for (const junk of [null, undefined, 7, true, ['Range'], { name: 'Range' }]) expect(cleanContext(junk)).toBe('');
    const long = cleanContext(`${'a'.repeat(MAX_CONTEXT_LENGTH - 1)} tail`);
    expect(long).toBe('a'.repeat(MAX_CONTEXT_LENGTH - 1));
    expect(cleanContext(long)).toBe(long);
  });
});

describe('contextToSave', () => {
  it('adds nothing to an old trade that is opened and saved', () => {
    expect(contextToSave({ ...OLD_TRADE, ...readContext(OLD_TRADE) }, OLD_TRADE)).toEqual({});
  });

  it('adds nothing to a new trade that was saved without an answer', () => {
    expect(contextToSave({ ...EMPTY_CONTEXT }, undefined)).toEqual({});
    expect(contextToSave({ ...EMPTY_CONTEXT, marketRegime: '   ' }, null)).toEqual({});
  });

  it('writes only the answers that were given', () => {
    expect(contextToSave({ marketRegime: 'Range', setupType: '', directionBias: 'Bearish' }, null))
      .toEqual({ marketRegime: 'Range', directionBias: 'Bearish' });
  });

  it('writes an empty value for an answer that was cleared, and only for it', () => {
    const trade = { ...OLD_TRADE, marketRegime: 'Range', setupType: 'Reversal' };
    expect(contextToSave({ ...readContext(trade), marketRegime: '' }, trade)).toEqual({ marketRegime: '', setupType: 'Reversal' });
  });
});

describe('contextItems', () => {
  it('names the answers a trade has, and is empty without any', () => {
    expect(contextItems(OLD_TRADE)).toEqual([]);
    expect(contextItems({ ...OLD_TRADE, directionBias: 'Neutral', marketRegime: 'Trending' })).toEqual([
      { label: CONTEXT_LABELS.marketRegime, value: 'Trending' },
      { label: CONTEXT_LABELS.directionBias, value: 'Neutral' },
    ]);
  });
});

describe('backtest form', () => {
  it('counts a changed answer as an unsaved change', () => {
    const form = { pair: 'EURUSD', ...EMPTY_CONTEXT };
    for (const key of Object.keys(EMPTY_CONTEXT)) {
      expect(backtestTradeSnapshot({ ...form, [key]: 'Range' })).not.toEqual(backtestTradeSnapshot(form));
    }
    expect(backtestTradeSnapshot({ pair: 'EURUSD' })).toEqual(backtestTradeSnapshot(form));
  });
});
