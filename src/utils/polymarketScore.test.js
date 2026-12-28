import { describe, expect, it } from 'vitest';
import { fmtPct, fmtUsd } from './polymarketScore';
import { LRM } from './formatters';

describe('fmtUsd', () => {
  it('keeps the minus before the dollar sign in the RTL page', () => {
    expect(fmtUsd(-9000)).toBe(`${LRM}-$9.0K`);
    expect(fmtUsd(-420)).toBe(`${LRM}-$420`);
    expect(fmtUsd(-2_500_000)).toBe(`${LRM}-$2.50M`);
  });

  it('starts a gain the same way, so an amount and a percent keep their order', () => {
    expect(fmtUsd(500)).toBe(`${LRM}$500`);
    expect(fmtUsd(0)).toBe(`${LRM}$0`);
    expect(fmtUsd(undefined)).toBe(`${LRM}$0`);
    expect(fmtPct(12).startsWith(LRM)).toBe(true);
  });
});
