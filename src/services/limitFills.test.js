import { describe, expect, it, vi } from 'vitest';
import { TF_MS } from '../utils/replayMarket';
import { wasFilled } from './limitFills';
import { ReplayDataError } from './replayCandles';

vi.mock('./exchangeService', () => ({ fetchCandles: vi.fn() }));

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOW = Date.parse('2026-12-16T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const order = (over) => ({
  id: 'o1', pair: 'BTCUSDT', assetClass: 'crypto', orderType: 'limit', status: 'open', direction: 'long', entryPrice: 100, entryDate: iso(NOW - 6 * HOUR), source: 'manual', ...over,
});
const gold = (over) => order({ pair: 'XAUUSD', assetClass: 'futures_cme', contract: { symbol: 'XAUUSD', kind: 'cfd' }, entryPrice: 4000, ...over });

/** A market whose price at `t` is priceAt(t), and how it was asked. */
function market(priceAt) {
  const asked = [];
  const fetchRange = vi.fn(async ({ source, kind, tf, from, to }) => {
    asked.push(`${source.id} ${source.symbol} ${tf}`);
    const out = [];
    const step = TF_MS[tf];
    for (let t = Math.floor(from / step) * step; t < to; t += step) {
      const minutes = [];
      for (let m = t; m < t + step; m += MIN) { const p = priceAt(m, { source, kind }); if (p) minutes.push(p); }
      if (minutes.length) out.push({ t, o: minutes[0], h: Math.max(...minutes), l: Math.min(...minutes), c: minutes.at(-1) });
    }
    return out;
  });
  return { asked, look: (trade) => wasFilled(trade, { fetchRange, now: NOW }) };
}

describe('was a limit order filled', () => {
  it('looks at the prices since it was written, and not at the price of now', async () => {
    // It came down to 99.5 for a minute, three hours ago, and has been in profit since.
    const dip = market((t) => (t === NOW - 3 * HOUR ? 99.5 : 104));
    expect(await dip.look(order())).toBe(true);
    expect(dip.asked).toEqual(['bybit BTCUSDT 1m']);
    expect(await dip.look(order({ entryPrice: 99 }))).toBe(false);
    expect(await dip.look(order({ direction: 'short', entryPrice: 105 }))).toBe(false);
    expect(await dip.look(order({ direction: 'short', entryPrice: 103 }))).toBe(true);
  });

  it('takes longer candles for an old order, and looks inside the one it was written in', async () => {
    const written = NOW - 20 * 24 * HOUR + 25 * MIN; // 25 minutes into an hour
    const old = order({ entryDate: iso(written) });
    // The price was there only before the order was written.
    const before = market((t) => (t >= written - 20 * MIN && t < written - 10 * MIN ? 100 : 104));
    expect(await before.look(old)).toBe(false);
    expect(before.asked).toEqual(['bybit BTCUSDT 1H', 'bybit BTCUSDT 1m']);
    // Written a few minutes after it was filled.
    expect(await market((t) => (t === written - 4 * MIN ? 100 : 104)).look(old)).toBe(true);
    // Filled later in the same hour.
    expect(await market((t) => (t === written + 30 * MIN ? 100 : 104)).look(old)).toBe(true);
    // Years ago, by weeks.
    const ancient = market(() => 104);
    expect(await ancient.look(order({ entryDate: iso(NOW - 1200 * 24 * HOUR) }))).toBe(false);
    expect(ancient.asked).toEqual(['bybit BTCUSDT 1W']);
  });

  it('knows an order that waits in the other markets', async () => {
    const euro = order({ pair: 'EURUSD', assetClass: 'futures_cme', contract: { symbol: 'EURUSD', kind: 'cfd' }, entryPrice: 1.16 });
    const calm = market(() => 1.171);
    expect(await calm.look(euro)).toBe(false);
    expect(calm.asked).toEqual(['worker EURUSD=X 1m']);
    expect(await calm.look({ ...euro, entryPrice: 1.172 })).toBe(true);
    const share = market(() => 250);
    expect(await share.look(order({ pair: 'AAPL', assetClass: 'stocks', entryPrice: 240 }))).toBe(false);
    expect(share.asked).toEqual(['worker AAPL 1m']);
  });

  it('gold is checked on Bybit, with room for the difference from a broker', async () => {
    const spot = market(() => 4001.5);
    expect(await spot.look(gold())).toBe(true);
    expect(await spot.look(gold({ entryPrice: 3990 }))).toBe(false);
    expect(new Set(spot.asked)).toEqual(new Set(['bybit XAUUSDT 1m']));
  });

  it('says that it does not know when nobody can tell', async () => {
    const flat = market(() => 21000);
    // The future of an index stands some points away from the price of a broker.
    expect(await flat.look(order({ pair: 'NAS100', assetClass: 'futures_cme', contract: { symbol: 'NAS100', kind: 'cfd' }, entryPrice: 20900 }))).toBeNull();
    expect(flat.asked).toEqual([]);
    // A market with no prices, a trade with no date, nothing traded since, an order for tomorrow.
    expect(await flat.look(order({ assetClass: 'futures_cme', pair: 'ZZZ', contract: { symbol: 'ZZZ' } }))).toBeNull();
    expect(await flat.look(order({ entryDate: null }))).toBeNull();
    expect(await market(() => null).look(order())).toBeNull();
    expect(await flat.look(order({ entryDate: iso(NOW + HOUR) }))).toBe(false);
  });

  it('goes on to the next source, and gives up quietly', async () => {
    const fetchRange = vi.fn(async ({ source, from }) => {
      if (source.id === 'bybit') throw new ReplayDataError('network', 'x');
      return [{ t: from, o: 101, h: 102, l: 99, c: 101 }];
    });
    expect(await wasFilled(order(), { fetchRange, now: NOW })).toBe(true);
    expect(fetchRange.mock.calls.map(([q]) => q.source.id)).toEqual(['bybit', 'bybit', 'binance']);
    // Gold without Bybit: its future cannot tell.
    fetchRange.mockClear();
    expect(await wasFilled(gold(), { fetchRange, now: NOW })).toBeNull();
    expect(fetchRange).toHaveBeenCalledTimes(1);
    expect(await wasFilled(order(), { fetchRange: async () => { throw new Error('down'); }, now: NOW })).toBeNull();
  });
});
