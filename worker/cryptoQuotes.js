// Spot quotes for the price ticker.
// Bybit's public tickers answer 403 to Cloudflare Worker egress (CloudFront
// country block). Yahoo's chart API is the same host the futures and stock
// routes already reach from this Worker, so a Bybit miss falls through to it.
// Shape stays { SYM: { price, change24h } }.
// Yahoo is asked for many coins per call: Cloudflare allows 50 subrequests per
// request, so one call per coin failed the whole route from about 48 coins.
// Yahoo's plain SYMBOL-USD ticker is another coin for some symbols (TON-USD
// is "TON Token"), so the ticker comes from yahooCryptoTicker.

import { yahooCryptoTicker } from './yahooCryptoIds.js';

export const BYBIT_SPOT_URL = 'https://api.bybit.com/v5/market/tickers?category=spot';

// Yahoo answers 400 to a batch of more than 20 tickers.
const YAHOO_BATCH_SIZE = 20;
// Per-coin calls left for a refused batch. The route itself uses up to 4
// subrequests (Bybit, one cache read, two cache writes) and 60 coins are 3 batches.
const MAX_CHART_CALLS = 40;
const YAHOO_INIT = { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' } };

const DAY_SEC = 24 * 3600;
const CANDLE_SEC = 15 * 60;
// 15-minute candles of yesterday and today (UTC): one of them ended about 24h ago.
const YAHOO_CANDLES = 'interval=15m&range=2d';

export function yahooBatchUrl(tickers) {
  return `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${tickers.map(encodeURIComponent).join(',')}&${YAHOO_CANDLES}`;
}

export function yahooCryptoUrl(symbol) {
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooCryptoTicker(symbol))}?${YAHOO_CANDLES}`;
}

export function quotesFromBybit(payload, symbols) {
  const list = payload?.result?.list;
  if (!Array.isArray(list) || !list.length) return null;
  const bySym = {};
  for (const row of list) if (row?.symbol) bySym[row.symbol] = row;
  const out = {};
  for (const sym of symbols) {
    const row = bySym[`${sym}USDT`];
    if (!row) continue;
    const price = parseFloat(row.lastPrice);
    if (!Number.isFinite(price)) continue;
    out[sym] = { price, change24h: (parseFloat(row.price24hPcnt) || 0) * 100 };
  }
  return Object.keys(out).length ? out : null;
}

// The price 24h before the quote: the close of the candle that ended nearest to
// then (a candle is stamped with its start). Yahoo's previous close is not that
// price. It is the last midnight UTC, and Yahoo rounds it to 6 decimals, so
// SHIB read +4% when it was up 1%.
function priceDayAgo(result) {
  const starts = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(starts) || !Array.isArray(closes)) return null;
  const dayAgo = result.meta?.regularMarketTime - DAY_SEC;
  let nearest = null;
  let nearestGap = Infinity;
  starts.forEach((start, i) => {
    const gap = Math.abs(start + CANDLE_SEC - dayAgo);
    if (closes[i] > 0 && gap < nearestGap) {
      nearest = closes[i];
      nearestGap = gap;
    }
  });
  return nearest;
}

// The batch and the per-coin call describe one coin in the same shape.
function quoteFromYahooResult(result) {
  const price = result?.meta?.regularMarketPrice;
  if (typeof price !== 'number' || !Number.isFinite(price)) return null;
  const dayAgo = priceDayAgo(result);
  return { price, change24h: dayAgo ? ((price - dayAgo) / dayAgo) * 100 : 0 };
}

export function quoteFromYahooChart(payload) {
  return quoteFromYahooResult(payload?.chart?.result?.[0]);
}

/** Batch payload → Map of Yahoo ticker → { price, change24h }. */
export function quotesFromYahooBatch(payload) {
  const byTicker = new Map();
  const rows = payload?.spark?.result;
  for (const row of Array.isArray(rows) ? rows : []) {
    const quote = quoteFromYahooResult(row?.response?.[0]);
    if (row?.symbol && quote) byTicker.set(row.symbol, quote);
  }
  return byTicker;
}

async function quotesFromYahoo(symbols, fetchImpl) {
  const out = {};
  // Two symbols can share a ticker (TON and GRAM), so each ticker is asked once.
  const symbolsByTicker = new Map();
  for (const sym of new Set(symbols)) {
    const ticker = yahooCryptoTicker(sym);
    symbolsByTicker.set(ticker, [...(symbolsByTicker.get(ticker) || []), sym]);
  }
  const tickers = [...symbolsByTicker.keys()];
  const batches = [];
  for (let i = 0; i < tickers.length; i += YAHOO_BATCH_SIZE) batches.push(tickers.slice(i, i + YAHOO_BATCH_SIZE));

  const refused = [];
  await Promise.all(batches.map(async (batch) => {
    try {
      const res = await fetchImpl(yahooBatchUrl(batch), YAHOO_INIT);
      if (res?.ok) {
        const quotes = quotesFromYahooBatch(await res.json());
        for (const [ticker, quote] of quotes) {
          for (const sym of symbolsByTicker.get(ticker) || []) out[sym] = quote;
        }
        if (quotes.size) return;
      }
      // 404 is Yahoo's answer when it knows none of the tickers.
      if (res?.status === 404) return;
    } catch { /* the per-coin calls below cover this batch */ }
    refused.push(...batch);
  }));

  await Promise.all(refused.slice(0, MAX_CHART_CALLS).map(async (ticker) => {
    const syms = symbolsByTicker.get(ticker);
    try {
      const res = await fetchImpl(yahooCryptoUrl(syms[0]), YAHOO_INIT);
      if (!res?.ok) return;
      const quote = quoteFromYahooChart(await res.json());
      if (quote) for (const sym of syms) out[sym] = quote;
    } catch { /* one symbol must not blank the rest */ }
  }));
  return Object.keys(out).length ? out : null;
}

/**
 * Bybit first. Any non-OK, thrown, or empty Bybit body uses Yahoo.
 * Returns { quotes, source } with quotes null when both miss.
 */
export async function resolveCryptoQuotes(symbols, fetchImpl = fetch) {
  const wanted = Array.isArray(symbols) ? symbols : [];
  try {
    const res = await fetchImpl(BYBIT_SPOT_URL, { headers: { Accept: 'application/json' } });
    if (res?.ok) {
      const parsed = quotesFromBybit(await res.json(), wanted);
      if (parsed) return { quotes: parsed, source: 'bybit' };
    }
  } catch { /* Yahoo covers a blocked Bybit */ }
  const quotes = await quotesFromYahoo(wanted, fetchImpl);
  return { quotes, source: quotes ? 'yahoo' : 'none' };
}
