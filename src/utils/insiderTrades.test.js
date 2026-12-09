import { describe, expect, it } from 'vitest';
import {
  FLOW_VIEWS,
  clusterBuys,
  filterTrades,
  formatDay,
  formatUsdShort,
  insiderRole,
  isFlowView,
  summarizeTrades,
} from './insiderTrades';

const T = [
  { id: '1', side: 'buy', ticker: 'AAA', insider: 'A', value: 2_000_000 },
  { id: '2', side: 'buy', ticker: 'AAA', insider: 'B', value: 150_000 },
  { id: '3', side: 'sell', ticker: 'BBB', insider: 'C', value: 500_000 },
  { id: '4', side: 'buy', ticker: 'CCC', insider: 'D', value: 50_000 },
  { id: '5', side: 'buy', ticker: 'AAA', insider: 'A', value: 10_000 },
];

describe('insiderTrades helpers', () => {
  it('offers all / stocks / crypto views', () => {
    expect(FLOW_VIEWS.map((v) => v.key)).toEqual(['all', 'stocks', 'crypto']);
    expect(isFlowView('stocks')).toBe(true);
    expect(isFlowView('bonds')).toBe(false);
  });

  it('names the insider role in Hebrew', () => {
    expect(insiderRole({ officer: true, title: 'Chief Executive Officer' })).toBe('מנכ"ל');
    expect(insiderRole({ officer: true, title: 'EVP & CFO', director: true })).toBe('סמנכ"ל כספים');
    expect(insiderRole({ officer: true, title: 'SVP Sales' })).toBe('נושא משרה');
    expect(insiderRole({ director: true })).toBe('דירקטור');
    expect(insiderRole({ tenPercent: true })).toBe('בעל 10% ומעלה');
    expect(insiderRole({})).toBe('בעל עניין');
  });

  it('filters by side and minimum value', () => {
    expect(filterTrades(T, { side: 'buy', min: 100_000 }).map((t) => t.id)).toEqual(['1', '2']);
    expect(filterTrades(T, { side: 'sell' }).map((t) => t.id)).toEqual(['3']);
    expect(filterTrades(null)).toEqual([]);
  });

  it('sums buys and sells', () => {
    expect(summarizeTrades(T)).toEqual({ buyValue: 2_210_000, buyCount: 4, sellValue: 500_000, sellCount: 1 });
  });

  it('finds stocks bought by two or more different insiders', () => {
    expect(clusterBuys(T)).toEqual([{ ticker: 'AAA', company: undefined, insiders: 2, value: 2_160_000 }]);
  });

  it('formats money and dates', () => {
    expect(formatUsdShort(10_967_625)).toBe('$10.97M');
    expect(formatUsdShort(243_368)).toBe('$243K');
    expect(formatUsdShort(1.2e9)).toBe('$1.20B');
    expect(formatUsdShort(999)).toBe('$999');
    expect(formatDay('2026-12-08')).toBe('08/12/2026');
    expect(formatDay(null)).toBe('—');
  });
});
