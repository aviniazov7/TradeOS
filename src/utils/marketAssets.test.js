import { describe, expect, it } from 'vitest';
import {
  CAPITAL_MARKETS_STRIP,
  COMMODITIES,
  FOREX,
  INDICES,
  MARKET_CLASSES,
  MOVER_STOCKS,
  SECTORS,
  YIELD_CURVE,
  formatQuotePrice,
  isMarketClass,
  quoteChange,
  splitMovers,
  symbolsOf,
  yieldSpread,
} from './marketAssets';
import { parseStockSymbols } from '../../worker/stockQuotes';

describe('marketAssets lists', () => {
  it('offers the six asset classes, "all" first', () => {
    expect(MARKET_CLASSES.map((c) => c.key)).toEqual(['all', 'crypto', 'stocks', 'commodities', 'bonds', 'forex']);
    expect(isMarketClass('bonds')).toBe(true);
    expect(isMarketClass('nft')).toBe(false);
    expect(isMarketClass(undefined)).toBe(false);
  });

  it('uses only symbols the Worker quote route accepts', () => {
    const all = symbolsOf(INDICES, COMMODITIES, YIELD_CURVE, FOREX, SECTORS, MOVER_STOCKS);
    expect(parseStockSymbols(all.join(',')).length).toBe(Math.min(all.length, 40));
    for (const symbol of all) expect(parseStockSymbols(symbol)).toEqual([symbol]);
    // Every view fits in one 40-symbol request except stocks (41), which the hook chunks.
    expect(symbolsOf(INDICES, SECTORS, MOVER_STOCKS).length).toBe(41);
  });

  it('builds the strip from the four groups the owner picked, with no gaps', () => {
    expect(CAPITAL_MARKETS_STRIP.map((g) => g.key)).toEqual(['indices', 'commodities', 'bonds', 'forex']);
    for (const group of CAPITAL_MARKETS_STRIP) {
      expect(group.items.length).toBeGreaterThan(0);
      for (const item of group.items) expect(item?.symbol).toBeTruthy();
    }
  });

  it('keeps the yield curve in maturity order', () => {
    expect(YIELD_CURVE.map((y) => y.symbol)).toEqual(['^IRX', '2YY=F', '^FVX', '^TNX', '^TYX']);
  });

  it('dedupes symbols and accepts plain strings', () => {
    expect(symbolsOf(['A', 'B'], [{ symbol: 'B' }, { symbol: 'C' }])).toEqual(['A', 'B', 'C']);
  });
});

describe('formatQuotePrice', () => {
  const gold = COMMODITIES.find((c) => c.symbol === 'GC=F');
  const tenYear = YIELD_CURVE.find((y) => y.symbol === '^TNX');
  const shekel = FOREX.find((f) => f.symbol === 'ILS=X');
  const spx = INDICES.find((x) => x.symbol === '^GSPC');

  it('formats each kind', () => {
    expect(formatQuotePrice(gold, 2345.6)).toBe('$2,345.60');
    expect(formatQuotePrice(tenYear, 4.2)).toBe('4.200%');
    expect(formatQuotePrice(shekel, 3.71234)).toBe('3.7123');
    expect(formatQuotePrice(spx, 5123.456)).toBe('5,123.46');
  });

  it('shows a dash when there is no price', () => {
    expect(formatQuotePrice(gold, undefined)).toBe('—');
    expect(formatQuotePrice(gold, Number.NaN)).toBe('—');
  });
});

describe('quoteChange', () => {
  const tenYear = YIELD_CURVE.find((y) => y.symbol === '^TNX');
  const spx = INDICES.find((x) => x.symbol === '^GSPC');

  it('measures yields in basis points', () => {
    expect(quoteChange(tenYear, { price: 4.25, prevClose: 4.2 })).toEqual({ value: expect.closeTo(5, 6), text: '+5.0 bp' });
    expect(quoteChange(tenYear, { price: 4.1, prevClose: 4.2 }).text).toBe('-10.0 bp');
  });

  it('measures everything else in percent', () => {
    expect(quoteChange(spx, { price: 101, prevClose: 100 })).toEqual({ value: expect.closeTo(1, 6), text: '+1.00%' });
    expect(quoteChange(spx, { price: 98, prevClose: 100 }).text).toBe('-2.00%');
  });

  it('shows a move that rounds to zero as flat, without a sign', () => {
    // 4.8200 -> 4.8198 is -0.02 bp: it used to print "-0.0 bp" in red.
    expect(quoteChange(tenYear, { price: 4.8198, prevClose: 4.82 })).toEqual({ value: 0, text: '0.0 bp' });
    expect(quoteChange(tenYear, { price: 4.8202, prevClose: 4.82 })).toEqual({ value: 0, text: '0.0 bp' });
    expect(quoteChange(tenYear, { price: 4.82, prevClose: 4.82 })).toEqual({ value: 0, text: '0.0 bp' });
    expect(quoteChange(spx, { price: 99.999, prevClose: 100 })).toEqual({ value: 0, text: '0.00%' });
    // Just above the rounding edge keeps its sign.
    expect(quoteChange(tenYear, { price: 4.8194, prevClose: 4.82 }).text).toBe('-0.1 bp');
  });

  it('returns null when the quote is incomplete', () => {
    expect(quoteChange(spx, undefined)).toBeNull();
    expect(quoteChange(spx, { price: 100 })).toBeNull();
    expect(quoteChange(spx, { price: 100, prevClose: 0 })).toBeNull();
  });
});

describe('yieldSpread', () => {
  it('is positive on a normal curve and negative when inverted', () => {
    expect(yieldSpread({ '^TNX': { price: 4.5 }, '2YY=F': { price: 4.0 } }, '^TNX', '2YY=F')).toBe(50);
    expect(yieldSpread({ '^TNX': { price: 4.0 }, '^IRX': { price: 5.25 } }, '^TNX', '^IRX')).toBe(-125);
  });

  it('is null when a leg is missing', () => {
    expect(yieldSpread({ '^TNX': { price: 4.5 } }, '^TNX', '2YY=F')).toBeNull();
  });
});

describe('splitMovers', () => {
  const names = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].map((symbol) => ({ symbol, kind: 'price', decimals: 2 }));
  const quotes = {
    AAA: { price: 105, prevClose: 100 },
    BBB: { price: 102, prevClose: 100 },
    CCC: { price: 99, prevClose: 100 },
    DDD: { price: 90, prevClose: 100 },
    // EEE has no quote
  };

  it('ranks gainers and losers without overlap', () => {
    const { gainers, losers } = splitMovers(names, quotes);
    expect(gainers.map((r) => r.instrument.symbol)).toEqual(['AAA', 'BBB']);
    expect(losers.map((r) => r.instrument.symbol)).toEqual(['DDD', 'CCC']);
  });

  it('respects the limit', () => {
    const { gainers, losers } = splitMovers(names, quotes, 1);
    expect(gainers).toHaveLength(1);
    expect(losers).toHaveLength(1);
  });
});
