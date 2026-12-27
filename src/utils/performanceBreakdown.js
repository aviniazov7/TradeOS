import {
  calculateExpectancy, calculateMaxStreaks, calculateProfitFactor, computeDrawdown,
  isClosedTrade, isInDollars, safePnl, signedTradeR, winRateOf,
} from './calculations';
import { getPeriodStart, toDate } from './period';
import { getSessionFromDate } from './sessions';
import { CONTEXT_LABELS, cleanContext, readContext } from './tradeContext';

// Results split into groups, by any one thing a trade has: its market context, its
// asset, its strategy, its direction or its timeframe. The same split serves the
// journal, where the amounts are money, and the backtest, where they are R.

/** With fewer trades than this in a group, nothing is concluded from it. */
export const MIN_SAMPLE = 10;

export const DIMENSIONS = [
  { id: 'marketRegime', label: CONTEXT_LABELS.marketRegime, context: true },
  { id: 'session', label: 'סשן', context: true },
  { id: 'setupType', label: CONTEXT_LABELS.setupType, context: true },
  { id: 'directionBias', label: CONTEXT_LABELS.directionBias, context: true },
  { id: 'pair', label: 'נכס' },
  { id: 'strategy', label: 'אסטרטגיה' },
  { id: 'trigger', label: 'טריגר' },
  { id: 'direction', label: 'כיוון' },
  { id: 'timeframe', label: 'טווח זמן' },
];

/**
 * What these trades can be split by. The journal asks for the setup type, and a
 * backtest for the trigger of the entry. A context field that the form does not ask
 * for is offered only if some of the trades have one from before.
 */
export function dimensionsOf({ unit, rows }) {
  const backtest = unit === 'r';
  return DIMENSIONS.filter(({ id }) => {
    if (id === 'trigger') return backtest;
    if (id === 'setupType' && !backtest) return true;
    return !(id in CONTEXT_LABELS) || rows.some((row) => row.groups[id]);
  });
}

const DIRECTION_NAMES = { long: 'Long', short: 'Short' };
const sum = (values) => values.reduce((total, value) => total + value, 0);
const name = (value) => String(value ?? '').trim();
const timeOf = (raw) => toDate(raw).getTime() || 0;

// `amount` and `r` are null when they are not known. Zero is a result.
function breakdownRow(trade, { time, amount, r, session, sessionByHour = false }) {
  return {
    time,
    result: trade.result,
    amount,
    r,
    sessionByHour,
    groups: {
      ...readContext(trade),
      session,
      pair: name(trade.pair || trade.symbol),
      strategy: name(trade.strategy),
      trigger: name(trade.trigger),
      direction: DIRECTION_NAMES[trade.direction] || '',
      timeframe: name(trade.timeframe),
    },
  };
}

/**
 * The closed trades of a journal, oldest first. An amount is the net P&L in dollars.
 * A trade in another currency that waits for its exchange rate has no dollar amount
 * and no R here. A trade with no saved session is put in the one of its entry hour, as
 * in the session chart, and is marked so the screen can say it.
 */
export function journalBreakdown(trades) {
  const rows = (trades || []).filter(isClosedTrade).map((trade) => {
    const inDollars = isInDollars(trade);
    const saved = cleanContext(trade.session);
    const session = saved || getSessionFromDate(trade.entryDate, { fallback: '' });
    return breakdownRow(trade, {
      time: timeOf(trade.exitDate || trade.entryDate),
      amount: inDollars ? safePnl(trade) : null,
      r: inDollars ? signedTradeR(trade) : null,
      session,
      sessionByHour: !saved && !!session,
    });
  });
  return { unit: 'money', rows: rows.sort((a, b) => a.time - b.time) };
}

// The backtest form stores an R that was left empty as 0. Zero is the real result
// of a breakeven only.
function backtestR(trade) {
  if (trade.rResult == null || trade.rResult === '') return null;
  const r = Number(trade.rResult);
  if (!Number.isFinite(r) || (r === 0 && trade.result !== 'breakeven')) return null;
  return r;
}

/**
 * The trades of a backtest journal inside the period, oldest first. An amount is the
 * R of the trade.
 */
export function backtestBreakdown(backtests, period = 'all', now = new Date()) {
  const start = getPeriodStart(period, now);
  const taken = (trade) => toDate(trade.date || trade.createdAt);
  const rows = (backtests || []).filter((trade) => !start || taken(trade) >= start).map((trade) => {
    const r = backtestR(trade);
    return breakdownRow(trade, {
      time: taken(trade).getTime() || 0, amount: r, r, session: cleanContext(trade.session),
    });
  });
  return { unit: 'r', rows: rows.sort((a, b) => a.time - b.time) };
}

// The average of the trades that were won or lost: win% x average win - loss% x
// average loss, with the win rate of the same row, which leaves breakevens out.
function expectancyInR(rs) {
  const decided = rs.filter((r) => r !== 0);
  return decided.length ? sum(decided) / decided.length : 0;
}

function verdictOf(sample, expectancy) {
  if (sample < MIN_SAMPLE) return 'small';
  if (Math.abs(expectancy) < 0.005) return 'even';
  return expectancy > 0 ? 'positive' : 'negative';
}

function summarize(key, rows, unit) {
  const wins = rows.filter((row) => row.result === 'win').length;
  const losses = rows.filter((row) => row.result === 'loss').length;
  const known = rows.filter((row) => row.amount !== null);
  const amounts = known.map((row) => row.amount);
  const asTrades = known.map((row) => ({ result: row.result, netPnl: row.amount }));
  const rs = rows.map((row) => row.r).filter((r) => r !== null);
  const expectancy = unit === 'r' ? expectancyInR(amounts) : calculateExpectancy(asTrades);
  const has = known.length > 0;
  return {
    key,
    count: rows.length,
    wins,
    losses,
    winRate: wins + losses ? winRateOf(wins, losses) : null,
    profitFactor: has ? calculateProfitFactor(asTrades) : null,
    expectancy: has ? expectancy : null,
    totalR: rs.length ? sum(rs) : null,
    avgR: rs.length ? sum(rs) / rs.length : null,
    maxDrawdown: has ? computeDrawdown(amounts).maxDrawdownAbs : null,
    maxLossStreak: calculateMaxStreaks(rows).maxLoss,
    // A group nobody named is not a finding, whatever its size.
    verdict: key ? verdictOf(known.length, expectancy) : null,
  };
}

const rank = (group) => (!group.key ? 2 : group.verdict === 'small' ? 1 : 0);

/**
 * One row of numbers for each value of a dimension. First the groups with enough
 * trades, from the best expectancy to the worst, then the small ones by size, and
 * last the trades that have no value (key ''). `rated` counts the first kind.
 * `insight` holds the best and the worst of them, or null when there is nothing
 * to compare.
 */
export function breakdownBy({ unit, rows }, dimension) {
  const byKey = new Map();
  for (const row of rows) {
    const key = row.groups[dimension];
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }
  const groups = [...byKey].map(([key, members]) => summarize(key, members, unit)).sort((a, b) => (
    rank(a) - rank(b)
    || (rank(a) === 0 ? b.expectancy - a.expectancy : 0)
    || b.count - a.count
    || a.key.localeCompare(b.key)
  ));

  const rated = groups.filter((group) => rank(group) === 0);
  const best = rated[0];
  const worst = rated[rated.length - 1];
  const insight = rated.length > 1 && best.expectancy - worst.expectancy >= 0.005 ? { best, worst } : null;
  return { groups, rated: rated.length, insight };
}

/** The split to open with: one that already says something, if there is one. */
export function firstDimension(data) {
  const split = dimensionsOf(data).map(({ id }) => ({ id, ...breakdownBy(data, id) }));
  const found = split.find((d) => d.insight) || split.find((d) => d.groups.filter((g) => g.key).length > 1);
  return found ? found.id : 'pair';
}
