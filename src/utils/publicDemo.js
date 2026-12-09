// Sample book for the public /demo page and the landing preview. Nothing here
// touches Firestore or needs an account: the trades are built in memory from a
// fixed seed, so every visitor sees the same believable journal, and the
// numbers come from the same analytics helpers the app uses.

import { computeJournalAnalytics, filterTradesByPeriod, summarizeTrades } from './journalAnalytics';
import {
  calculateExpectancy, calculateProfitFactor, computeDrawdown, isClosedTrade,
} from './calculations';

export const PUBLIC_DEMO_BALANCE = 10000;

const DAY = 24 * 60 * 60 * 1000;

// Small seeded PRNG (mulberry32): same sequence on every load.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Instruments with a typical price and a "1R" in dollars for the book.
const BOOK = [
  { pair: 'BTCUSDT', price: 96000, move: 0.012, weight: 5 },
  { pair: 'ETHUSDT', price: 3400, move: 0.016, weight: 4 },
  { pair: 'SOLUSDT', price: 190, move: 0.022, weight: 3 },
  { pair: 'XAUUSD', price: 3850, move: 0.006, weight: 3 },
  { pair: 'EURUSD', price: 1.085, move: 0.003, weight: 2 },
  { pair: 'NAS100', price: 21500, move: 0.007, weight: 2 },
];
const STRATEGIES = ['Breakout', 'Pullback', 'Reversal', 'Range'];
const SESSIONS = ['London', 'New York', 'Asia'];
const TIMEFRAMES = ['15m', '1H', '4H'];
const RISK = 100; // dollars per trade

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

function pickWeighted(rand, list) {
  const total = list.reduce((s, x) => s + x.weight, 0);
  let r = rand() * total;
  for (const x of list) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return list[list.length - 1];
}

function round(n, digits) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/**
 * About 64 closed trades over the last 120 days. Win rate near 52% with
 * winners larger than losers, a drawdown in the middle, and a few open-day
 * clusters, so the charts look like a real account.
 */
export function buildPublicDemoTrades(now = Date.now(), { count = 64, seed = 7 } = {}) {
  const rand = seeded(seed);
  const trades = [];
  for (let i = 0; i < count; i++) {
    const inst = pickWeighted(rand, BOOK);
    const direction = rand() < 0.55 ? 'long' : 'short';
    // A rough patch between trades 22 and 34 gives the curve a real drawdown.
    const rough = i >= 22 && i <= 34;
    const win = rand() < (rough ? 0.3 : 0.6);
    const r = win ? round(0.8 + rand() * 2.2, 2) : (rand() < 0.15 ? round(-(0.2 + rand() * 0.4), 2) : -1);
    const net = round(r * RISK - 1.2, 2);
    const daysAgo = Math.round(((count - 1 - i) / (count - 1)) * 118) + 1;
    const exitDate = new Date(now - daysAgo * DAY + Math.floor(rand() * 8) * 60 * 60 * 1000);
    const holdHours = 1 + Math.floor(rand() * 20);
    const entryDate = new Date(exitDate.getTime() - holdHours * 60 * 60 * 1000);
    const digits = inst.price < 10 ? 5 : inst.price < 1000 ? 2 : 1;
    const entry = round(inst.price * (1 + (rand() - 0.5) * 0.08), digits);
    const stopDist = entry * inst.move;
    const stopLoss = round(direction === 'long' ? entry - stopDist : entry + stopDist, digits);
    const sign = direction === 'long' ? 1 : -1;
    const exit = round(entry + sign * stopDist * r, digits);
    const quantity = round(RISK / stopDist, inst.price < 10 ? 0 : 4);
    trades.push({
      id: `public-demo-${i + 1}`,
      pair: inst.pair,
      direction,
      entryPrice: entry,
      exitPrice: exit,
      stopLoss,
      quantity,
      leverage: 1,
      fees: 1.2,
      status: 'closed',
      result: net > 0 ? 'win' : net < 0 ? 'loss' : 'breakeven',
      pnl: round(net + 1.2, 2),
      netPnl: net,
      riskAmount: RISK,
      rrRatio: r,
      strategy: pick(rand, STRATEGIES),
      session: pick(rand, SESSIONS),
      timeframe: pick(rand, TIMEFRAMES),
      orderType: 'market',
      entryDate,
      exitDate,
      source: 'demo',
      demo: true,
      journalId: 'public-demo',
    });
  }
  return trades;
}

export const DEMO_PERIODS = [
  { id: 'week', label: 'שבוע' },
  { id: 'month', label: 'חודש' },
  { id: 'all', label: 'הכל' },
];

const netOf = (t) => Number(t.netPnl ?? t.pnl ?? 0);
const exitTime = (t) => new Date(t.exitDate || t.entryDate).getTime();

/** Everything the demo page shows for one period, from the app's own helpers. */
export function demoSnapshot(trades, period = 'all', now = new Date()) {
  const inPeriod = filterTradesByPeriod(trades, period, now).filter(isClosedTrade);
  const sorted = [...inPeriod].sort((a, b) => exitTime(a) - exitTime(b));
  const summary = summarizeTrades(sorted);
  const analytics = computeJournalAnalytics(sorted);

  // Balance before the period: the start balance plus every earlier trade.
  const before = trades
    .filter((t) => isClosedTrade(t) && !inPeriod.includes(t))
    .reduce((s, t) => s + netOf(t), 0);
  const start = PUBLIC_DEMO_BALANCE + before;
  let running = start;
  const equity = [{ t: sorted.length ? exitTime(sorted[0]) - DAY : now.getTime(), balance: start }];
  for (const t of sorted) {
    running += netOf(t);
    equity.push({ t: exitTime(t), balance: round(running, 2) });
  }
  const dd = computeDrawdown(sorted.map(netOf), start);

  return {
    trades: sorted,
    count: summary.closed,
    net: summary.net,
    winRate: summary.winRate,
    avgR: summary.avgR,
    profitFactor: sorted.length ? calculateProfitFactor(sorted) : null,
    expectancy: sorted.length ? calculateExpectancy(sorted) : null,
    maxDrawdown: dd,
    balance: running,
    returnPct: start > 0 ? ((running - start) / start) * 100 : 0,
    equity,
    // Same shape as the app's EquityCurveChart data, with dd/mm labels.
    equityChart: equity.slice(1).map((p) => {
      const d = new Date(p.t);
      return { date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, equity: p.balance };
    }),
    analytics,
  };
}
