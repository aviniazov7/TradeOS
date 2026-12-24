import { calculateSharpeRatio, calculateSortinoRatio, isClosedTrade, localDayKey, signedTradeR } from './calculations';
import { toDate } from './period';

// Risk analysis of closed trades, measured in R. The journal and the backtest
// page turn their trades into the same rows, so a drawdown or a Sharpe ratio
// means the same thing on both screens.
//
// A trade whose R is unknown is counted and left out of every R number. It is
// never read as 0R. Win or loss is known for every closed trade, so the losing
// streak covers all of them.

/** Below this many trades with an R the results move too much to rely on. */
export const SMALL_SAMPLE = 20;
export const SIMULATION_RUNS = 1000;
/** One trade gives the same result in every scenario, so it has no spread. */
export const MIN_SIMULATION_TRADES = 2;

// Sums of decimals drift by about 1e-16. Rounding puts "back to zero" at zero.
const tidy = (v) => Math.round(v * 1e6) / 1e6;

// An R of exactly 0 is a real result only on a breakeven. The backtest form
// saves an R that was left empty as 0, next to a result of win or loss.
function knownR(value, result) {
  if (value === null || value === undefined || value === '') return null;
  const r = Number(value);
  if (!Number.isFinite(r)) return null;
  return r === 0 && (result === 'win' || result === 'loss') ? null : r;
}

function toRow({ r, result, when, pair }) {
  const time = toDate(when).getTime();
  return {
    r: knownR(r, result),
    result: result || null,
    // A trade with no usable date goes first, as in the other statistics.
    time: Number.isFinite(time) ? time : 0,
    day: when ? localDayKey(when) : '',
    pair: pair || '',
  };
}

const inOrder = (rows) => rows.sort((a, b) => a.time - b.time);

/** Closed journal trades, in the order they closed. */
export function journalRiskRows(trades) {
  return inOrder((trades || []).filter(isClosedTrade).map((t) => toRow({
    r: signedTradeR(t), result: t.result, when: t.exitDate || t.entryDate, pair: t.pair || t.symbol,
  })));
}

/** Backtest trades, in the order they were taken. */
export function backtestRiskRows(backtests) {
  return inOrder((backtests || []).map((b) => toRow({
    r: b.rResult, result: b.result, when: b.date || b.createdAt, pair: b.pair,
  })));
}

// The deepest fall of the running R total below its highest point so far. The
// percent is that same fall out of the profit it fell from, so it exists only
// when the total had been above zero.
function deepestFall(rs) {
  let total = 0;
  let peak = 0;
  let fall = { r: 0, peak: 0 };
  for (const r of rs) {
    total = tidy(total + r);
    if (total > peak) peak = total;
    if (tidy(peak - total) > fall.r) fall = { r: tidy(peak - total), peak };
  }
  return { ...fall, percent: fall.r === 0 ? 0 : fall.peak > 0 ? (fall.r / fall.peak) * 100 : null };
}

// Same rule as calculateMaxStreaks: a breakeven neither extends nor breaks a
// run. `r` is what the run cost, or null when one of its trades has no R.
function longestLosingStreak(rows) {
  let longest = { count: 0, r: null };
  let count = 0;
  let r = 0;
  for (const row of rows) {
    if (row.result === 'win') { count = 0; r = 0; }
    if (row.result !== 'loss') continue;
    count += 1;
    r = r === null || row.r === null ? null : tidy(r + row.r);
    if (count > longest.count) longest = { count, r };
  }
  return longest;
}

function worstDayOf(rows) {
  const days = new Map();
  for (const { day, r } of rows) {
    if (!day) continue;
    const sum = days.get(day) || { day, r: 0, trades: 0 };
    sum.r = tidy(sum.r + r);
    sum.trades += 1;
    days.set(day, sum);
  }
  let worst = null;
  for (const day of days.values()) if (day.r < (worst ? worst.r : 0)) worst = day;
  return worst;
}

function worstTradeOf(rows) {
  let worst = null;
  for (const { r, day, pair } of rows) if (r < (worst ? worst.r : 0)) worst = { r, day, pair };
  return worst;
}

/**
 * The risk numbers of a list of rows.
 * `sharpe` and `sortino` are per trade, not per year. Null means the number
 * cannot be computed. `worstDay` and `worstTrade` are null when nothing lost.
 */
export function analyzeRisk(rows) {
  const withR = rows.filter((row) => row.r !== null);
  const rs = withR.map((row) => row.r);
  const varied = rs.some((r) => Math.abs(r - rs[0]) > 1e-9);
  return {
    trades: rows.length,
    sample: rs.length,
    excluded: rows.length - rs.length,
    smallSample: rs.length < SMALL_SAMPLE,
    drawdown: deepestFall(rs),
    sharpe: varied ? calculateSharpeRatio(rs) : null,
    sortino: rs.length > 1 ? calculateSortinoRatio(rs) : null,
    losingStreak: longestLosingStreak(rows),
    worstDay: worstDayOf(withR),
    worstTrade: worstTradeOf(withR),
  };
}

// A small seeded generator (mulberry32). The same trades always give the same
// scenarios, so the numbers do not jump when the page is drawn again.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** The value that `share` of the sorted list does not pass. */
const atShare = (sorted, share) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];

function commonStep(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

// The gap between two totals that can really happen. Results of -1R and +2R
// only add up to totals that are 3R apart.
function totalSpacing(rs) {
  const first = Math.round(rs[0] * 100);
  return rs.reduce((gap, r) => commonStep(gap, Math.abs(Math.round(r * 100) - first)), 0) / 100;
}

const MAX_BARS = 24;

// A round width that gives up to MAX_BARS bars. When only a few totals are
// possible, every bar must cover the same number of them. Otherwise a smooth
// spread is drawn with teeth.
function barWidth(range, spacing) {
  if (!(range > 0)) return 1;
  const rough = range / MAX_BARS;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const round = unit * ([1, 2, 2.5, 5].find((k) => k * unit >= rough) || 10);
  const perBar = round / spacing;
  if (perBar >= 20 || Math.abs(perBar - Math.round(perBar)) < 1e-6) return round;
  return spacing * Math.ceil(rough / spacing);
}

// Each bar holds the totals above `from`, up to and including `to`. Zero is
// always an edge, and a total of exactly 0 is on the side that did not profit.
function spreadBars(sorted, spacing) {
  const lowest = sorted[0];
  const highest = sorted[sorted.length - 1];
  const width = barWidth(highest - lowest, spacing);
  const slot = (total) => Math.ceil(total / width - 1e-9) - 1;
  const first = slot(lowest);
  const bars = [];
  for (let i = first; i <= slot(highest); i += 1) bars.push({ from: tidy(i * width), to: tidy((i + 1) * width), count: 0 });
  for (const total of sorted) bars[slot(total) - first].count += 1;
  return bars;
}

/**
 * Monte Carlo over the R results. Every scenario draws as many trades as the
 * list has, in random order, and the same trade can come up more than once.
 * Only reordering the list would end at the same total every time, which
 * leaves no spread of results to show.
 */
export function simulateScenarios(rs, { runs = SIMULATION_RUNS, seed = 20 } = {}) {
  if (rs.length < MIN_SIMULATION_TRADES) return null;
  const random = seededRandom(seed);
  const totals = new Float64Array(runs);
  const falls = new Float64Array(runs);
  for (let run = 0; run < runs; run += 1) {
    let total = 0;
    let peak = 0;
    let fall = 0;
    for (let i = 0; i < rs.length; i += 1) {
      total += rs[Math.floor(random() * rs.length)];
      if (total > peak) peak = total;
      else if (peak - total > fall) fall = peak - total;
    }
    totals[run] = tidy(total);
    falls[run] = tidy(fall);
  }
  totals.sort();
  falls.sort();
  const profitable = totals.reduce((n, total) => n + (total > 0 ? 1 : 0), 0);
  return {
    runs,
    trades: rs.length,
    drawdown: { typical: atShare(falls, 0.5), bad: atShare(falls, 0.95) },
    profitable,
    profitPercent: (profitable / runs) * 100,
    total: { low: atShare(totals, 0.05), middle: atShare(totals, 0.5), high: atShare(totals, 0.95) },
    bars: spreadBars(totals, totalSpacing(rs)),
  };
}

/** Everything the risk card shows for one list of trades. */
export function riskReport(rows) {
  return {
    ...analyzeRisk(rows),
    simulation: simulateScenarios(rows.filter((row) => row.r !== null).map((row) => row.r)),
  };
}
