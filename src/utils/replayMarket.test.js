import { describe, expect, it } from 'vitest';
import {
  REPLAY_TIMEFRAMES, TF_MS, aggregateCandles, baseTimeframe, bucketEnd, bucketStart, dayStart, decimalsFromCandles,
  fitTimeframes, historyStart, marketOpen, nativeTimeframes, newYorkOffset, nextCandles, replayTimeframe, resolveReplayMarket, timeframeChain, tradingDate,
  tradingWeekday,
} from './replayMarket';

const utc = (text) => Date.parse(`${text}Z`);
const HOUR = 3600 * 1000;

describe('which history a symbol replays on', () => {
  it('takes crypto from the exchange, with Binance as the fallback', () => {
    const m = resolveReplayMarket('btcusdt');
    expect(m).toMatchObject({ symbol: 'BTCUSDT', kind: 'crypto', decimals: null });
    expect(m.sources.map((s) => `${s.id}/${s.category || ''}/${s.symbol}`)).toEqual(['bybit/linear/BTCUSDT', 'bybit/spot/BTCUSDT', 'binance//BTCUSDT']);
    expect(resolveReplayMarket('BTC').kind).toBe('crypto');
    expect(resolveReplayMarket('BTCUSD').sources[0].symbol).toBe('BTCUSDT');
  });

  it('takes gold from the future, then from the exchange contract', () => {
    const m = resolveReplayMarket('XAUUSD');
    expect(m).toMatchObject({ kind: 'metal', decimals: 2 });
    expect(m.sources[0]).toMatchObject({ id: 'worker', asset: 'futures', symbol: 'GC' });
    expect(m.sources[1]).toMatchObject({ id: 'bybit', category: 'linear', symbol: 'XAUUSDT' });
  });

  it('maps indices to their futures and forex to the pair', () => {
    expect(resolveReplayMarket('US30').sources[0].symbol).toBe('YM');
    expect(resolveReplayMarket('US500').sources[0].symbol).toBe('ES');
    expect(resolveReplayMarket('NAS100').sources[0].symbol).toBe('NQ');
    expect(resolveReplayMarket('eur/usd')).toMatchObject({ kind: 'forex', decimals: 5, sources: [{ id: 'worker', asset: 'stocks', symbol: 'EURUSD=X' }] });
    expect(resolveReplayMarket('MNQ')).toMatchObject({ kind: 'future', sources: [{ asset: 'futures', symbol: 'MNQ' }] });
    expect(resolveReplayMarket('AAPL')).toMatchObject({ kind: 'stock', sources: [{ asset: 'stocks', symbol: 'AAPL' }] });
  });

  it('says so when there is no free history', () => {
    expect(resolveReplayMarket('GER40')).toBeNull();
    expect(resolveReplayMarket('UK100')).toBeNull();
    expect(resolveReplayMarket('TEVA.TA')).toBeNull();
    expect(resolveReplayMarket('')).toBeNull();
  });

  it('knows how far back each timeframe goes', () => {
    const now = utc('2026-12-22T10:00');
    const gold = resolveReplayMarket('XAUUSD').sources;
    expect(historyStart(gold[0], '5m', now)).toBe(utc('2026-10-25T00:00'));
    // Inside the Worker's own limit (59 days), at any hour of that day.
    expect(now - historyStart(gold[0], '5m', now)).toBeLessThanOrEqual(59 * TF_MS['1D']);
    expect(historyStart(gold[0], '1H', now)).toBe(utc('2024-12-24T00:00'));
    expect(historyStart(gold[0], '1D', now)).toBe(utc('2000-01-01T00:00'));
    expect(historyStart(gold[1], '5m', now)).toBeNull();
  });

  it('reads a timeframe the way journals write it', () => {
    expect(replayTimeframe('4h')).toBe('4H');
    expect(replayTimeframe('15M')).toBeNull(); // 15 months
    expect(replayTimeframe('5m')).toBe('5m');
    expect(replayTimeframe('3m')).toBeNull();
  });

  it('reads a coin\'s tick from its candles', () => {
    expect(decimalsFromCandles([{ o: 74851.4, h: 74893.1, l: 74579, c: 74587.4 }])).toBe(1);
    expect(decimalsFromCandles([{ o: 0.00001234, h: 1.3e-5, l: 0.0000121, c: 0.0000122 }])).toBe(8);
  });
});

describe('trading days and candle boundaries', () => {
  it('follows New York through a clock change', () => {
    expect(newYorkOffset(utc('2026-07-01T12:00'))).toBe(-4 * HOUR);
    expect(newYorkOffset(utc('2026-12-01T12:00'))).toBe(-5 * HOUR);
    expect(newYorkOffset(utc('2026-11-01T05:59'))).toBe(-4 * HOUR);
    expect(newYorkOffset(utc('2026-11-01T06:00'))).toBe(-5 * HOUR);
  });

  it('opens the gold day at 18:00 New York, forex at 17:00, crypto at midnight UTC', () => {
    const at = utc('2026-11-11T13:35');
    expect(dayStart(at, 'metal')).toBe(utc('2026-11-10T23:00'));
    expect(dayStart(at, 'forex')).toBe(utc('2026-11-10T22:00'));
    expect(dayStart(at, 'crypto')).toBe(utc('2026-11-11T00:00'));
    expect(dayStart(at, 'stock')).toBe(utc('2026-11-10T14:30')); // before that day's 09:30 open
    // Summer time: one hour earlier in UTC.
    expect(dayStart(utc('2026-07-15T13:35'), 'metal')).toBe(utc('2026-07-14T22:00'));
    // The day the clock changed is 25 hours long.
    const sunday = dayStart(utc('2026-11-01T12:00'), 'metal');
    expect(sunday).toBe(utc('2026-10-31T22:00'));
    expect(bucketEnd(sunday, '1D', 'metal')).toBe(utc('2026-11-01T23:00'));
  });

  it('counts Sunday evening as Monday', () => {
    expect(tradingWeekday(utc('2026-11-08T23:30'), 'metal')).toBe(1);
    expect(tradingDate(utc('2026-11-08T23:30'), 'metal').toISOString().slice(0, 10)).toBe('2026-11-09');
    expect(tradingWeekday(utc('2026-11-13T20:00'), 'metal')).toBe(5);
    expect(tradingWeekday(utc('2026-11-08T23:30'), 'crypto')).toBe(0);
    expect(bucketStart(utc('2026-11-11T12:00'), '1W', 'metal')).toBe(utc('2026-11-08T23:00'));
    expect(bucketStart(utc('2026-11-11T12:00'), '1W', 'crypto')).toBe(utc('2026-11-09T00:00'));
  });

  it('starts 4H candles with the market\'s day', () => {
    const at = utc('2026-11-11T13:35');
    expect(bucketStart(at, '4H', 'crypto')).toBe(utc('2026-11-11T12:00'));
    expect(bucketStart(at, '4H', 'metal')).toBe(utc('2026-11-11T11:00')); // 06:00 New York
    expect(bucketStart(at, '4H', 'forex')).toBe(utc('2026-11-11T10:00')); // 05:00 New York
    expect(bucketStart(utc('2026-11-11T15:10'), '1H', 'stock')).toBe(utc('2026-11-11T14:30'));
  });

  it.each(['crypto', 'metal', 'forex', 'index', 'stock'])('leaves no gap and no overlap between %s candles', (kind) => {
    for (const tf of REPLAY_TIMEFRAMES) {
      // Over both clock changes of 2026.
      for (const from of [utc('2026-03-06T03:10'), utc('2026-10-30T03:10')]) {
        let start = bucketStart(from, tf, kind);
        for (let i = 0; i < 30; i += 1) {
          const end = bucketEnd(start, tf, kind);
          expect(end).toBeGreaterThan(start);
          expect(bucketStart(start, tf, kind)).toBe(start);
          expect(bucketStart(end - 1, tf, kind)).toBe(start);
          expect(bucketStart(end, tf, kind)).toBe(end);
          start = end;
        }
      }
    }
  });
});

describe('building one timeframe from another', () => {
  it('merges open, high, low, close and volume', () => {
    const t = utc('2026-11-11T12:00');
    const five = [
      { t, o: 10, h: 12, l: 9, c: 11, v: 1 },
      { t: t + 5 * 60000, o: 11, h: 15, l: 11, c: 14, v: 2 },
      { t: t + 10 * 60000, o: 14, h: 14, l: 8, c: 9, v: 3 },
      { t: t + 15 * 60000, o: 9, h: 10, l: 9, c: 10 },
    ];
    expect(aggregateCandles(five, '15m', 'crypto')).toEqual([
      { t, o: 10, h: 15, l: 8, c: 9, v: 6 },
      { t: t + 15 * 60000, o: 9, h: 10, l: 9, c: 10 },
    ]);
  });

  it('picks what has to be loaded for a timeframe', () => {
    const [future, exchange] = resolveReplayMarket('XAUUSD').sources;
    const yahoo = nativeTimeframes('metal', future);
    expect(timeframeChain('4H', '5m', yahoo)).toEqual(['4H', '1H', '30m', '5m']);
    expect(timeframeChain('30m', '5m', yahoo)).toEqual(['30m', '5m']);
    expect(timeframeChain('5m', '5m', yahoo)).toEqual(['5m']);
    expect(timeframeChain('1W', '1H', yahoo)).toEqual(['1W', '1D', '1H']);
    // Bybit's daily candle opens at 00:00 UTC. Gold's day does not.
    expect(timeframeChain('1D', '15m', nativeTimeframes('metal', exchange))).toEqual(['1D', '1H', '30m', '15m']);
    expect(timeframeChain('4H', '15m', nativeTimeframes('crypto', exchange))).toEqual(['4H', '30m', '15m']);
    expect(baseTimeframe(['4H', '30m', '5m'], yahoo)).toBe('5m');
    expect(baseTimeframe(['4H'], yahoo)).toBe('1H');
    expect(baseTimeframe(['4H'], REPLAY_TIMEFRAMES)).toBe('4H');
  });
});

describe('fitTimeframes', () => {
  const now = utc('2026-12-22T10:00');
  const gold = resolveReplayMarket('XAUUSD');
  const coin = resolveReplayMarket('BTCUSDT');

  it('keeps every pane while its history is there', () => {
    expect(fitTimeframes(['5m', '30m', '4H'], gold.sources[0], 'metal', utc('2026-12-01T10:00'), now)).toEqual(['5m', '30m', '4H']);
    expect(fitTimeframes(['1m', '4H'], coin.sources[0], 'crypto', utc('2021-01-01T10:00'), now)).toEqual(['1m', '4H']);
  });

  it('moves a pane up to the finest timeframe that still has candles', () => {
    expect(fitTimeframes(['5m', '30m', '4H'], gold.sources[0], 'metal', utc('2026-08-01T10:00'), now)).toEqual(['1H', '1H', '4H']);
    expect(fitTimeframes(['1m', '5m'], gold.sources[0], 'metal', utc('2026-11-10T10:00'), now)).toEqual(['5m', '5m']);
    expect(fitTimeframes(['5m', '1W'], gold.sources[0], 'metal', utc('2015-08-03T10:00'), now)).toEqual(['1D', '1W']);
  });
});

describe('the candles still ahead', () => {
  const text = (list) => list.map((t) => new Date(t).toISOString().slice(0, 16));

  it('go on around the clock for crypto', () => {
    expect(text(nextCandles(utc('2026-11-14T23:50'), '5m', 'crypto', 3))).toEqual(['2026-11-14T23:55', '2026-11-15T00:00', '2026-11-15T00:05']);
    expect(marketOpen(utc('2026-11-14T12:00'), 'crypto')).toBe(true);
  });

  it('skip the nightly rest and the weekend of gold', () => {
    // It rests from 17:00 to 18:00 in New York: 22:00 to 23:00 UTC in winter.
    expect(text(nextCandles(utc('2026-11-12T21:30'), '30m', 'metal', 2))).toEqual(['2026-11-12T23:00', '2026-11-12T23:30']);
    // Friday's last candle, then Sunday evening.
    expect(text(nextCandles(utc('2026-11-13T21:30'), '30m', 'metal', 1))).toEqual(['2026-11-15T23:00']);
    expect(text(nextCandles(utc('2026-11-12T23:00'), '1D', 'metal', 2))).toEqual(['2026-11-15T23:00', '2026-11-16T23:00']);
  });

  it('skip the weekend of forex, which has no rest at night', () => {
    expect(text(nextCandles(utc('2026-11-12T21:00'), '1H', 'forex', 2))).toEqual(['2026-11-12T22:00', '2026-11-12T23:00']);
    expect(text(nextCandles(utc('2026-11-13T21:00'), '1H', 'forex', 1))).toEqual(['2026-11-15T22:00']);
  });

  it('jump from the close of a stock to the next open', () => {
    expect(text(nextCandles(utc('2026-11-12T20:30'), '1H', 'stock', 2))).toEqual(['2026-11-13T14:30', '2026-11-13T15:30']);
    expect(text(nextCandles(utc('2026-11-13T20:55'), '5m', 'stock', 1))).toEqual(['2026-11-16T14:30']);
  });
});
