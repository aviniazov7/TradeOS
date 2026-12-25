import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getUsdRates, handleFxUsd, putInDollars, rateOnFor } from './usdRates.js';
import { safePnl, signedTradeR } from '../src/utils/calculations.js';

const NOW = new Date('2026-12-24T12:00:00Z');
const seconds = (day) => Date.parse(`${day}T00:00:00Z`) / 1000;

/** Yahoo's answer: [day, high, low] rows. Its close of a forex day is the price the day opened at. */
const chart = (rows) => ({
  chart: {
    result: [{
      meta: { exchangeTimezoneName: 'Europe/London' },
      timestamp: rows.map(([day]) => seconds(day)),
      indicators: { quote: [{ high: rows.map((r) => r[1]), low: rows.map((r) => r[2]), close: rows.map((r) => r[2]) }] },
    }],
  },
});
const PRICES = {
  'USDJPY=X': [['2026-12-21', 162, 160], ['2026-12-22', null, null], ['2026-12-23', 900, 160]],
  'USDCHF=X': [['2026-12-21', 0.87, 0.85]],
  'USDCAD=X': [['2026-12-21', 1.44, 1.42]],
  'EURUSD=X': [['2026-12-21', 1.08, 1.06]],
  'GBPUSD=X': [['2026-12-21', 1.29, 1.27]],
  'AUDUSD=X': [['2026-12-21', 0.66, 0.64]],
  'NZDUSD=X': [['2026-12-21', 0.55, 0.53]],
};

let store;
let puts;
let asked;
let down;
const pairOf = (url) => decodeURIComponent(new URL(url).pathname.split('/').at(-1));

beforeEach(() => {
  store = new Map();
  puts = [];
  asked = [];
  down = new Set();
  vi.stubGlobal('caches', {
    default: {
      match: async (req) => (store.has(req.url) ? new Response(store.get(req.url)) : undefined),
      put: async (req, res) => {
        puts.push([new URL(req.url).pathname, res.headers.get('Cache-Control')]);
        store.set(req.url, await res.text());
      },
    },
  });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    asked.push(url);
    const pair = pairOf(url);
    if (down.has(pair) || down.has('all')) return new Response('busy', { status: 429 });
    return Response.json(chart(PRICES[pair]));
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ask = async (query) => {
  const res = await handleFxUsd(new URL(`https://w.dev/fx/usd${query}`), { 'Access-Control-Allow-Origin': '*' }, { now: NOW });
  return { status: res.status, cache: res.headers.get('Cache-Control'), cors: res.headers.get('Access-Control-Allow-Origin'), body: await res.json() };
};

describe('GET /fx/usd', () => {
  it('says what one unit of each currency was worth in dollars, at the middle of the day', async () => {
    const { status, body, cors } = await ask('?year=2026');
    expect(status).toBe(200);
    expect(cors).toBe('*');
    expect(body.year).toBe(2026);
    expect(Object.keys(body.rates).sort()).toEqual(['AUD', 'CAD', 'CHF', 'EUR', 'GBP', 'JPY', 'NZD']);
    expect(body.rates.EUR['2026-12-21']).toBeCloseTo(1.07, 6);
    expect(body.rates.JPY['2026-12-21']).toBeCloseTo(1 / 161, 8);
    expect(body.rates.CAD['2026-12-21']).toBeCloseTo(1 / 1.43, 6);
  });

  it('leaves out an empty day and a broken quote', async () => {
    const { body } = await ask('?year=2026');
    expect(Object.keys(body.rates.JPY)).toEqual(['2026-12-21']);
  });

  it('asks from before Christmas, for a trade of the first days of January', async () => {
    await ask('?year=2026');
    const { searchParams } = new URL(asked[0]);
    expect(Number(searchParams.get('period1'))).toBe(seconds('2025-12-22'));
    expect(Number(searchParams.get('period2'))).toBe(seconds('2027-01-01'));
  });

  it('refuses a year it cannot know, and asks nobody', async () => {
    for (const query of ['', '?year=', '?year=2003', '?year=2027', '?year=20x6', '?year=2026-01']) {
      expect((await ask(query)).status).toBe(400);
    }
    expect(asked).toEqual([]);
  });

  it('remembers a year: a closed one for a month, the current one for an hour', async () => {
    await ask('?year=2026');
    await ask('?year=2026');
    expect(asked).toHaveLength(7);
    expect(puts).toContainEqual(['/fx/usd/2026', 'public, max-age=3600']);
    expect((await ask('?year=2025')).cache).toBe('public, max-age=604800');
    expect(puts).toContainEqual(['/fx/usd/2025', 'public, max-age=2592000']);
  });

  it('fills a currency that is missing from the last whole answer, and tries again in a minute', async () => {
    await ask('?year=2026');
    store.delete('https://cache.tradeos.internal/fx/usd/2026');
    down.add('USDJPY=X');
    const { status, body } = await ask('?year=2026');
    expect(status).toBe(200);
    expect(body.rates.JPY['2026-12-21']).toBeCloseTo(1 / 161, 8);
    expect(puts.at(-1)).toEqual(['/fx/usd/2026', 'public, max-age=60']);
  });

  it('answers without the currency that never arrived', async () => {
    down.add('USDJPY=X');
    const { status, body } = await ask('?year=2026');
    expect(status).toBe(200);
    expect(body.rates.JPY).toBeUndefined();
    expect(body.rates.EUR).toBeTruthy();
    expect(puts.map(([path]) => path)).toEqual(['/fx/usd/2026']);
  });

  it('says so when nothing can be read, and does not remember it', async () => {
    down.add('all');
    const { status, body } = await ask('?year=2026');
    expect(status).toBe(502);
    expect(body.error).toBeTruthy();
    expect(puts).toEqual([]);
    expect(await getUsdRates(2026, { now: NOW })).toBeNull();
  });
});

describe('trades that are read on the server', () => {
  const contract = (symbol, currency, pointValue = 100000) => ({ symbol, pointValue, contracts: 0.1, tickSize: 0.001, currency });
  const yen = {
    id: 'a', pair: 'USDJPY', assetClass: 'futures_cme', direction: 'long', status: 'closed', result: 'win',
    entryPrice: 150, stopLoss: 149, exitPrice: 152, pnl: 20000, netPnl: 20000, contract: contract('USDJPY', 'JPY'), exitDate: '2026-12-21T10:00:00Z',
  };
  const cross = { ...yen, id: 'b', pair: 'EURJPY', entryPrice: 163, stopLoss: 162, exitPrice: 165, contract: contract('EURJPY', 'JPY') };
  const coin = { id: 'c', pair: 'BTCUSDT', assetClass: 'crypto', status: 'closed', pnl: 5, netPnl: 5, exitDate: '2026-12-21T10:00:00Z' };

  it('asks for no rate when no trade needs one', async () => {
    const list = [coin];
    expect(await putInDollars(list)).toBe(list);
    const [first] = await putInDollars([yen, coin]);
    expect(safePnl(first)).toBeCloseTo(131.58, 2);
    expect(asked).toEqual([]);
  });

  it('turns a cross at the rate of its day', async () => {
    const [trade] = await putInDollars([cross], { now: NOW });
    expect(safePnl(trade)).toBeCloseTo(20000 / 161, 3);
    expect(signedTradeR(trade)).toBeCloseTo(2, 6);
    expect(asked).toHaveLength(7);
  });

  it('leaves it in yen when the source is down', async () => {
    down.add('all');
    const [trade] = await putInDollars([cross], { now: NOW });
    expect(trade).toBe(cross);
    expect(safePnl(trade)).toBe(0);
    expect(signedTradeR(trade)).toBeCloseTo(2, 6);
  });

  it('does not ask for more than a few years at once', async () => {
    const old = [2011, 2015, 2019, 2022, 2023, 2024, 2025].map((year) => ({ ...cross, exitDate: `${year}-06-01T10:00:00Z` }));
    await rateOnFor(old, { now: NOW });
    expect(asked).toHaveLength(4 * 7);
    expect(new Set(asked.map((url) => new Date(Number(new URL(url).searchParams.get('period2')) * 1000).getUTCFullYear() - 1)))
      .toEqual(new Set([2022, 2023, 2024, 2025]));
  });
});
