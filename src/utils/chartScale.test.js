import { describe, expect, it } from 'vitest';
import { priceRange, priceTicks, roundPrices, spreadLabels } from './chartScale';

const CANDLES = [{ h: 105, l: 100 }, { h: 110, l: 103 }];

describe('what a chart shows', () => {
  it('fits the candles and makes room for the lines of the trade', () => {
    expect(priceRange(CANDLES)).toEqual({ from: 100, to: 110 });
    expect(priceRange(CANDLES, { lines: [97, 125] })).toEqual({ from: 97, to: 125 });
  });

  it('does not flatten the candles for something far away', () => {
    expect(priceRange(CANDLES, { lines: [20, 400] })).toEqual({ from: 100, to: 110 });
    // An indicator gets less room than a line of the trade.
    expect(priceRange(CANDLES, { values: [97, 125] })).toEqual({ from: 97, to: 110 });
  });

  it('has no range without candles', () => {
    expect(priceRange([])).toBeNull();
  });
});

describe('labels', () => {
  it('stay where they are when they do not touch', () => {
    expect(spreadLabels([10, 80, 40], 19)).toEqual([10, 80, 40]);
  });

  it('move apart around where they wanted to be, in the same order', () => {
    expect(spreadLabels([50, 50], 20)).toEqual([40, 60]);
    const out = spreadLabels([104, 100, 102, 300], 20);
    expect(out).toEqual([122, 82, 102, 300]);
  });

  it('do not end on a neighbour after moving', () => {
    const out = spreadLabels([100, 101, 125], 20).sort((a, b) => a - b);
    for (let i = 1; i < out.length; i += 1) expect(out[i] - out[i - 1]).toBeGreaterThanOrEqual(20 - 1e-9);
  });
});

describe('prices on the axis', () => {
  it('are round and inside the range', () => {
    expect(priceTicks(60210, 60940)).toEqual([60400, 60600, 60800]);
    expect(priceTicks(1.0812, 1.0838).every((p) => p >= 1.0812 && p <= 1.0838)).toBe(true);
    expect(priceTicks(5, 5)).toEqual([]);
  });

  it('are bold where they are rounder than the ones around them', () => {
    expect(roundPrices([48800, 49000, 49200, 49400, 49600, 49800, 50000, 50200])).toEqual([49000, 50000]);
    expect(roundPrices([1.081, 1.082, 1.083, 1.09, 1.091, 1.1])).toEqual([1.09, 1.1]);
    // A step of five or of two and a half has its round numbers further apart.
    expect(roundPrices([3990, 3995, 4000, 4005, 4010])).toEqual([4000]);
    expect(roundPrices([97.5, 100, 102.5, 105, 107.5, 110])).toEqual([100, 110]);
    // From the top down too, the way an axis may hand them over.
    expect(roundPrices([50200, 50000, 49800])).toEqual([50000]);
  });

  it('are all the same when there is nothing to compare them with', () => {
    expect(roundPrices([])).toEqual([]);
    expect(roundPrices([49000])).toEqual([]);
    expect(roundPrices([49000, 49000])).toEqual([]);
  });
});
