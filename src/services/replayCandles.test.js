import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchCandles = vi.hoisted(() => vi.fn());
vi.mock('./exchangeService', () => ({ fetchCandles }));

import { ReplayDataError, fetchReplayCandles, replayWindowMs } from './replayCandles';
import { parseCandlesQuery, pickInterval } from '../../worker/candles';
import { createCandleStore } from '../utils/replayCandleStore';
import { TF_MS, nativeTimeframes, resolveReplayMarket } from '../utils/replayMarket';

const utc = (text) => Date.parse(`${text}Z`);
const T = utc('2026-11-03T10:00');
const MIN = 60000;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

const btc = resolveReplayMarket('BTCUSDT');
const gold = resolveReplayMarket('XAUUSD');

describe('replay price sources', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: utc('2026-12-22T10:00') });
    vi.stubGlobal('fetch', vi.fn());
    fetchCandles.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('reads Bybit: newest first, text values, volume kept', async () => {
    fetch.mockResolvedValue(reply({
      retCode: 0,
      result: { list: [[String(T + 5 * MIN), '101', '103', '100', '102', '7.5', '1'], [String(T), '100', '102.5', '99.5', '101', '5', '1']] },
    }));
    const candles = await fetchReplayCandles({ source: btc.sources[0], kind: 'crypto', tf: '5m', from: T, to: T + 10 * MIN });
    expect(candles).toEqual([
      { t: T, o: 100, h: 102.5, l: 99.5, c: 101, v: 5 },
      { t: T + 5 * MIN, o: 101, h: 103, l: 100, c: 102, v: 7.5 },
    ]);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.bybit.com/v5/market/kline');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      category: 'linear', symbol: 'BTCUSDT', interval: '5', start: String(T), end: String(T + 10 * MIN - 1), limit: '1000',
    });
  });

  it('reads the Binance mirror', async () => {
    fetch.mockResolvedValue(reply([[T, '100', '102', '99', '101', '5', T + 1, '1', 9, '1', '1', '0']]));
    const candles = await fetchReplayCandles({ source: btc.sources[2], kind: 'crypto', tf: '4H', from: T - TF_MS['4H'], to: T + 1 });
    expect(candles).toEqual([{ t: T, o: 100, h: 102, l: 99, c: 101, v: 5 }]);
    expect(fetch.mock.calls[0][0]).toContain('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=4h&');
  });

  it('tells an unknown symbol from an exchange that is down', async () => {
    const get = (source) => fetchReplayCandles({ source, kind: 'crypto', tf: '5m', from: T, to: T + MIN }).catch((e) => e);
    fetch.mockResolvedValueOnce(reply({ retCode: 10001, retMsg: 'Not supported symbols' }));
    expect(await get(btc.sources[0])).toMatchObject({ name: 'ReplayDataError', code: 'symbol' });
    fetch.mockResolvedValueOnce(reply({ code: -1121 }, 400));
    expect((await get(btc.sources[2])).code).toBe('symbol');
    fetch.mockResolvedValueOnce(reply(null, 403));
    expect((await get(btc.sources[0])).code).toBe('network');
    fetch.mockResolvedValueOnce(reply(null, 429));
    expect((await get(btc.sources[0])).code).toBe('busy');
    fetch.mockRejectedValueOnce(new TypeError('blocked'));
    expect(await get(btc.sources[0])).toBeInstanceOf(ReplayDataError);
  });

  it('calls a symbol unknown only when Bybit says so', async () => {
    const said = async (retCode, retMsg) => {
      fetch.mockResolvedValueOnce(reply({ retCode, retMsg }));
      return (await fetchReplayCandles({ source: btc.sources[0], kind: 'crypto', tf: '5m', from: T, to: T + MIN }).catch((e) => e)).code;
    };
    expect(await said(10001, 'params error: The requested symbol is invalid.')).toBe('symbol');
    expect(await said(10029, 'the requested symbol is not whitelisted')).toBe('symbol');
    // Too many requests, in the three ways it says it.
    for (const code of [10006, 10018, 10429]) expect(await said(code, 'Too many visits!'), code).toBe('busy');
    // Trouble of a moment. The candles are asked for again, and nobody hears that Bitcoin is not on Bybit.
    expect(await said(10016, 'Internal error')).toBe('network');
    expect(await said(10001, 'Invalid period!')).toBe('network');
    expect(await said(10001)).toBe('network');
  });

  it('asks the Worker for gold and rounds its prices', async () => {
    fetchCandles.mockResolvedValue({ interval: 5, candles: [{ t: T, o: 4123.2001953125, h: 4125, l: 4120.5, c: 4124.7998046875 }] });
    const candles = await fetchReplayCandles({ source: gold.sources[0], kind: 'metal', decimals: 2, tf: '5m', from: T, to: T + 10 * MIN });
    // A full window: a shorter one would come back in one-minute candles.
    expect(fetchCandles).toHaveBeenCalledWith({ symbol: 'GC', asset: 'futures', from: T + 10 * MIN - replayWindowMs(gold.sources[0], '5m'), to: T + 10 * MIN });
    expect(candles).toEqual([{ t: T, o: 4123.2, h: 4125, l: 4120.5, c: 4124.8 }]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses candles of another size than it asked for', async () => {
    for (const interval of [2, 60]) {
      fetchCandles.mockResolvedValueOnce({ interval, candles: [] });
      await expect(fetchReplayCandles({ source: gold.sources[0], kind: 'metal', decimals: 2, tf: '5m', from: T, to: T + 10 * MIN })).rejects.toMatchObject({ code: 'range' });
    }
  });

  it('closes an old forex day where the next one opens', async () => {
    const { sources: [source], kind } = resolveReplayMarket('EURUSD');
    // As Yahoo sends them: each day "closes" at its own open.
    const days = [['2023-03-08', 1.0548, 1.0574, 1.0524], ['2023-03-09', 1.0590, 1.0581, 1.0538], ['2023-03-10', 1.0579, 1.0701, 1.0574], ['2023-03-13', 1.0688, 1.0737, 1.0649]]
      .map(([day, o, h, l]) => ({ t: utc(`${day}T00:00`), o, h, l, c: o }));
    fetchCandles.mockResolvedValue({ interval: 1440, candles: days });
    // The week ends here, and Monday is still asked for.
    const saturday = utc('2023-03-11T00:00');
    const week = await fetchReplayCandles({ source, kind, decimals: 5, tf: '1D', from: saturday - replayWindowMs(source, '1D'), to: saturday });
    expect(fetchCandles.mock.calls[0][0].to).toBeGreaterThanOrEqual(days[3].t);
    // Never outside the day itself: the 9th opened above its own high.
    expect(week.map((c) => [c.o, c.c])).toEqual([[1.0548, 1.0574], [1.0581, 1.0579], [1.0579, 1.0688]]);
  });

  it('drops the quotes that come after the forex week has closed', async () => {
    const { sources: [source], kind } = resolveReplayMarket('EURUSD');
    // 17:00 New York is 22:00 UTC in winter and 21:00 in summer.
    for (const [friday, sunday] of [['2026-12-18T22:00', '2026-12-20T22:00'], ['2026-07-17T21:00', '2026-07-19T21:00']].map((x) => x.map(utc))) {
      const times = [friday - 60 * MIN, friday, sunday - 60 * MIN, sunday];
      fetchCandles.mockResolvedValue({ interval: 60, candles: times.map((t) => ({ t, o: 1.07, h: 1.08, l: 1.06, c: 1.07 })) });
      const got = await fetchReplayCandles({ source, kind, decimals: 5, tf: '1H', from: times[0], to: sunday + 60 * MIN });
      expect(got.map((c) => c.t)).toEqual([times[0], sunday]);
    }
  });

  it('reads the Worker\'s refusals', async () => {
    const get = () => fetchReplayCandles({ source: gold.sources[0], kind: 'metal', decimals: 2, tf: '5m', from: T, to: T + 10 * MIN });
    const fail = (status) => fetchCandles.mockRejectedValueOnce(Object.assign(new Error('x'), { status }));
    fail(404);
    expect(await get()).toEqual([]); // no trading in that window
    fail(429);
    await expect(get()).rejects.toMatchObject({ code: 'busy' });
    fail(400);
    await expect(get()).rejects.toMatchObject({ code: 'range' });
    fail(502);
    await expect(get()).rejects.toMatchObject({ code: 'network' });
  });

  it('asks for nothing the Worker would refuse, or answer in other candles', async () => {
    // The route's own checks, with nothing behind them.
    fetchCandles.mockImplementation(async ({ symbol, asset, from, to }) => {
      const asked = parseCandlesQuery(new URLSearchParams({ symbol, asset, from, to }));
      if (asked.error) throw Object.assign(new Error(asked.error), { status: 400 });
      const [interval] = pickInterval(asked.from, asked.to, 'yahoo') || [];
      return { interval, candles: [] };
    });
    // The second: a daily window that began five minutes ago.
    for (const now of ['2026-12-22T10:00', '2026-12-03T00:05', '2027-03-15T00:00'].map(utc)) {
      vi.setSystemTime(now);
      for (const symbol of ['XAUUSD', 'EURUSD', 'AAPL']) {
        const market = resolveReplayMarket(symbol);
        const [source] = market.sources;
        const store = createCandleStore({ market, source, fetchRange: fetchReplayCandles, windowMs: replayWindowMs });
        // Every window there is, from the first candle of the free history.
        for (const tf of nativeTimeframes(market.kind, source)) await store.ensure(tf, 0, now);
      }
    }
    expect(fetchCandles.mock.calls.length).toBeGreaterThan(300);
  });
});
