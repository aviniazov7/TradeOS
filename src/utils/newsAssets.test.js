import { describe, expect, it } from 'vitest';
import {
  NEWS_ASSET_KEYS,
  SOURCE_ASSET,
  classifyNewsAssets,
  cleanNewsAssets,
  isNewsAsset,
  newsAssetLabel,
  newsViewFromParams,
} from './newsAssets';

describe('classifyNewsAssets', () => {
  it('keeps a crypto outlet crypto-only, even when it mentions the Fed', () => {
    expect(classifyNewsAssets('Bitcoin slips as the Fed weighs a rate hike', SOURCE_ASSET.CRYPTO)).toEqual(['crypto']);
  });

  it('tags general market headlines by keyword, with every matching class', () => {
    expect(classifyNewsAssets('Gold prices inch higher as investors await Fed decision')).toEqual(['commodities', 'bonds']);
    expect(classifyNewsAssets('Dollar clings near 21-month peak before Fed reckoning')).toEqual(['bonds', 'forex']);
    expect(classifyNewsAssets('Coinbase shares jump after bitcoin ETF inflows')).toEqual(['crypto', 'stocks']);
    expect(classifyNewsAssets('U.S. yields edge higher ahead of Treasury auction')).toEqual(['bonds']);
    expect(classifyNewsAssets('Nvidia earnings beat estimates')).toEqual(['stocks']);
  });

  it('does not read "European" as the euro', () => {
    expect(classifyNewsAssets('European shares rise as banking stocks gain')).toEqual(['stocks']);
  });

  it('always counts a commodities or forex desk for its own class', () => {
    expect(classifyNewsAssets('Morning Bid: Screws tighten', SOURCE_ASSET.COMMODITIES)).toEqual(['commodities']);
    expect(classifyNewsAssets('Euro yields hold near 4-month lows', SOURCE_ASSET.FOREX)).toEqual(['bonds', 'forex']);
  });

  it('falls back to stocks for a market outlet and to rates for the economy desk', () => {
    expect(classifyNewsAssets('Company names a new chief executive')).toEqual(['stocks']);
    expect(classifyNewsAssets('US House tees up vote to avert shutdown', SOURCE_ASSET.ECONOMY)).toEqual(['bonds']);
  });

  it('copes with empty input', () => {
    expect(classifyNewsAssets('', SOURCE_ASSET.MARKETS)).toEqual(['stocks']);
    expect(classifyNewsAssets(undefined)).toEqual(['stocks']);
  });
});

describe('asset helpers', () => {
  it('keeps only known tags, in canonical order', () => {
    expect(cleanNewsAssets(['forex', 'nope', 'crypto', 'forex'])).toEqual(['crypto', 'forex']);
    expect(cleanNewsAssets('crypto')).toEqual([]);
    expect(cleanNewsAssets(null)).toEqual([]);
  });

  it('labels every asset in Hebrew and rejects unknown keys', () => {
    for (const key of NEWS_ASSET_KEYS) expect(newsAssetLabel(key)).toMatch(/[֐-׿]/);
    expect(newsAssetLabel('all')).toBe('');
    expect(isNewsAsset('bonds')).toBe(true);
    expect(isNewsAsset('toString')).toBe(false);
    expect(isNewsAsset(null)).toBe(false);
  });
});

describe('newsViewFromParams', () => {
  const view = (query) => newsViewFromParams(new URLSearchParams(query));

  it('opens the whole-market feed by default and the calendar on ?tab=calendar', () => {
    expect(view('')).toEqual({ tab: 'news', asset: 'all' });
    expect(view('tab=calendar')).toEqual({ tab: 'calendar', asset: 'all' });
  });

  it('reads the asset filter, ignoring unknown values', () => {
    expect(view('asset=commodities')).toEqual({ tab: 'news', asset: 'commodities' });
    expect(view('asset=gold')).toEqual({ tab: 'news', asset: 'all' });
  });

  it('turns the old ?tab=crypto / ?tab=stocks links into a filtered feed', () => {
    expect(view('tab=crypto')).toEqual({ tab: 'news', asset: 'crypto' });
    expect(view('tab=stocks')).toEqual({ tab: 'news', asset: 'stocks' });
    expect(view('tab=stocks&asset=forex')).toEqual({ tab: 'news', asset: 'forex' });
  });
});
