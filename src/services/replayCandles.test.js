import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchCandles = vi.hoisted(() => vi.fn());
vi.mock('./exchangeService', () => ({ fetchCandles }));

import { ReplayDataError, fetchReplayCandles, replayWindowMs } from './replayCandles';
import { MAX_CANDLES, pickInterval } from '../../worker/candles';
import { TF_MS, historyStart, nativeTimeframes, resolveReplayMarket } from '../utils/replayMarket';

const utc = (text) => Date.parse(`${text}Z`);
const T = utc('2026-11-03T10:00');
const MIN = 60000;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

const btc = resolveReplayMarket('BTCUSDT');
const gold = resolveReplayMarket('XAUUSD');

describe('replay price sources', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); fetchCandles.mockReset(); });
  afterEach(() => { vi.unstubAllGlobals(); });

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

  it('asks the Worker for gold and rounds its prices', async () => {
    fetchCandles.mockResolvedValue({ interval: 5, candles: [{ t: T, o: 4123.2001953125, h: 4125, l: 4120.5, c: 4124.7998046875 }] });
    const candles = await fetchReplayCandles({ source: gold.sources[0], kind: 'metal', decimals: 2, tf: '5m', from: T, to: T + 10 * MIN });
    expect(fetchCandles).toHaveBeenCalledWith({ symbol: 'GC', asset: 'futures', from: T, to: T + 10 * MIN });
    expect(candles).toEqual([{ t: T, o: 4123.2, h: 4125, l: 4120.5, c: 4124.8 }]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('merges a finer answer and refuses a coarser one', async () => {
    const get = () => fetchReplayCandles({ source: gold.sources[0], kind: 'metal', decimals: 2, tf: '5m', from: T, to: T + 10 * MIN });
    fetchCandles.mockResolvedValueOnce({ interval: 1, candles: [0, 1, 2, 3, 4, 5].map((i) => ({ t: T + i * MIN, o: 10 + i, h: 11 + i, l: 9 + i, c: 10.5 + i })) });
    expect(await get()).toEqual([{ t: T, o: 10, h: 15, l: 9, c: 14.5 }, { t: T + 5 * MIN, o: 15, h: 16, l: 14, c: 15.5 }]);
    fetchCandles.mockResolvedValueOnce({ interval: 60, candles: [] });
    await expect(get()).rejects.toMatchObject({ code: 'range' });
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

  it('sizes its windows so the Worker answers with the timeframe that was asked for', () => {
    const now = utc('2026-12-22T10:00');
    const source = gold.sources[0];
    for (const tf of nativeTimeframes('metal', source)) {
      const size = replayWindowMs(source, tf);
      const start = historyStart(source, tf, now);
      // Every full window of the grid between the start of history and now.
      for (let i = Math.ceil(start / size); (i + 1) * size < now; i += 1) {
        const picked = pickInterval(i * size, (i + 1) * size, 'yahoo', now);
        expect(picked && picked[0] * MIN, `${tf} window ${i}`).toBe(TF_MS[tf]);
      }
      expect(size / TF_MS[tf]).toBeLessThan(MAX_CANDLES);
    }
  });
});
