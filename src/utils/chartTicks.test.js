import { describe, expect, it } from 'vitest';
import { dayKeyLabel, fitDomain, ltrTick } from './chartTicks';

describe('fitDomain', () => {
  it('fits a balance curve instead of starting at 0', () => {
    const [lo, hi] = fitDomain([10120, 9800, 12800]);
    expect(lo).toBeGreaterThanOrEqual(9000);
    expect(lo).toBeLessThanOrEqual(9800);
    expect(hi).toBeGreaterThanOrEqual(12800);
    expect(hi).toBeLessThanOrEqual(14000);
  });

  it('handles a P&L curve that goes negative', () => {
    const [lo, hi] = fitDomain([-300, 120, 450]);
    expect(lo).toBeLessThanOrEqual(-300);
    expect(hi).toBeGreaterThanOrEqual(450);
  });

  it('pads a flat line and ignores non-numbers', () => {
    const [lo, hi] = fitDomain([500, 500, NaN]);
    expect(lo).toBeLessThan(500);
    expect(hi).toBeGreaterThan(500);
    expect(fitDomain([])).toEqual(['auto', 'auto']);
  });
});

describe('dayKeyLabel', () => {
  it('writes dd/mm, with the year when asked', () => {
    expect(dayKeyLabel('2026-12-09')).toBe('09/12');
    expect(dayKeyLabel('2026-12-09', true)).toBe('09/12/26');
    expect(dayKeyLabel('bad')).toBe('bad');
  });
});

describe('ltrTick', () => {
  it('prefixes an LRM so a negative tick keeps its sign on the left', () => {
    expect(ltrTick(-250)).toBe('‎-250');
  });
});
