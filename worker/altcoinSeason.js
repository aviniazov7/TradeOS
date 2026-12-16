// Pull the latest "90 day" altcoin-season number out of the Blockchain Center
// page. The browser used to ask api.codetabs.com to fetch that page; the Worker
// fetches the fixed host itself and returns only the integer.

export function parseAltcoinSeasonIndex(html) {
  const text = String(html || '');
  const markers = [
    { needle: '\\"90\\":{', end: '},\\"' },
    { needle: '"90":{', end: '},"' },
  ];
  let section = '';
  for (const { needle, end } of markers) {
    const at = text.indexOf(needle);
    if (at === -1) continue;
    const chunk = text.slice(at, at + 100000);
    const close = chunk.indexOf(end);
    section = close > 0 ? chunk.slice(0, close) : chunk;
    break;
  }
  if (!section) return null;
  const dates = [...section.matchAll(/\\?"(\d{4}-\d{2}-\d{2})\\?"\s*:\s*\\?"(\d+)\\?"/g)];
  if (!dates.length) return null;
  const last = parseInt(dates[dates.length - 1][2], 10);
  if (!Number.isInteger(last) || last < 0 || last > 100) return null;
  return last;
}

// ── Own index from Yahoo ────────────────────────────────────────────────────
// blockchaincenter.net stopped answering the Worker (the route returned
// {value:null} in production on 2026-12-16), so the Worker computes the same
// index itself: the share of the top coins whose price beat Bitcoin over the
// last 90 days. 75 and up is an altcoin season, 25 and down a Bitcoin season.
//
// The universe is the top coins by market cap without stablecoins, wrapped or
// staked tokens and gold-backed tokens, as on blockchaincenter.net. Yahoo
// gives several coins a numbered ticker because the plain one is another
// coin (TON-USD is "TON Token", ARB-USD is "ARbit", JUP-USD a different
// "Jupiter"); every ticker here was checked by its Yahoo name and price on
// 2026-12-16. A coin with too little history (Yahoo has gaps for some sub-cent
// coins) is left out of that day's count rather than guessed.
export const ALT_SEASON_BTC = 'BTC-USD';
export const ALT_SEASON_UNIVERSE = [
  'ETH-USD', 'XRP-USD', 'BNB-USD', 'SOL-USD', 'TRX-USD', 'DOGE-USD', 'ADA-USD',
  'HYPE32196-USD', 'LINK-USD', 'XLM-USD', 'BCH-USD', 'SUI20947-USD', 'AVAX-USD',
  'LTC-USD', 'HBAR-USD', 'TON11419-USD', 'SHIB-USD', 'DOT-USD', 'XMR-USD',
  'UNI7083-USD', 'LEO-USD', 'CRO-USD', 'NEAR-USD', 'APT21794-USD', 'AAVE-USD',
  'PEPE24478-USD', 'ICP-USD', 'ETC-USD', 'ONDO-USD', 'TAO22974-USD', 'KAS-USD',
  'POL28321-USD', 'ATOM-USD', 'ALGO-USD', 'FIL-USD', 'ARB11841-USD', 'RENDER-USD',
  'VET-USD', 'SEI-USD', 'JUP29210-USD', 'INJ-USD', 'OP-USD', 'STX4847-USD',
  'IMX10603-USD', 'TIA-USD', 'GRT6719-USD', 'WLD-USD', 'FET-USD', 'BONK-USD',
  'QNT-USD', 'ENA-USD',
];
export const ALT_SEASON_DAYS = 90;
// Fewer counted coins than this and the share is too noisy to show.
export const ALT_SEASON_MIN_COINS = 30;
// Yahoo's spark endpoint takes at most 20 symbols a request.
export const SPARK_BATCH = 20;
const DAY_S = 86400;
// How far the closes used may sit from the ends of the window.
const EDGE_TOLERANCE_S = 3 * DAY_S;

// Percent change over `days` from a { timestamp: [s], close: [] } series, or
// null when either end of the window has no close.
export function changeOverDays(series, days = ALT_SEASON_DAYS) {
  const ts = Array.isArray(series?.timestamp) ? series.timestamp : [];
  const close = Array.isArray(series?.close) ? series.close : [];
  const points = [];
  for (let i = 0; i < ts.length; i += 1) {
    const t = Number(ts[i]);
    const c = Number(close[i]);
    if (Number.isFinite(t) && close[i] != null && Number.isFinite(c) && c > 0) points.push([t, c]);
  }
  if (points.length < 2) return null;
  const [lastT, lastC] = points[points.length - 1];
  const target = lastT - days * DAY_S;
  // The last close on or before the target day.
  let base = null;
  for (const p of points) {
    if (p[0] <= target) base = p;
    else break;
  }
  if (!base || target - base[0] > EDGE_TOLERANCE_S) return null;
  return (lastC / base[1] - 1) * 100;
}

// { value, coins, outperforming, btcChangePct } or null when BTC or too many
// coins have no usable history.
export function computeAltSeasonIndex(seriesBySymbol, {
  btc = ALT_SEASON_BTC, universe = ALT_SEASON_UNIVERSE, days = ALT_SEASON_DAYS, minCoins = ALT_SEASON_MIN_COINS,
} = {}) {
  const data = seriesBySymbol || {};
  const btcChange = changeOverDays(data[btc], days);
  if (btcChange == null) return null;
  let coins = 0;
  let outperforming = 0;
  for (const sym of universe) {
    if (sym === btc) continue;
    const change = changeOverDays(data[sym], days);
    if (change == null) continue;
    coins += 1;
    if (change > btcChange) outperforming += 1;
  }
  if (coins < minCoins) return null;
  return {
    value: Math.round((outperforming / coins) * 100),
    coins,
    outperforming,
    btcChangePct: Math.round(btcChange * 10) / 10,
  };
}

// Daily closes for BTC and the universe, in batches of SPARK_BATCH (3
// subrequests for 51 symbols). A failed batch only drops its coins.
export async function fetchAltSeasonSeries(fetchImpl = fetch, {
  btc = ALT_SEASON_BTC, universe = ALT_SEASON_UNIVERSE, timeoutMs = 8000,
} = {}) {
  const symbols = [btc, ...universe.filter((s) => s !== btc)];
  const batches = [];
  for (let i = 0; i < symbols.length; i += SPARK_BATCH) batches.push(symbols.slice(i, i + SPARK_BATCH));
  const results = await Promise.allSettled(batches.map(async (batch) => {
    // 6 months, so a 90-day window always fits whatever the month lengths.
    const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${batch.map(encodeURIComponent).join(',')}&range=6mo&interval=1d`;
    const r = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) throw new Error(`spark ${r.status}`);
    return r.json();
  }));
  const out = {};
  for (const res of results) {
    if (res.status !== 'fulfilled' || !res.value || typeof res.value !== 'object') continue;
    for (const [sym, series] of Object.entries(res.value)) {
      if (symbols.includes(sym)) out[sym] = series;
    }
  }
  return out;
}
