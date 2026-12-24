import { describe, expect, it } from 'vitest';
import { dayKeyLabel, fitDomain, ltrTick, zeroTicks } from './chartTicks';

describe('zeroTicks', () => {
  it('always has zero as a tick, and no band on a side the line never reaches', () => {
    expect(zeroTicks([120, 4600, 6300])).toEqual({ domain: [0, 8000], ticks: [0, 2000, 4000, 6000, 8000] });
    expect(zeroTicks([-90, -10])).toEqual({ domain: [-100, 0], ticks: [-100, -75, -50, -25, 0] });
    expect(zeroTicks([-900, 2100])).toEqual({ domain: [-1000, 3000], ticks: [-1000, 0, 1000, 2000, 3000] });
  });

  it('does not add a step above a value that is already a round tick', () => {
    expect(zeroTicks([0, 4000]).ticks).toEqual([0, 1000, 2000, 3000, 4000]);
  });

  it('keeps small numbers readable and survives a flat or empty line', () => {
    expect(zeroTicks([0.02, 0.4]).ticks).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    expect(zeroTicks([0, 0]).ticks[0]).toBe(0);
    expect(zeroTicks([NaN]).domain[1]).toBeGreaterThan(0);
  });
});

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
