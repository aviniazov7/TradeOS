import { describe, expect, it, vi } from 'vitest';
import { openReplay } from './openReplay';
import { ReplayDataError } from './replayCandles';
import { resolveReplayMarket, TF_MS } from '../utils/replayMarket';

const NOW = Date.UTC(2026, 10, 20);
const CLOCK = Date.UTC(2026, 10, 10, 13);
const filled = ({ tf, from, to }) => {
  const out = [];
  for (let t = Math.ceil(from / TF_MS[tf]) * TF_MS[tf]; t < Math.min(to, NOW); t += TF_MS[tf]) out.push({ t, o: 100, h: 101, l: 99, c: 100.5, v: 1 });
  return out;
};
const options = { clock: CLOCK, timeframes: ['5m', '4H'], helpers: [], now: () => NOW, sleep: async () => {} };

describe('openReplay', () => {
  it('opens at the last candle before the chosen moment', async () => {
    const replay = await openReplay({ ...options, market: resolveReplayMarket('BTCUSDT'), fetchRange: async (q) => filled(q) });
    expect(replay.source.id).toBe('bybit');
    expect(replay.state()).toMatchObject({ clock: CLOCK, price: 100.5, base: '5m' });
  });

  it('moves on to the next source when a coin is not listed on the first', async () => {
    const fetchRange = vi.fn(async (q) => {
      if (q.source.id === 'bybit') throw new ReplayDataError('symbol', 'הנכס לא קיים ב-Bybit');
      return filled(q);
    });
    const replay = await openReplay({ ...options, market: resolveReplayMarket('ABCUSDT'), fetchRange });
    expect(replay.source.id).toBe('binance');
  });

  it('moves on when the first source has nothing for that date yet', async () => {
    const fetchRange = async (q) => (q.source.id === 'bybit' && q.source.category === 'linear' ? [] : filled(q));
    const replay = await openReplay({ ...options, market: resolveReplayMarket('BTCUSDT'), fetchRange });
    expect(replay.source).toMatchObject({ id: 'bybit', category: 'spot' });
  });

  it('says from which day there are prices when the date is too old for the timeframe', async () => {
    const market = resolveReplayMarket('EURUSD');
    const asked = openReplay({ ...options, market, clock: Date.UTC(2026, 5, 1), fetchRange: async (q) => filled(q) });
    await expect(asked).rejects.toMatchObject({ code: 'range', timeframe: '5m' });
    const err = await asked.catch((e) => e);
    expect(err.start).toBeGreaterThan(Date.UTC(2026, 8, 20));
  });

  it('stops at a rate limit instead of asking every source', async () => {
    const fetchRange = vi.fn(async () => { throw new ReplayDataError('busy', 'יותר מדי בקשות'); });
    await expect(openReplay({ ...options, market: resolveReplayMarket('BTCUSDT'), fetchRange })).rejects.toMatchObject({ code: 'busy' });
    expect(new Set(fetchRange.mock.calls.map(([q]) => `${q.source.id}:${q.source.category}`)).size).toBe(1);
  });
});
