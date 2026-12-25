import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TF_MS, marketOpen } from './replayMarket';
import { createTradeFeed } from './tradeFeed';
import { tradeMarket } from './tradeChart';

const utc = (text) => Date.parse(`${text}Z`);
const MIN = 60000;
const HOUR = 60 * MIN;
const NOW = utc('2026-12-23T12:07');

const coin = tradeMarket({ pair: 'BTCUSDT', assetClass: 'crypto', entryPrice: 1 });
const gold = tradeMarket({ pair: 'XAUUSD', assetClass: 'futures_cme', contract: { symbol: 'XAUUSD', kind: 'cfd' }, entryPrice: 1 });
const euro = tradeMarket({ pair: 'EURUSD', assetClass: 'futures_cme', contract: { symbol: 'EURUSD', kind: 'cfd' }, entryPrice: 1 });

let clock;
/** A price that goes up a point a minute, from 1000 at the beginning of December. */
const priceAt = (ms) => 1000 + (ms - utc('2026-12-01T00:00')) / MIN / 100;
/** A source with a candle for every `tf` in which the market traded, the forming one too. */
function source({ kind = 'crypto', since = 0 } = {}) {
  return vi.fn(async ({ tf, from, to }) => {
    const step = TF_MS[tf];
    const out = [];
    for (let t = Math.floor(from / step) * step; t < Math.min(to, clock); t += step) {
      if (t < since || t + step <= from || !marketOpen(t, kind)) continue;
      const end = Math.min(t + step, clock);
      out.push({ t, o: priceAt(t), h: priceAt(end), l: priceAt(t), c: priceAt(end), v: 1 });
    }
    return out;
  });
}
const feedOf = (market, fetchRange, index = 0) => createTradeFeed({ market, source: market.sources[index], fetchRange, windowMs: (_source, tf) => 1000 * TF_MS[tf], now: () => clock, sleep: async () => {} });
const times = (list) => list.map((c) => new Date(c.t).toISOString().slice(5, 16));

describe('the prices around a trade', () => {
  beforeEach(() => { clock = NOW; });
  afterEach(() => { vi.restoreAllMocks(); });

  it('are loaded with some candles before it and after it', async () => {
    const feed = feedOf(coin, source());
    await feed.open('15m', { from: utc('2026-12-20T10:07'), to: utc('2026-12-20T12:01'), before: 3, after: 2 });
    expect(times(feed.candles('15m'))).toEqual(['12-20T09:15', '12-20T09:30', '12-20T09:45', '12-20T10:00', '12-20T10:15', '12-20T10:30', '12-20T10:45', '12-20T11:00', '12-20T11:15', '12-20T11:30', '12-20T11:45', '12-20T12:00', '12-20T12:15', '12-20T12:30']);
    expect(feed.candles('15m', utc('2026-12-20T12:15'))).toHaveLength(2);
    expect(feed.candles('1H')).toEqual([]);
    expect(feed.following()).toBeNull();
  });

  it('go on to both sides when the user gets there, without a hole', async () => {
    const fetchRange = source({ since: utc('2026-12-18T00:00') });
    const feed = feedOf(coin, fetchRange);
    await feed.open('15m', { from: utc('2026-12-20T10:07'), to: utc('2026-12-20T12:01'), before: 3, after: 2 });
    const first = feed.candles('15m')[0].t;
    const older = await feed.loadOlder('15m', first);
    // Three hundred, or all there is since the coin was listed.
    expect(older.candles).toHaveLength(229);
    expect(older.candles.at(-1).t).toBe(first - 15 * MIN);
    expect(await feed.loadOlder('15m', older.candles[0].t)).toEqual({ candles: [], more: false });

    const last = feed.candles('15m').at(-1).t;
    const newer = await feed.loadNewer('15m', last);
    expect(newer.candles[0].t).toBe(last + 15 * MIN);
    // To the last one that has closed.
    expect(newer.more).toBe(false);
    expect(times(newer.candles).at(-1)).toBe('12-23T11:45');
    const all = feed.candles('15m');
    expect(all.every((c, i) => !i || c.t - all[i - 1].t === 15 * MIN)).toBe(true);
    expect(await feed.loadNewer('15m', all.at(-1).t)).toEqual({ candles: [], more: false });
  });

  it('are asked for over a weekend, until there are enough', async () => {
    const feed = feedOf(euro, source({ kind: 'forex' }));
    // Monday, an hour after the market opened.
    const monday = utc('2026-12-20T23:00');
    await feed.open('1H', { from: monday, to: monday + HOUR, before: 5, after: 2 });
    const list = feed.candles('1H');
    expect(list.filter((c) => c.t < monday).length).toBeGreaterThanOrEqual(5);
    // Friday's last hour and Sunday's first one are beside each other.
    expect(times(list)).toEqual(expect.arrayContaining(['12-18T21:00', '12-20T22:00']));
    expect(times(list)).not.toContain('12-19T12:00');
  });

  it('of gold at an exchange stop where a broker stops', async () => {
    const feed = feedOf(gold, source()); // it trades around the clock
    await feed.open('1H', { from: utc('2026-12-18T18:00'), to: utc('2026-12-21T02:00'), before: 1, after: 1 });
    // Friday 17:00 in New York to Sunday 18:00.
    expect(times(feed.candles('1H'))).toEqual(['12-18T17:00', '12-18T18:00', '12-18T19:00', '12-18T20:00', '12-18T21:00', '12-20T23:00', '12-21T00:00', '12-21T01:00', '12-21T02:00', '12-21T03:00']);
  });

  it('are built from hours when the source has no such candles', async () => {
    const fetchRange = source({ kind: 'metal' });
    const feed = feedOf(gold, fetchRange);
    await feed.open('4H', { from: utc('2026-12-16T13:07'), to: utc('2026-12-16T20:00'), before: 2, after: 1 });
    expect(new Set(fetchRange.mock.calls.map(([q]) => q.tf))).toEqual(new Set(['1H']));
    // A day of gold opens at 18:00 in New York.
    expect(times(feed.candles('4H'))).toEqual(['12-16T03:00', '12-16T07:00', '12-16T11:00', '12-16T15:00', '12-16T19:00', '12-16T23:00']);
  });
});

describe('the present, for an open trade', () => {
  beforeEach(() => { clock = NOW; });
  const live = { from: utc('2026-12-23T09:00'), to: NOW, before: 4, after: 0, live: true };

  it('has the candle that is forming, and tells when it moves', async () => {
    const feed = feedOf(coin, source());
    const told = vi.fn();
    feed.onChange(told);
    await feed.open('15m', live);
    expect(times(feed.candles('15m')).slice(-2)).toEqual(['12-23T11:45', '12-23T12:00']);
    expect(feed.state()).toEqual({ decimals: 2, price: priceAt(NOW), clock: NOW });
    expect(feed.following()).toBe('15m');

    told.mockClear();
    feed.push({ t: utc('2026-12-23T12:00'), o: 1330, h: 1340, l: 1329, c: 1338, v: 5 }, '15m');
    expect(feed.candles('15m').at(-1)).toMatchObject({ h: 1340, c: 1338 });
    expect(feed.state().price).toBe(1338);
    expect(told).toHaveBeenCalledTimes(1);
    // The next one begins, and the one before it stays as it closed.
    feed.push({ t: utc('2026-12-23T12:15'), o: 1338, h: 1339, l: 1337, c: 1337, v: 1 }, '15m');
    expect(feed.candles('15m').slice(-2).map((c) => c.c)).toEqual([1338, 1337]);
    // A candle of another timeframe is not for this chart.
    feed.push({ t: utc('2026-12-23T12:00'), o: 1, h: 1, l: 1, c: 1 }, '1H');
    expect(feed.state().price).toBe(1337);
  });

  it('catches up on what it missed', async () => {
    const fetchRange = source();
    const feed = feedOf(coin, fetchRange);
    await feed.open('15m', live);
    fetchRange.mockClear();
    clock = NOW + 50 * MIN; // the laptop slept
    await feed.refresh();
    expect(times(feed.candles('15m')).slice(-5)).toEqual(['12-23T11:45', '12-23T12:00', '12-23T12:15', '12-23T12:30', '12-23T12:45']);
    expect(feed.candles('15m').at(-1).c).toBe(priceAt(clock));
    // From the one before the last: the candle of 12:00 closed in the meantime.
    expect(fetchRange).toHaveBeenCalledTimes(1);
    expect(feed.candles('15m').at(-4).c).toBe(priceAt(utc('2026-12-23T12:15')));
  });

  it('is built from hours in a day of gold', async () => {
    const feed = feedOf(gold, source({ kind: 'metal' }));
    await feed.open('1D', { ...live, from: utc('2026-12-21T12:00') });
    expect(feed.following()).toBe('1H');
    const today = feed.candles('1D').at(-1);
    expect(times([today])).toEqual(['12-22T23:00']);
    expect(today).toMatchObject({ o: Number(priceAt(today.t).toFixed(8)), c: priceAt(NOW) });
    feed.push({ t: utc('2026-12-23T12:00'), o: 1320, h: 1400, l: 1319, c: 1390 }, '1H');
    expect(feed.candles('1D').at(-1)).toMatchObject({ h: 1400, c: 1390 });
    // The exchange goes on over Christmas Eve's night off. The broker does not.
    feed.push({ t: utc('2026-12-23T22:00'), o: 1, h: 1, l: 1, c: 1 }, '1H');
    expect(feed.state().price).toBe(1390);
  });

  it('shows the past also when the last candles do not come', async () => {
    const real = source();
    const feed = feedOf(coin, vi.fn(async (request) => { if (request.to >= NOW) throw new Error('down'); return real(request); }));
    await feed.open('15m', live).catch(() => {});
    // The window that reaches now is the one that failed: nothing to show, and it is said.
    expect(feed.candles('15m')).toEqual([]);
    let fails = 0;
    const later = feedOf(coin, vi.fn(async (request) => { if (request.from > utc('2026-12-23T11:00') && fails < 1) { fails += 1; throw new Error('down'); } return real(request); }));
    await later.open('15m', live);
    expect(times(later.candles('15m')).at(-1)).toBe('12-23T11:15');
    await later.refresh();
    expect(times(later.candles('15m')).at(-1)).toBe('12-23T12:00');
  });

  it('leaves the old timeframe when another one is opened', async () => {
    const feed = feedOf(coin, source());
    await feed.open('15m', live);
    await feed.open('1H', live);
    expect(feed.following()).toBe('1H');
    feed.push({ t: utc('2026-12-23T12:00'), o: 1, h: 1, l: 1, c: 1 }, '15m');
    expect(feed.candles('1H').at(-1).c).toBe(priceAt(NOW));
  });
});

describe('a future in place of the spot price', () => {
  beforeEach(() => { clock = NOW; });

  it('is moved onto the trade, by the finest candles there are', async () => {
    const fetchRange = source({ kind: 'metal' });
    const feed = feedOf(gold, fetchRange, 1);
    const at = utc('2026-12-16T13:07');
    await feed.open('1H', { from: at, to: at + 5 * HOUR, before: 3, after: 3 });
    const before = feed.candles('1H')[0].o;
    await feed.align([{ at, price: priceAt(at) - 14 }], '1H');
    expect(fetchRange.mock.calls.at(-1)[0].tf).toBe('1m');
    expect(feed.candles('1H')[0].o - before).toBeCloseTo(-14, 1);
    // Written with the decimals of the symbol.
    expect(feed.candles('1H').every((c) => Number(c.c.toFixed(2)) === c.c)).toBe(true);
  });

  it('stays when the source is the instrument itself', async () => {
    const feed = feedOf(euro, source({ kind: 'forex' }));
    const at = utc('2026-12-16T13:07');
    await feed.open('1H', { from: at, to: at + 5 * HOUR, before: 3, after: 3 });
    const before = feed.candles('1H');
    await feed.align([{ at, price: priceAt(at) - 14 }], '1H');
    expect(feed.candles('1H')).toEqual(before);
  });
});
