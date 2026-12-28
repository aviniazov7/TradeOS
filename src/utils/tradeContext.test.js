import { describe, expect, it } from 'vitest';
import {
  CONTEXT_LABELS, MAX_CONTEXT_LENGTH, cleanContext, contextItems, readContext,
} from './tradeContext';

// A trade from before the context fields: it has none of the three.
const OLD_TRADE = { id: 't1', pair: 'EURUSD', direction: 'long', strategy: 'Pullback', session: 'London', netPnl: 12 };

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

describe('contextItems', () => {
  it('names the answers a trade has, and is empty without any', () => {
    expect(contextItems(OLD_TRADE)).toEqual([]);
    expect(contextItems({ ...OLD_TRADE, directionBias: 'Neutral', marketRegime: 'Trending' })).toEqual([
      { label: CONTEXT_LABELS.marketRegime, value: 'Trending' },
      { label: CONTEXT_LABELS.directionBias, value: 'Neutral' },
    ]);
  });
});
