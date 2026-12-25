// What other currencies are worth in dollars, day by day. A trade in EURJPY or
// the DAX pays in yen or euros, and the journal keeps it in dollars at the rate
// of the day it closed (src/utils/tradeCurrency.js).
//
// GET /fx/usd?year=2026 → { year, rates: { JPY: { '2026-12-24': 0.006179 }, EUR: … } }
//
// Yahoo's daily candles, the source the site already uses for forex prices. The
// rate of a day is the middle of its range: a trade closes at any hour, and
// Yahoo's own close of a forex day is the price it opened at.
//
// One entry a year in edgeCache (never KV: quota). A closed year never changes,
// and the current one is asked for again every hour.

import { makeRateOn, rateYears, tradesInDollars } from '../src/utils/tradeCurrency.js';
import { edgeCache } from './edgeCache.js';
import { parseYahooDays } from './fxRates.js';

/** Currency → [Yahoo's pair, whether the pair says how many of them a dollar buys]. */
const PAIRS = {
  JPY: ['USDJPY=X', true],
  CHF: ['USDCHF=X', true],
  CAD: ['USDCAD=X', true],
  EUR: ['EURUSD=X', false],
  GBP: ['GBPUSD=X', false],
  AUD: ['AUDUSD=X', false],
  NZD: ['NZDUSD=X', false],
};
const MIN_YEAR = 2004; // Yahoo has no whole year before it
const TIMEOUT_MS = 8000;
const HOUR = 3600;
const MONTH = 30 * 24 * HOUR;
/** The trades of one user, for one answer. A journal that spans more gets the last ones. */
const MAX_YEARS = 4;

async function fetchCurrency(currency, year, fetchImpl) {
  const [pair, perDollar] = PAIRS[currency];
  // From before Christmas: a trade of the first days of January may need the last rate of December.
  const from = Date.UTC(year - 1, 11, 22) / 1000;
  const to = Date.UTC(year + 1, 0, 1) / 1000;
  const res = await fetchImpl(
    `https://query1.finance.yahoo.com/v8/finance/chart/${pair}?interval=1d&period1=${from}&period2=${to}`,
    { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`Yahoo ${res.status}`);
  const days = {};
  for (const { day, high, low } of parseYahooDays(await res.json())) {
    const middle = (high + low) / 2;
    // No currency here moves by a fifth in a day. Such a candle is a broken quote.
    if (!(low > 0) || !(high < low * 1.2)) continue;
    days[day] = Number((perDollar ? 1 / middle : middle).toPrecision(7));
  }
  if (!Object.keys(days).length) throw new Error('Yahoo empty');
  return days;
}

const cacheKey = (kind, year) => new Request(`https://cache.tradeos.internal/fx/${kind}/${year}`);

async function fromCache(cache, kind, year) {
  try {
    const hit = await cache.match(cacheKey(kind, year));
    return hit ? await hit.json() : null;
  } catch { return null; }
}

async function toCache(cache, kind, year, rates, maxAge) {
  try {
    await cache.put(cacheKey(kind, year), new Response(JSON.stringify(rates), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${maxAge}` },
    }));
  } catch { /* the cache is a bonus */ }
}

/** One calendar year: { JPY: { day: rate }, … }, or null when nothing could be read. */
export async function getUsdRates(year, { fetchImpl = fetch, cache = edgeCache, now = new Date() } = {}) {
  const cached = await fromCache(cache, 'usd', year);
  if (cached) return cached;
  const rates = {};
  let missing = 0;
  await Promise.all(Object.keys(PAIRS).map(async (currency) => {
    try {
      rates[currency] = await fetchCurrency(currency, year, fetchImpl);
    } catch (err) {
      missing += 1;
      console.warn('usd rates', currency, year, err?.message || err);
    }
  }));
  if (missing) {
    // What is missing comes from the last whole answer, and the next request tries again soon.
    const whole = { ...await fromCache(cache, 'usd-whole', year), ...rates };
    if (!Object.keys(whole).length) return null;
    await toCache(cache, 'usd', year, whole, 60);
    return whole;
  }
  await Promise.all([
    toCache(cache, 'usd', year, rates, year < now.getUTCFullYear() ? MONTH : HOUR),
    toCache(cache, 'usd-whole', year, rates, MONTH),
  ]);
  return rates;
}

export async function handleFxUsd(url, cors, { now = new Date(), ...deps } = {}) {
  const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json', ...extra },
  });
  const asked = url.searchParams.get('year') || '';
  const year = /^\d{4}$/.test(asked) ? Number(asked) : 0;
  const current = now.getUTCFullYear();
  if (year < MIN_YEAR || year > current) return json({ error: `year must be ${MIN_YEAR} to ${current}` }, 400);
  const rates = await getUsdRates(year, { now, ...deps });
  if (!rates) return json({ error: 'אין כרגע שערי מטבע, נסה שוב מאוחר יותר' }, 502);
  return json({ year, rates }, 200, { 'Cache-Control': `public, max-age=${year < current ? 7 * 24 * HOUR : HOUR / 2}` });
}

/** The rates these trades need. Nearly always none, and then nothing is asked for. */
export async function rateOnFor(trades, deps = {}) {
  const current = (deps.now || new Date()).getUTCFullYear();
  const years = rateYears(trades).filter((year) => year >= MIN_YEAR && year <= current).slice(-MAX_YEARS);
  return makeRateOn(await Promise.all(years.map((year) => getUsdRates(year, deps))));
}

/** Trades as they are stored → the same trades in dollars. */
export async function putInDollars(trades, deps) {
  return tradesInDollars(trades, await rateOnFor(trades, deps));
}
