import { describe, expect, it } from 'vitest';
import {
  parseAltcoinSeasonIndex, changeOverDays, computeAltSeasonIndex, fetchAltSeasonSeries,
  ALT_SEASON_UNIVERSE, ALT_SEASON_BTC, SPARK_BATCH,
} from './altcoinSeason';

// Synthetic daily series: `days` closes ending at END, moving linearly from
// `from` to `to`.
const DAY = 86400;
const END = 1_797_379_200; // 2026-12-16 00:00 UTC
function series(from, to, days = 180) {
  const timestamp = [];
  const close = [];
  for (let i = 0; i < days; i += 1) {
    timestamp.push(END - (days - 1 - i) * DAY);
    close.push(from + ((to - from) * i) / (days - 1));
  }
  return { timestamp, close };
}
// A series whose last 90 days go from `base` to `last`.
function ninety(base, last) {
  const s = series(base, last, 91);
  return s;
}

describe('parseAltcoinSeasonIndex', () => {
  it('reads the latest value from the escaped page payload', () => {
    const html = 'prefix \\"90\\":{\\"2026-10-01\\":\\"40\\",\\"2026-10-29\\":\\"62\\"},\\"other\\":1';
    expect(parseAltcoinSeasonIndex(html)).toBe(62);
  });

  it('reads a raw JSON object and rejects a value outside 0-100', () => {
    expect(parseAltcoinSeasonIndex('"90":{"2026-01-01":"15"},"x"')).toBe(15);
    expect(parseAltcoinSeasonIndex('"90":{"2026-01-01":"140"},"x"')).toBeNull();
    expect(parseAltcoinSeasonIndex('<html></html>')).toBeNull();
  });
});

describe('changeOverDays', () => {
  it('measures the change from the close 90 days before the last one', () => {
    expect(changeOverDays(ninety(100, 150))).toBeCloseTo(50, 6);
    expect(changeOverDays(ninety(200, 100))).toBeCloseTo(-50, 6);
  });

  it('uses the last close on or before the start of the window', () => {
    const s = series(100, 280, 181); // +1 a day
    // 90 days before the last close (280) the close was 190.
    expect(changeOverDays(s)).toBeCloseTo((280 / 190 - 1) * 100, 6);
  });

  it('skips missing closes at the ends instead of reading them as zero', () => {
    const s = ninety(100, 150);
    s.close[s.close.length - 1] = null;
    s.close[0] = null;
    s.timestamp.unshift(s.timestamp[0] - DAY);
    s.close.unshift(100);
    expect(changeOverDays(s)).not.toBeNull();
    expect(changeOverDays(s)).toBeGreaterThan(0);
  });

  it('returns null when the history is shorter than the window', () => {
    expect(changeOverDays(series(100, 150, 60))).toBeNull();
    expect(changeOverDays({ timestamp: [END], close: [1] })).toBeNull();
    expect(changeOverDays(undefined)).toBeNull();
  });

  it('returns null when the start of the window is a long gap', () => {
    const s = ninety(100, 150);
    // Only the last 10 days and one close 120 days back.
    const keep = s.timestamp.map((t, i) => i >= s.timestamp.length - 10);
    const gap = {
      timestamp: [END - 120 * DAY, ...s.timestamp.filter((_, i) => keep[i])],
      close: [100, ...s.close.filter((_, i) => keep[i])],
    };
    expect(changeOverDays(gap)).toBeNull();
  });
});

describe('computeAltSeasonIndex', () => {
  const universe = Array.from({ length: 40 }, (_, i) => `ALT${i}-USD`);

  it('is the share of coins that beat BTC over 90 days', () => {
    const data = { [ALT_SEASON_BTC]: ninety(100, 110) }; // BTC +10%
    universe.forEach((sym, i) => { data[sym] = ninety(100, i < 30 ? 130 : 90); }); // 30 of 40 beat it
    expect(computeAltSeasonIndex(data, { universe })).toEqual({ value: 75, coins: 40, outperforming: 30, btcChangePct: 10 });
  });

  it('counts a coin that fell less than BTC as beating it', () => {
    const data = { [ALT_SEASON_BTC]: ninety(100, 50) }; // BTC -50%
    universe.forEach((sym) => { data[sym] = ninety(100, 70); }); // -30%
    expect(computeAltSeasonIndex(data, { universe }).value).toBe(100);
  });

  it('leaves coins without history out of the count', () => {
    const data = { [ALT_SEASON_BTC]: ninety(100, 100) };
    universe.forEach((sym, i) => { data[sym] = i < 8 ? series(1, 2, 20) : ninety(100, i % 2 ? 120 : 80); });
    const out = computeAltSeasonIndex(data, { universe });
    expect(out.coins).toBe(32);
    expect(out.value).toBe(50);
  });

  it('returns null without BTC or with too few coins', () => {
    const data = {};
    universe.forEach((sym) => { data[sym] = ninety(100, 120); });
    expect(computeAltSeasonIndex(data, { universe })).toBeNull();
    data[ALT_SEASON_BTC] = ninety(100, 100);
    expect(computeAltSeasonIndex(data, { universe: universe.slice(0, 29) })).toBeNull();
    expect(computeAltSeasonIndex(data, { universe: universe.slice(0, 30) }).value).toBe(100);
  });
});

describe('the Yahoo universe', () => {
  it('has 51 distinct coins, without BTC and without stablecoins', () => {
    expect(new Set(ALT_SEASON_UNIVERSE).size).toBe(ALT_SEASON_UNIVERSE.length);
    expect(ALT_SEASON_UNIVERSE).toHaveLength(51);
    expect(ALT_SEASON_UNIVERSE).not.toContain(ALT_SEASON_BTC);
    for (const stable of ['USDT', 'USDC', 'DAI', 'USDE', 'FDUSD', 'PAXG', 'WBTC', 'STETH']) {
      expect(ALT_SEASON_UNIVERSE.some((s) => s.startsWith(`${stable}-`))).toBe(false);
    }
  });

  it('uses the numbered tickers where the plain one is another coin', () => {
    for (const [plain, real] of [['TON-USD', 'TON11419-USD'], ['ARB-USD', 'ARB11841-USD'], ['JUP-USD', 'JUP29210-USD']]) {
      expect(ALT_SEASON_UNIVERSE).not.toContain(plain);
      expect(ALT_SEASON_UNIVERSE).toContain(real);
    }
  });
});

describe('fetchAltSeasonSeries', () => {
  it('asks Yahoo spark in batches of 20 and merges the results', async () => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      const syms = decodeURIComponent(new URL(url).searchParams.get('symbols')).split(',');
      return new Response(JSON.stringify(Object.fromEntries(syms.map((s) => [s, ninety(1, 2)]))));
    };
    const out = await fetchAltSeasonSeries(fetchImpl);
    expect(urls).toHaveLength(Math.ceil((ALT_SEASON_UNIVERSE.length + 1) / SPARK_BATCH));
    for (const u of urls) {
      expect(u.startsWith('https://query1.finance.yahoo.com/v8/finance/spark?')).toBe(true);
      expect(new URL(u).searchParams.get('symbols').split(',').length).toBeLessThanOrEqual(SPARK_BATCH);
      expect(new URL(u).searchParams.get('range')).toBe('6mo');
    }
    expect(Object.keys(out)).toHaveLength(ALT_SEASON_UNIVERSE.length + 1);
    expect(out[ALT_SEASON_BTC]).toBeTruthy();
  });

  it('keeps the other batches when one fails, and ignores symbols it did not ask for', async () => {
    let n = 0;
    const fetchImpl = async (url) => {
      n += 1;
      if (n === 2) return new Response('busy', { status: 429 });
      const syms = decodeURIComponent(new URL(url).searchParams.get('symbols')).split(',');
      return new Response(JSON.stringify({ ...Object.fromEntries(syms.map((s) => [s, ninety(1, 2)])), 'EVIL-USD': {} }));
    };
    const out = await fetchAltSeasonSeries(fetchImpl);
    expect(Object.keys(out)).toHaveLength(ALT_SEASON_UNIVERSE.length + 1 - SPARK_BATCH);
    expect(out['EVIL-USD']).toBeUndefined();
  });
});

