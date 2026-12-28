import { describe, expect, it } from 'vitest';
import {
  CONTEXT_LABELS, MAX_CONTEXT_LENGTH, SETUP_TYPES, cleanContext, contextItems, readContext, setupTypeToSave,
} from './tradeContext';

// A trade from before the context fields: it has none of the three.
const OLD_TRADE = { id: 't1', pair: 'EURUSD', direction: 'long', strategy: 'Pullback', session: 'London', netPnl: 12 };

describe('the setup types on offer', () => {
  it('belong to no single method, and each fits in the field', () => {
    expect(SETUP_TYPES.filter((name) => cleanContext(name) !== name)).toEqual([]);
    expect(SETUP_TYPES.join(' ')).not.toMatch(/wyckoff|spring|utad|order block|smc|ict/i);
  });
});

describe('readContext', () => {
  it('finds nothing on an old trade and does not guess', () => {
    for (const trade of [OLD_TRADE, null, undefined]) expect(readContext(trade)).toEqual({ marketRegime: '', setupType: '', directionBias: '' });
  });

  it('reads one short line and nothing that is not text', () => {
    expect(cleanContext('  Mean \n  Reversion ')).toBe('Mean Reversion');
    for (const junk of [null, undefined, 7, true, ['Range'], { name: 'Range' }]) expect(cleanContext(junk)).toBe('');
    const long = cleanContext(`${'a'.repeat(MAX_CONTEXT_LENGTH - 1)} tail`);
    expect(long).toBe('a'.repeat(MAX_CONTEXT_LENGTH - 1));
    expect(cleanContext(long)).toBe(long);
  });
});

describe('setupTypeToSave', () => {
  it('adds nothing to a trade that was saved without one', () => {
    expect(setupTypeToSave({ setupType: '' }, OLD_TRADE)).toEqual({});
    expect(setupTypeToSave({ setupType: '   ' }, null)).toEqual({});
    expect(setupTypeToSave({}, undefined)).toEqual({});
  });

  it('writes the one that was chosen, and an empty value for one that was cleared', () => {
    expect(setupTypeToSave({ setupType: ' Reversal ' }, null)).toEqual({ setupType: 'Reversal' });
    expect(setupTypeToSave({ setupType: '' }, { ...OLD_TRADE, setupType: 'Reversal' })).toEqual({ setupType: '' });
  });

  it('does not write the regime and the bias, so an edit cannot erase them', () => {
    const trade = { ...OLD_TRADE, marketRegime: 'Range', setupType: 'Reversal', directionBias: 'Bearish' };
    expect(setupTypeToSave({ setupType: 'News' }, trade)).toEqual({ setupType: 'News' });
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
