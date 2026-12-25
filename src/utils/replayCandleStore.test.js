import { describe, expect, it, vi } from 'vitest';
import { createCandleStore } from './replayCandleStore';
import { TF_MS, aggregateCandles, bucketEnd, bucketStart, resolveReplayMarket } from './replayMarket';

const utc = (text) => Date.parse(`${text}Z`);
const NOW = utc('2026-12-22T10:00');
const windowMs = (_source, tf) => 1000 * TF_MS[tf];

/** A repeatable random walk of 1m candles (or `step`), closed on weekends for non-crypto. */
function walk(from, to, kind, step = TF_MS['1m']) {
  let x = 7;
  const rand = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const out = [];
  let price = 1000;
  for (let t = from; t < to; t += step) {
    const move = () => Math.round((rand() - 0.5) * 20) / 10;
    const o = price;
    const c = Number((o + move()).toFixed(1));
    const h = Number((Math.max(o, c) + rand()).toFixed(1));
    const l = Number((Math.min(o, c) - rand()).toFixed(1));
    price = c;
    const day = new Date(t).getUTCDay();
    if (kind !== 'crypto' && (day === 6 || (day === 0 && new Date(t).getUTCHours() < 23))) continue;
    out.push({ t, o, h, l, c, v: 1 });
  }
  return out;
}

/**
 * Serves any timeframe out of one minute series, the way an exchange would.
 * Yahoo's own days are off: a forex day closes where it opened.
 */
function exchange(minutes, kind, source) {
  const cache = new Map();
  const off = (c) => ({ ...c, h: c.h + 50, c: c.o });
  return vi.fn(async ({ tf, from, to }) => {
    if (!cache.has(tf)) cache.set(tf, aggregateCandles(minutes, tf, kind).map((c) => (source.id === 'worker' && tf === '1D' ? off(c) : c)));
    return cache.get(tf).filter((c) => c.t >= from && c.t < to);
  });
}

function setup(symbol, sourceIndex, from, to) {
  const market = resolveReplayMarket(symbol);
  const source = market.sources[sourceIndex];
  const minutes = walk(from, to, market.kind);
  const fetchRange = exchange(minutes, market.kind, source);
  const store = createCandleStore({ market, source, fetchRange, windowMs, now: () => NOW, sleep: async () => {} });
  return { market, minutes, fetchRange, store };
}

describe('what a replay may show at one moment', () => {
  it.each([
    ['BTCUSDT', 0, ['1W', '1D', '4H', '1H', '30m', '15m', '5m']],
    ['XAUUSD', 0, ['1W', '1D', '4H', '2H', '1H', '30m', '5m']],
    ['XAUUSD', 1, ['1W', '1D', '4H', '30m', '5m']],
    ['EURUSD', 0, ['1W', '1D', '4H', '1H']],
  ])('%s from source %i never holds a price from after the clock', async (symbol, sourceIndex, timeframes) => {
    const from = utc('2026-11-01T00:00');
    const { market, minutes, store } = setup(symbol, sourceIndex, from, utc('2026-11-25T00:00'));
    // Odd moments: mid-candle on every higher timeframe, over a weekend, on a day's open.
    for (const text of ['2026-11-18T13:35', '2026-11-16T00:05', '2026-11-20T22:00', '2026-11-17T23:00', '2026-11-19T04:10']) {
      const clock = utc(text);
      const seen = minutes.filter((c) => c.t < clock);
      for (const tf of timeframes) {
        await store.ensureVisible(tf, '5m', clock, 60);
        const shown = store.visible(tf, '5m', clock, clock - 8 * TF_MS['1D']);
        const expected = aggregateCandles(seen, tf, market.kind);
        // Exactly what a chart of the past alone would have drawn, candle by candle.
        expect(shown.length).toBeGreaterThan(1);
        expect(shown).toEqual(expected.slice(-shown.length));
        for (let i = 1; i < shown.length; i += 1) expect(shown[i].t).toBeGreaterThan(shown[i - 1].t);
      }
    }
  });

  it('holds back a ready-made daily candle until its own day is over', async () => {
    const market = resolveReplayMarket('EURUSD');
    // The hours begin on 24/12/2024. The days before that are ready-made, and
    // Yahoo stamps them at London midnight: 19:00 New York, two hours after the
    // market's day closed.
    const daily = [{ t: utc('2024-12-23T00:00'), o: 1, h: 2, l: 0.5, c: 1.5 }, { t: utc('2024-12-24T00:00'), o: 1.5, h: 9, l: 1, c: 2 }];
    const hours = [{ t: utc('2024-12-24T10:00'), o: 1.5, h: 1.6, l: 1.4, c: 1.55 }, { t: utc('2024-12-24T22:00'), o: 1.5, h: 1.7, l: 1.4, c: 1.55 }];
    const fetchRange = async ({ tf }) => (tf === '1D' ? daily : hours);
    const store = createCandleStore({ market, source: market.sources[0], fetchRange, windowMs, now: () => NOW });
    const clock = utc('2024-12-24T23:00'); // the 24th has closed here, but not in the feed
    await store.ensureVisible('1D', '1H', clock, 5);
    expect(store.visible('1D', '1H', clock).map((c) => c.h)).toEqual([2, 1.6, 1.7]);
    // With nothing finer than days on screen, a day is over when the clock says so.
    expect(store.visible('1D', '1D', utc('2024-12-24T22:00')).map((c) => c.h)).toEqual([2, 9]);
  });

  it('holds back an hour that runs from half past, as Yahoo sends them on a short day', async () => {
    const market = resolveReplayMarket('XAUUSD');
    const [two, half, three] = ['2026-11-27T14:00', '2026-11-27T14:30', '2026-11-27T15:00'].map(utc);
    const hours = [{ t: half, o: 1, h: 9, l: 1, c: 8 }];
    const halves = [{ t: two, o: 1, h: 2, l: 1, c: 2 }, { t: half, o: 2, h: 3, l: 2, c: 3 }, { t: three, o: 3, h: 9, l: 3, c: 8 }];
    const store = createCandleStore({ market, source: market.sources[0], fetchRange: async ({ tf }) => (tf === '1H' ? hours : halves), windowMs, now: () => NOW });
    await store.ensureVisible('1H', '30m', three, 5);
    expect(store.visible('1H', '30m', three)).toEqual([{ t: two, o: 1, h: 3, l: 1, c: 3 }]);
  });

  it('shows whole candles where two requests meet, and where the loaded history starts', async () => {
    for (const symbol of ['XAUUSD', 'EURUSD', 'AAPL']) {
      const market = resolveReplayMarket(symbol);
      const halves = walk(utc('2026-03-01T00:00'), utc('2026-11-25T00:00'), market.kind, TF_MS['30m']);
      // Asked from the middle of a candle, this feed answers with the rest of it.
      const fetchRange = async ({ tf, from, to }) => aggregateCandles(halves.filter((c) => c.t >= from && c.t < to), tf, market.kind);
      const store = createCandleStore({ market, source: market.sources[0], fetchRange, windowMs: (_source, tf) => 10 * TF_MS[tf], now: () => NOW });
      const clock = bucketStart(utc('2026-11-19T17:10'), '1H', market.kind);
      const seen = halves.filter((c) => c.t < clock);
      for (const tf of ['1W', '1D', '4H', '1H']) {
        await store.ensureVisible(tf, '1H', clock, 25);
        const shown = store.visible(tf, '1H', clock, store.loadedFrom(tf, '1H', clock));
        expect(shown.length, `${symbol} ${tf}`).toBeGreaterThan(17);
        expect(shown, `${symbol} ${tf}`).toEqual(aggregateCandles(seen, tf, market.kind).slice(-shown.length));
      }
    }
  });
});

describe('loading', () => {
  it('asks for each window once and shares a request in flight', async () => {
    const { store, fetchRange } = setup('BTCUSDT', 0, utc('2026-11-01T00:00'), utc('2026-11-10T00:00'));
    const clock = utc('2026-11-08T12:00');
    await Promise.all([store.ensure('5m', clock - TF_MS['1D'], clock), store.ensure('5m', clock - TF_MS['1D'], clock)]);
    const calls = fetchRange.mock.calls.length;
    await store.ensure('5m', clock - TF_MS['1H'], clock);
    expect(fetchRange).toHaveBeenCalledTimes(calls);
    expect(calls).toBeLessThanOrEqual(2);
    expect(store.isLoaded('5m', clock - TF_MS['1D'], clock)).toBe(true);
  });

  it('builds days from the hours a 4H chart has already loaded', async () => {
    const { store, fetchRange } = setup('XAUUSD', 0, utc('2026-11-01T00:00'), utc('2026-11-10T00:00'));
    const clock = utc('2026-11-08T12:00');
    await Promise.all([store.ensureVisible('4H', '30m', clock, 300), store.ensureVisible('1D', '30m', clock, 40)]);
    const asked = fetchRange.mock.calls.map(([{ tf, from }]) => `${tf} ${from}`);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked.some((x) => x.startsWith('1D'))).toBe(false);
  });

  it('puts every request on the same grid, whatever the clock', async () => {
    const { store, fetchRange } = setup('BTCUSDT', 0, utc('2026-11-01T00:00'), utc('2026-11-10T00:00'));
    await store.ensure('5m', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'));
    const [{ from, to }] = fetchRange.mock.calls[0];
    expect(from % (1000 * TF_MS['5m'])).toBe(0);
    expect(to - from).toBe(1000 * TF_MS['5m']);
  });

  it('never asks for what the free history no longer has', async () => {
    const { store, fetchRange } = setup('XAUUSD', 0, utc('2026-11-01T00:00'), utc('2026-11-10T00:00'));
    await store.ensure('5m', utc('2026-10-01T00:00'), utc('2026-10-27T00:00'));
    for (const [{ from }] of fetchRange.mock.calls) expect(from).toBeGreaterThanOrEqual(utc('2026-10-25T00:00'));
  });

  it('tries again after a hiccup, and after a failure asks anew', async () => {
    const market = resolveReplayMarket('BTCUSDT');
    let left = 1;
    const fetchRange = vi.fn(async () => {
      if (left > 0) { left -= 1; throw Object.assign(new Error('down'), { code: 'network' }); }
      return [{ t: utc('2026-11-03T10:15'), o: 1, h: 1, l: 1, c: 1 }];
    });
    const store = createCandleStore({ market, source: market.sources[0], fetchRange, windowMs, now: () => NOW, sleep: async () => {} });
    await store.ensure('5m', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'));
    expect(store.get('5m')).toHaveLength(1);
    left = 99;
    await expect(store.ensure('1H', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'))).rejects.toThrow('down');
    left = 0;
    await store.ensure('1H', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'));
    expect(store.isLoaded('1H', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'))).toBe(true);
  });

  it('does not retry a symbol the exchange does not have', async () => {
    const market = resolveReplayMarket('BTCUSDT');
    const fetchRange = vi.fn(async () => { throw Object.assign(new Error('unknown'), { code: 'symbol' }); });
    const store = createCandleStore({ market, source: market.sources[0], fetchRange, windowMs, now: () => NOW, sleep: async () => {} });
    await expect(store.ensure('5m', utc('2026-11-03T10:15'), utc('2026-11-03T10:20'))).rejects.toThrow('unknown');
    expect(fetchRange).toHaveBeenCalledTimes(1);
  });

  it('leaves out the candle that is still forming right now', async () => {
    const market = resolveReplayMarket('BTCUSDT');
    const live = bucketStart(NOW - 1, '4H', 'crypto');
    const fetchRange = async () => [{ t: live - TF_MS['4H'], o: 1, h: 1, l: 1, c: 1 }, { t: live, o: 1, h: 1, l: 1, c: 1 }];
    const store = createCandleStore({ market, source: market.sources[0], fetchRange, windowMs, now: () => NOW });
    await store.ensure('4H', live, NOW);
    expect(store.get('4H').map((c) => c.t)).toEqual([live - TF_MS['4H']]);
    expect(bucketEnd(live, '4H', 'crypto')).toBeGreaterThan(NOW);
  });
});
