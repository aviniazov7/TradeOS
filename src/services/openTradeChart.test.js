import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./exchangeService', () => ({ fetchCandles: vi.fn() }));

import { chartRange, openTradeChart } from './openTradeChart';
import { ReplayDataError } from './replayCandles';
import { tradeMarket, tradeTimes } from '../utils/tradeChart';
import { TF_MS } from '../utils/replayMarket';

const utc = (text) => Date.parse(`${text}Z`);
const NOW = utc('2026-12-23T12:07');
const HOUR = 60 * 60000;

const gold = (over = {}) => ({
  pair: 'XAUUSD', assetClass: 'futures_cme', contract: { symbol: 'XAUUSD', kind: 'cfd', pointValue: 100, contracts: 1, currency: 'USD' }, direction: 'long', status: 'closed',
  entryPrice: 2650, exitPrice: 2660, stopLoss: 2640, originalStopLoss: 2640, entryDate: new Date('2026-12-16T13:07:00Z'), exitDate: new Date('2026-12-16T18:00:00Z'), ...over,
});

/** Each source gives candles around a price, throws, or has nothing. */
let sources;
const fetchRange = vi.fn(async ({ source, tf, from, to }) => {
  const answer = sources[source.id];
  if (answer instanceof Error) throw answer;
  const { price, since = 0 } = answer;
  const out = [];
  for (let t = Math.floor(from / TF_MS[tf]) * TF_MS[tf]; t < Math.min(to, NOW); t += TF_MS[tf]) if (t >= since) out.push({ t, o: price, h: price + 2, l: price - 2, c: price });
  return out;
});
const open = (trade) => openTradeChart({ trade, market: tradeMarket(trade), times: tradeTimes(trade), fits: 100, fetchRange, now: () => NOW, sleep: async () => {} });

describe('opening the chart of a trade', () => {
  beforeEach(() => { fetchRange.mockClear(); });

  it('takes the first source, on the timeframe that suits the trade', async () => {
    sources = { bybit: { price: 2651 } };
    const chart = await open(gold({ timeframe: '15m' }));
    expect(chart).toMatchObject({ tf: '15m', fit: 'ok', waits: false, timeframes: ['1m', '5m', '15m', '1H', '4H', '1D'] });
    expect(chart.feed.source.id).toBe('bybit');
    expect(chart.feed.candles('15m').length).toBeGreaterThan(40);
  });

  it('goes to the next one when the first is down, or listed it only later', async () => {
    sources = { bybit: new ReplayDataError('network', 'x'), worker: { price: 2664 } };
    const chart = await open(gold());
    expect(chart.feed.source.label).toContain('GC');
    // The future is moved onto the price of the trade.
    expect(chart.feed.candles(chart.tf)[0].o).toBe(2650);
    expect(chart.fit).toBe('ok');

    sources = { bybit: { price: 2651, since: utc('2026-12-16T15:00') }, worker: { price: 2664 } };
    expect((await open(gold())).feed.source.id).toBe('worker');
    // An open trade is looked at from now, and there the exchange has it.
    expect((await open(gold({ status: 'open', exitPrice: 0, exitDate: null }))).feed.source.id).toBe('bybit');
  });

  it('says what went wrong, and whether it may work in a moment', async () => {
    const problem = (trade) => open(trade).then(() => null, ({ message, again }) => ({ message, again }));
    sources = { bybit: new ReplayDataError('symbol', 'x'), binance: new ReplayDataError('symbol', 'x') };
    expect(await problem(gold({ pair: 'NOPEUSDT', assetClass: 'crypto', contract: null }))).toEqual({ message: 'לא מצאנו מחירים ל-NOPEUSDT', again: false });
    // The exchange that did not answer may have it.
    sources = { bybit: new ReplayDataError('network', 'x'), binance: new ReplayDataError('symbol', 'x') };
    expect(await problem(gold({ pair: 'NOPEUSDT', assetClass: 'crypto', contract: null }))).toEqual({ message: 'המחירים לא נטענו', again: true });
    sources = { bybit: { price: 2651, since: NOW }, worker: { price: 2651, since: NOW } };
    expect(await problem(gold())).toEqual({ message: 'אין מחירים לתאריך של העסקה', again: false });
    sources = { bybit: { price: 26 }, worker: { price: 26 } };
    expect((await problem(gold())).message).toContain('רחוק מאוד ממחיר השוק');
  });

  it('knows an order that is still waiting', async () => {
    sources = { bybit: { price: 2660 } };
    const waiting = { status: 'open', orderType: 'limit', exitPrice: 0, exitDate: null };
    // Nobody traded at its price yet, and that is no mistake.
    expect(await open(gold(waiting))).toMatchObject({ waits: true, fit: 'ok' });
    expect((await open(gold({ ...waiting, entryPrice: 2659 }))).waits).toBe(false);
  });
});

describe('how much of a trade is loaded at first', () => {
  const range = (trade, tf) => { const { from, to, live = false } = chartRange({ times: tradeTimes(trade), tf, now: NOW }); return { bars: Math.round((to - from) / TF_MS[tf]), fromEntry: from === utc('2026-12-16T13:07'), live }; };

  it('all of it, and of a long one the beginning', () => {
    expect(range(gold(), '15m')).toEqual({ bars: 20, fromEntry: true, live: false });
    expect(range(gold({ exitDate: new Date('2026-12-21T13:07:00Z') }), '5m')).toEqual({ bars: 400, fromEntry: true, live: false });
  });

  it('of an open one up to now', () => {
    const open1 = gold({ status: 'open', exitPrice: 0, exitDate: null });
    expect(range(open1, '1H')).toEqual({ bars: 167, fromEntry: true, live: true });
    expect(range(open1, '5m')).toEqual({ bars: 400, fromEntry: false, live: true });
  });

  it('of one that closed a moment ago also the candle that is forming', () => {
    expect(range(gold({ exitDate: new Date(NOW - 5 * 60000) }), '1H')).toMatchObject({ live: true });
    expect(range(gold({ exitDate: new Date(NOW - 5 * HOUR) }), '1H')).toMatchObject({ live: false });
  });
});
