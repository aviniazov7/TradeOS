// OHLC candles for a time window — feeds the journal's MAE/MFE (max adverse /
// favourable excursion) calculation.
//
// GET /candles?symbol=BTCUSDT&asset=crypto|stocks|futures&from=<ms>&to=<ms>
//   → { symbol, source, interval (minutes), from, to, candles: [{ t, o, h, l, c }] }
//
//   crypto  → Bybit v5 kline, linear perp first, spot as fallback. Bybit can
//             answer 403 to Worker egress, so a miss falls back to Yahoo's
//             crypto pair (BTC-USD).
//   stocks  → Yahoo chart API (same host as /stk/quotes).
//   futures → Yahoo continuous contract (ES → ES=F, same map as /fut/quotes).
//
// The interval is picked automatically so the window is ≤ MAX_CANDLES candles
// (finest available first: MAE/MFE is only as precise as the candles). The
// window is aligned to that interval, so repeat lookups of the same trade hit
// the same cache key. Edge-cached in edgeCache (free) — never KV: a fully
// past window is immutable and kept for a week; one reaching "now" for 60s.

import { edgeCache } from './edgeCache.js';

export const MAX_CANDLES = 1000;
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const MAX_SPAN = 5 * 365 * DAY;
const EARLIEST = Date.UTC(2000, 0, 1);

// Keep in sync with the /fut/quotes map in index.js.
export const YAHOO_FUT = {
  ES: 'ES=F', MES: 'MES=F', NQ: 'NQ=F', MNQ: 'MNQ=F', YM: 'YM=F', MYM: 'MYM=F',
  RTY: 'RTY=F', M2K: 'M2K=F', CL: 'CL=F', MCL: 'MCL=F', NG: 'NG=F',
  GC: 'GC=F', MGC: 'MGC=F', SI: 'SI=F', ZB: 'ZB=F', ZN: 'ZN=F',
};

// Spot/index CFDs. Yahoo has no XAUUSD spot series; GC=F is the same $/oz
// quote. SI=F is silver in $/oz. NAS100/US100 follow the Nasdaq-100 future
// (NQ=F) — the cash index ^NDX is rejected by the symbol check (leading ^).
// The client rebases these bars onto the fill so a stable basis is not MAE.
// The DAX and the FTSE have no future there. Their own index has the candles of
// the hours its exchange is open.
export const CFD_YAHOO = {
  XAUUSD: 'GC=F',
  XAGUSD: 'SI=F',
  NAS100: 'NQ=F',
  US100: 'NQ=F',
  GER40: '^GDAXI',
  UK100: '^FTSE',
};

// Bybit kline intervals (minutes → API code).
const BYBIT_INTERVALS = [
  [1, '1'], [3, '3'], [5, '5'], [15, '15'], [30, '30'], [60, '60'], [120, '120'],
  [240, '240'], [360, '360'], [720, '720'], [1440, 'D'], [10080, 'W'],
];
// Yahoo intervals with how far back intraday data exists (days).
const YAHOO_INTERVALS = [
  [1, '1m', 29], [2, '2m', 59], [5, '5m', 59], [15, '15m', 59], [30, '30m', 59],
  [60, '60m', 729], [1440, '1d', Infinity], [10080, '1wk', Infinity],
];

/**
 * Finest interval whose aligned window is ≤ MAX_CANDLES candles and (Yahoo)
 * still within that interval's history. Returns [minutes, code] or null.
 */
export function pickInterval(fromMs, toMs, source, now = Date.now()) {
  const table = source === 'yahoo' ? YAHOO_INTERVALS : BYBIT_INTERVALS;
  for (const [minutes, code, maxAgeDays] of table) {
    const step = minutes * MIN;
    const count = Math.floor(toMs / step) - Math.floor(fromMs / step) + 1;
    if (count > MAX_CANDLES) continue;
    if (maxAgeDays !== undefined && now - fromMs > maxAgeDays * DAY) continue;
    return [minutes, code];
  }
  return null;
}

/** Validate the query. Returns { error } or { symbol, asset, from, to }. */
export function parseCandlesQuery(params, now = Date.now()) {
  const asset = String(params.get('asset') || 'crypto').toLowerCase();
  if (!['crypto', 'stocks', 'futures'].includes(asset)) return { error: 'invalid asset' };
  const symbol = String(params.get('symbol') || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.\-^=/:]{0,19}$/.test(symbol)) return { error: 'invalid symbol' };
  const from = Number(params.get('from'));
  const to = Number(params.get('to'));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < EARLIEST || to <= from) return { error: 'invalid range' };
  if (to - from > MAX_SPAN) return { error: 'range too long' };
  if (from > now) return { error: 'range in the future' };
  return { symbol, asset, from: Math.floor(from), to: Math.min(Math.floor(to), now) };
}

/** Bybit symbols to try for a journal pair ("BTCUSDT", "BTC", "ETH/USDT", "KPEPEUSDT"). */
export function bybitCandidates(symbol) {
  const base = String(symbol).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(USDT|USDC|BUSD|PERP|USD)$/, '');
  if (!base) return [];
  const out = [{ category: 'linear', symbol: `${base}USDT` }];
  // Hyperliquid's kPEPE-style units are Bybit's 1000PEPE.
  if (/^K[A-Z]{3,}$/.test(base)) out.push({ category: 'linear', symbol: `1000${base.slice(1)}USDT` });
  out.push({ category: 'spot', symbol: `${base}USDT` });
  return out;
}

/** Yahoo ticker for a futures or CFD symbol: ES, ESZ5, XAUUSD, NQ=F → ES=F / GC=F. */
export function futuresTicker(symbol) {
  const compact = String(symbol).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (CFD_YAHOO[compact]) return CFD_YAHOO[compact];
  const s = String(symbol).toUpperCase().replace(/=F$|1!$/, '');
  if (YAHOO_FUT[s]) return YAHOO_FUT[s];
  const m = s.match(/^([A-Z0-9]{1,3}?)[FGHJKMNQUVXZ]\d{1,2}$/);
  return m && YAHOO_FUT[m[1]] ? YAHOO_FUT[m[1]] : null;
}

/** Yahoo crypto ticker for a journal pair: BTCUSDT, BTC/USDT, BTC → BTC-USD. */
export function yahooCryptoTicker(symbol) {
  const base = String(symbol).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(USDT|USDC|BUSD|PERP|USD)$/, '');
  return /^[A-Z0-9]{1,15}$/.test(base) ? `${base}-USD` : null;
}

const toNum = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

/** Bybit kline list (newest first, string fields) → ascending candles. */
export function bybitToCandles(list = []) {
  const out = [];
  for (const k of list) {
    const [t, o, h, l, c] = [parseInt(k[0]), toNum(k[1]), toNum(k[2]), toNum(k[3]), toNum(k[4])];
    if (Number.isFinite(t) && o != null && h != null && l != null && c != null) out.push({ t, o, h, l, c });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Yahoo chart result → ascending candles (null bars dropped; TASE agorot → shekels). */
export function yahooToCandles(result) {
  const ts = result?.timestamp || [];
  const q = result?.indicators?.quote?.[0] || {};
  const div = result?.meta?.currency === 'ILA' ? 100 : 1;
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    const o = toNum(q.open?.[i]); const h = toNum(q.high?.[i]); const l = toNum(q.low?.[i]); const c = toNum(q.close?.[i]);
    if (o == null || h == null || l == null || c == null) continue;
    out.push({ t: ts[i] * 1000, o: o / div, h: h / div, l: l / div, c: c / div });
  }
  return out;
}

async function fetchBybit(symbol, from, to, code, fetchImpl) {
  for (const cand of bybitCandidates(symbol)) {
    const u = `https://api.bybit.com/v5/market/kline?category=${cand.category}&symbol=${cand.symbol}&interval=${code}&start=${from}&end=${to}&limit=${MAX_CANDLES}`;
    const r = await fetchImpl(u, { headers: { Accept: 'application/json' } });
    if (!r.ok) continue;
    const j = await r.json().catch(() => null);
    if (j?.retCode !== 0) continue; // unknown symbol → next candidate
    const candles = bybitToCandles(j.result?.list);
    if (candles.length) return { symbol: cand.symbol, candles };
  }
  return null;
}

async function fetchYahoo(ticker, from, to, code, stepMs, fetchImpl) {
  const p1 = Math.floor(from / 1000);
  const p2 = Math.ceil((to + stepMs) / 1000);
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${code}&period1=${p1}&period2=${p2}&includePrePost=false`;
  const r = await fetchImpl(u, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const res = j?.chart?.result?.[0];
  if (!res) return null;
  const candles = yahooToCandles(res).filter((c) => c.t + stepMs > from && c.t <= to);
  return candles.length ? { symbol: ticker, candles } : null;
}

export async function handleCandlesRoute(request, url, cors, { fetchImpl = fetch, cache = (typeof caches !== 'undefined' ? edgeCache : null), now = Date.now() } = {}) {
  const json = (body, status = 200, extra = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json', ...extra },
  });
  const q = parseCandlesQuery(url.searchParams, now);
  if (q.error) return json({ error: q.error }, 400);

  let ticker = q.symbol;
  if (q.asset === 'futures') {
    ticker = futuresTicker(q.symbol);
    if (!ticker) return json({ error: 'unsupported futures symbol' }, 400);
  } else if (q.asset === 'stocks') {
    ticker = q.symbol.replace(/USDT$/, '');
    if (!/^[A-Z0-9][A-Z0-9.\-^=]{0,14}$/.test(ticker)) return json({ error: 'invalid symbol' }, 400);
  }
  // Crypto tries Bybit first. Bybit can answer 403 to Worker egress, so a
  // miss falls back to Yahoo's crypto pair (BTCUSDT → BTC-USD). Each source
  // picks its own interval, because Yahoo keeps less intraday history.
  const attempts = q.asset === 'crypto'
    ? [{ source: 'bybit', ticker }, { source: 'yahoo', ticker: yahooCryptoTicker(q.symbol) }].filter((a) => a.ticker)
    : [{ source: 'yahoo', ticker }];

  try {
    let tried = 0;
    let lastError = null;
    for (const attempt of attempts) {
      const iv = pickInterval(q.from, q.to, attempt.source, now);
      if (!iv) continue;
      tried += 1;
      const [minutes, code] = iv;
      const step = minutes * MIN;
      const from = Math.floor(q.from / step) * step;
      const to = Math.floor(q.to / step) * step;
      const cacheKey = new Request(`https://cache.tradeos.internal/candles/${q.asset}/${encodeURIComponent(attempt.ticker)}/${code}/${from}/${to}`);

      const hit = cache ? await cache.match(cacheKey) : null;
      if (hit) return json(await hit.text(), 200, { 'X-Cache': 'HIT' });

      let got = null;
      try {
        got = attempt.source === 'bybit'
          ? await fetchBybit(attempt.ticker, from, to + step - 1, code, fetchImpl)
          : await fetchYahoo(attempt.ticker, from, to, code, step, fetchImpl);
      } catch (err) {
        // A thrown upstream must not skip the next source.
        lastError = err;
      }
      if (!got) continue;

      const body = JSON.stringify({ symbol: got.symbol, source: attempt.source, interval: minutes, from, to, candles: got.candles });
      // Immutable once the window's last candle has closed.
      const settled = to + 2 * step < now;
      const ttl = settled ? 7 * 24 * 3600 : 60;
      if (cache) {
        try {
          await cache.put(cacheKey, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } }));
        } catch { /* cache is best-effort */ }
      }
      return json(body, 200, { 'X-Cache': 'MISS', 'Cache-Control': `public, max-age=${settled ? 3600 : 60}` });
    }
    if (!tried) return json({ error: 'range not available at this resolution' }, 400);
    if (lastError) return json({ error: lastError?.message || 'upstream failed' }, 502);
    return json({ error: 'no data' }, 404);
  } catch (err) {
    return json({ error: err?.message || 'upstream failed' }, 502);
  }
}
