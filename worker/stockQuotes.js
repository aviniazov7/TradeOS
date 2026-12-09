// Helpers for GET /stk/quotes (Yahoo v8 chart API).

// Ticker shape: an optional leading ^ (Yahoo indices and yields such as ^GSPC
// and ^TNX), then letters, digits and . - = (TEVA.TA, GC=F, DX-Y.NYB).
const SYMBOL_RE = /^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/;
export const MAX_STOCK_SYMBOLS = 40;

export function parseStockSymbols(raw) {
  return [...new Set(String(raw || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => SYMBOL_RE.test(s)))].slice(0, MAX_STOCK_SYMBOLS);
}

// The close of the session before the latest one. Yahoo's chartPreviousClose
// is the close before the requested range, which is two sessions back when
// the range already holds yesterday's bar (e.g. ^GSPC before the US open), so
// read it from the daily bars instead. If the latest bar has no close yet (the
// first minutes of a session), the last real close is the previous one.
function previousSessionClose(result) {
  const closes = result?.indicators?.quote?.[0]?.close;
  if (Array.isArray(closes) && closes.length) {
    const last = closes.length - 1;
    const start = typeof closes[last] === 'number' ? last - 1 : last;
    for (let k = start; k >= 0; k -= 1) {
      if (typeof closes[k] === 'number') return closes[k];
    }
  }
  const meta = result?.meta;
  return meta?.previousClose ?? meta?.chartPreviousClose;
}

// One chart response → the quote the route returns, or null.
export function stockQuoteFromChart(json, symbol, nowSec = Math.floor(Date.now() / 1000)) {
  const result = json?.chart?.result?.[0];
  const meta = result?.meta;
  // Tel Aviv quotes come in agorot (ILA): convert to shekels.
  const div = meta?.currency === 'ILA' ? 100 : 1;
  const rawPrice = meta?.regularMarketPrice;
  if (typeof rawPrice !== 'number') return null;
  const price = rawPrice / div;
  const rawPrev = previousSessionClose(result);
  const prev = typeof rawPrev === 'number' ? rawPrev / div : null;
  // Market state from the trading-period windows Yahoo returns.
  const tp = meta?.currentTradingPeriod || {};
  let marketState = 'CLOSED';
  if (tp.regular && nowSec >= tp.regular.start && nowSec < tp.regular.end) marketState = 'REGULAR';
  else if (tp.pre && nowSec >= tp.pre.start && nowSec < tp.pre.end) marketState = 'PRE';
  else if (tp.post && nowSec >= tp.post.start && nowSec < tp.post.end) marketState = 'POST';
  return {
    price,
    prevClose: prev,
    change24h: (prev != null && prev > 0) ? ((price - prev) / prev) * 100 : 0,
    currency: div === 100 ? 'ILS' : (meta?.currency || 'USD'),
    name: meta?.shortName || meta?.longName || symbol,
    exchange: meta?.fullExchangeName || meta?.exchangeName || '',
    marketState,
  };
}
