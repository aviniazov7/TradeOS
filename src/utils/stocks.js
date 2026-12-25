// Stocks support: the popular-ticker list for search, logo sources, and the
// US market session (pre / open / after-hours / closed) in New York time.

import { earlyClose, isTradingDay, marketHoliday } from './marketHolidays';
import { clockIn } from './marketSessions';

// Shown before the user types, and searched locally first (instant).
export const POPULAR_STOCKS = [
  { symbol: 'AAPL', name: 'Apple' },
  { symbol: 'NVDA', name: 'NVIDIA' },
  { symbol: 'MSFT', name: 'Microsoft' },
  { symbol: 'TSLA', name: 'Tesla' },
  { symbol: 'AMZN', name: 'Amazon' },
  { symbol: 'GOOGL', name: 'Alphabet' },
  { symbol: 'META', name: 'Meta Platforms' },
  { symbol: 'AMD', name: 'AMD' },
  { symbol: 'NFLX', name: 'Netflix' },
  { symbol: 'PLTR', name: 'Palantir' },
  { symbol: 'COIN', name: 'Coinbase' },
  { symbol: 'MSTR', name: 'MicroStrategy' },
  { symbol: 'AVGO', name: 'Broadcom' },
  { symbol: 'SMCI', name: 'Super Micro Computer' },
  { symbol: 'TEVA', name: 'Teva Pharmaceutical' },
  { symbol: 'CHKP', name: 'Check Point' },
  { symbol: 'SPY', name: 'S&P 500 ETF' },
  { symbol: 'QQQ', name: 'Nasdaq-100 ETF' },
];

// Tickers for the price ticker when the user trades stocks.
export const TICKER_STOCKS = ['SPY', 'QQQ', 'AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'META'];

// A stock trade's symbol. Stock journals store the plain ticker (AAPL), but be
// tolerant of a crypto-style suffix on older/hand-typed rows.
export const stockSymbol = (pair) => String(pair || '').toUpperCase().replace(/USDT$/, '').trim();

// Official marks. A name in this map never falls through to a remote CDN:
// a 404 becomes a letter badge. Parqet's SPY image is the orange/blue "zest"
// wordmark, and FMP's is the State Street wordmark — neither may be requested
// once a local file exists.
const STATE_STREET_S = '/logos/stocks/spy-5eda66be.png';
const LOCAL_STOCK_LOGOS = {
  // TradingView's SPDR "S" (white on a black circle). A new filename so a
  // phone that cached spy-173c9304.png — or the HTML the SPA returned for
  // that URL — cannot keep it for 7 days. The old spider file stays on disk
  // only so a stale bundle that still requests it gets an image, not HTML.
  SPY: STATE_STREET_S,
  // Same issuer mark TradingView uses for these State Street ETFs.
  XLK: STATE_STREET_S,
  XLC: STATE_STREET_S,
  XLY: STATE_STREET_S,
  XLP: STATE_STREET_S,
  XLE: STATE_STREET_S,
  XLF: STATE_STREET_S,
  GLD: STATE_STREET_S,
  DIA: STATE_STREET_S,
  QQQ: '/logos/stocks/qqq.png',
  AAPL: '/logos/stocks/aapl.svg',
  NVDA: '/logos/stocks/nvda.png',
  TSLA: '/logos/stocks/tsla.svg',
  MSFT: '/logos/stocks/msft.svg',
  AMZN: '/logos/stocks/amzn.svg',
  META: '/logos/stocks/meta.svg',
};

// Logo sources, best first. A hosted official file is the only URL for that
// symbol. Remote PNGs cover tickers we have not drawn ourselves; a 404 moves
// to the next, and after the last the component draws a letter badge.
export function stockLogoUrls(symbol) {
  const s = stockSymbol(symbol);
  if (!s) return [];
  const base = s.replace(/\.[A-Z]+$/, ''); // TEVA.TA → TEVA for the US-listed logo
  const local = LOCAL_STOCK_LOGOS[s] || LOCAL_STOCK_LOGOS[base];
  if (local) return [local];
  return [
    `https://financialmodelingprep.com/image-stock/${encodeURIComponent(s)}.png`,
    `https://assets.parqet.com/logos/symbol/${encodeURIComponent(s)}?format=png`,
    ...(base !== s ? [`https://financialmodelingprep.com/image-stock/${encodeURIComponent(base)}.png`] : []),
  ];
}

// US equities session in New York time, without weekends and holidays. On a
// short day the bell is at 13:00.
export function usMarketSession(now = new Date()) {
  const { date, minutes } = clockIn('America/New_York', now.getTime());
  if (!isTradingDay('newyork', date)) return 'CLOSED';
  const close = earlyClose('newyork', date) ?? 16 * 60;
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return 'PRE';
  if (minutes >= 9 * 60 + 30 && minutes < close) return 'REGULAR';
  if (minutes >= close && minutes < close + 4 * 60) return 'POST';
  return 'CLOSED';
}

/** The holiday that keeps the American exchanges closed today, in Hebrew, or null. */
export const usMarketHoliday = (now = new Date()) => marketHoliday('newyork', clockIn('America/New_York', now.getTime()).date);

export const SESSION_LABELS = {
  REGULAR: { label: 'השוק פתוח', tone: 'profit' },
  PRE: { label: 'טרום מסחר', tone: 'breakeven' },
  POST: { label: 'אחרי שעות המסחר', tone: 'breakeven' },
  CLOSED: { label: 'השוק סגור', tone: 'muted' },
};
