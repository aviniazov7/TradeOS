import { initialRiskUsd, isClosedTrade, safePnl, winRateOf } from './calculations';
import { DAY_MS, israelClock, shiftDay, weekStartOf, weeksBetween } from './israelClock';
import { sessionAtHour } from './sessions';
import { effectiveSetups } from './setupStats';
import { coerceTradeDate } from './tradeDates';
import { asStringList } from './tradeLists';

// The weekly summary: what worked, what cost money, and one thing to improve.
// Pure: the page and the Worker's push run this same code, so their numbers
// agree. A trade belongs to the week it closed in, Sunday to Saturday, on
// Israel's clock.

/** How many weeks back a habit is looked for, the summed-up week included. */
export const WEEKLY_WINDOW = 8;
/** Below this many trades in the window it is too early to talk about habits. */
export const WEEKLY_MIN_TRADES = 10;

/** What this file reads from a stored trade. The Worker asks the database for these only. */
export const WEEKLY_TRADE_FIELDS = [
  'status', 'result', 'pnl', 'netPnl', 'pnlFromExchange', 'fees', 'commission', 'swap', 'contract', 'accountCurrency', 'assetClass',
  'pair', 'symbol', 'direction', 'strategy', 'setups', 'trigger', 'session', 'mistakes',
  'entryDate', 'exitDate', 'entryPrice', 'exitPrice', 'quantity', 'positionSize',
  'stopLoss', 'originalStopLoss', 'riskAmount',
];

const FACETS = ['strategy', 'setup', 'pair', 'session', 'direction'];
const MAX_ROWS = 3;
// A row that moved less than this share of the biggest one is noise beside it.
const ROW_SHARE = 0.1;

// A stopped trade often fills a little past the stop. Only a loss beyond 1.1R
// (plus its fees) counts as going through it.
const STOP_SLIPPAGE = 1.1;
const LOSS_STREAK = 2;
const MIN_DAY_LIMIT = 3;

// How often something has to repeat before it is called a habit. A mistake the
// trader marked is already an answer, so it needs less. A market, a session or
// a strategy covers many trades and can lose for a while by chance.
const HABIT = { trades: 5, weeks: 2 };
const MARKED = { trades: 3, weeks: 2 };
const GROUP = { trades: 8, weeks: 3 };
// Below this share of everything lost in the window, it is not the thing to fix.
const HABIT_SHARE = 0.05;

const cents = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const text = (v) => String(v ?? '').trim();
const one = (v) => (v ? [v] : []);
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);

const instant = (value) => coerceTradeDate(value)?.getTime() ?? null;
// A trade with no closing date counts on the day it was opened.
const closedAt = (trade) => instant(trade.exitDate) ?? instant(trade.entryDate);

function toRow(trade, index) {
  const exitAt = closedAt(trade);
  const entryAt = instant(trade.entryDate) ?? exitAt;
  const opened = israelClock(entryAt);
  // An import with a date and no hour is stored at midnight. Its place in the
  // day is unknown, so nothing about hours or order may judge it.
  const timed = !opened.midnight && entryAt % DAY_MS !== 0;
  const day = israelClock(exitAt).day;
  const session = text(trade.session) || (timed ? sessionAtHour(Math.floor(opened.minute / 60)) : '');
  const stop = Number(trade.stopLoss) > 0 || Number(trade.originalStopLoss) > 0 || Number(trade.riskAmount) > 0;
  return {
    trade,
    index,
    entryAt,
    exitAt: Math.max(exitAt, entryAt),
    openDay: opened.day,
    day,
    week: weekStartOf(day),
    timed,
    pnl: safePnl(trade),
    risk: initialRiskUsd(trade),
    fees: Math.max(0, Number(trade.fees) || 0),
    stop,
    values: {
      strategy: one(text(trade.strategy)),
      setup: effectiveSetups(trade),
      pair: one(text(trade.pair || trade.symbol)),
      session: one(session),
      direction: trade.direction === 'long' || trade.direction === 'short' ? [trade.direction] : [],
      mistake: asStringList(trade.mistakes),
    },
  };
}

// The trades that closed in a number of weeks, `week` being the last. Years of
// older trades are dropped by their date before anything is worked out.
function rowsOf(trades, week, weeks) {
  const from = shiftDay(week, -7 * (weeks - 1));
  const since = Date.parse(`${from}T00:00:00Z`) - DAY_MS;
  return (trades || []).filter((t) => isClosedTrade(t) && closedAt(t) >= since).map(toRow)
    .filter((r) => r.week >= from && r.week <= week);
}

/** Every week that has a closed trade, oldest first. */
export function weeksWithTrades(trades) {
  const days = new Set();
  for (const trade of trades || []) {
    const at = isClosedTrade(trade) ? closedAt(trade) : null;
    if (at != null) days.add(israelClock(at).day);
  }
  return [...new Set([...days].map(weekStartOf))].sort();
}

function totalsOf(rows) {
  const wins = rows.filter((r) => r.trade.result === 'win').length;
  const losses = rows.filter((r) => r.trade.result === 'loss').length;
  return {
    trades: rows.length, wins, losses, winRate: winRateOf(wins, losses), net: cents(sum(rows, (r) => r.pnl)),
  };
}

const nameOf = (row) => row.values.pair[0] || '';
const tradeOf = (row, money = row.pnl) => ({
  id: row.trade.id ?? null,
  pair: nameOf(row),
  direction: row.values.direction[0] || '',
  at: row.entryAt,
  timed: row.timed,
  closed: row.day,
  money: cents(money),
});

// ── What worked, what cost money ────────────────────────────────────────────

function groupsOf(rows, by) {
  const groups = new Map();
  for (const row of rows) {
    for (const value of row.values[by]) {
      let group = groups.get(value);
      if (!group) { group = { by, value, rows: [] }; groups.set(value, group); }
      group.rows.push(row);
    }
  }
  return [...groups.values()].map((g) => ({ ...g, ...totalsOf(g.rows) }));
}

// The strongest group of every kind, at most three, the biggest first. One trade
// is not a pattern, and a group that holds the whole week says nothing the total
// does not. A single trade gets its own row only when it moved more than any
// group did.
function rowsFor(week, side) {
  const right = (net) => (side === 'cost' ? net < 0 : net > 0);
  const size = (group) => Math.abs(group.net);
  const found = [];
  for (const by of FACETS) {
    const groups = groupsOf(week, by).filter((g) => right(g.net) && g.trades > 1 && g.trades < week.length);
    if (groups.length) found.push(groups.reduce((a, b) => (size(b) > size(a) ? b : a)));
  }
  const top = [...week].sort((a, b) => (side === 'cost' ? a.pnl - b.pnl : b.pnl - a.pnl))[0];
  const single = top && { by: 'trade', value: nameOf(top), rows: [top], ...totalsOf([top]) };
  if (single && right(single.net) && found.every((g) => size(g) < size(single))) found.push(single);
  const biggest = Math.max(0, ...found.map(size));
  const bySize = (a, b) => size(b) - size(a);
  const rows = found.filter((g) => size(g) >= biggest * ROW_SHARE).sort(bySize);

  // A mistake the trader marked is a reason. Everything else is where it
  // happened. So it always has a row, however little it cost.
  const marked = side === 'cost' ? groupsOf(week, 'mistake').filter((g) => right(g.net)) : [];
  if (marked.length) rows.unshift(marked.reduce((a, b) => (size(b) > size(a) ? b : a)));

  const seen = new Set();
  return rows.filter((g) => {
    const same = g.rows.map((r) => r.index).join();
    return seen.has(same) ? false : seen.add(same);
  }).slice(0, MAX_ROWS).sort(bySize);
}

const plainRow = ({ by, value, trades, wins, losses, winRate, net }) => ({
  by, value, trades, wins, losses, winRate, net,
});
// True when a trade is behind more than one of the rows, so they do not add up.
const shared = (groups) => sum(groups, (g) => g.trades) > new Set(groups.flatMap((g) => g.rows)).size;

// ── One thing to improve ────────────────────────────────────────────────────

// Trades opened after two losses in a row had already closed the same day, and
// trades beyond the usual number for a day. Only what was known at the moment
// of entry counts.
function dayHabits(rows, dayLimit) {
  const byDay = new Map();
  for (const row of rows) {
    if (!row.timed) continue;
    if (!byDay.has(row.openDay)) byDay.set(row.openDay, []);
    byDay.get(row.openDay).push(row);
  }
  const counts = [...byDay.values()].map((list) => list.length).sort((a, b) => a - b);
  const limit = dayLimit || Math.max(MIN_DAY_LIMIT, counts[Math.floor(counts.length / 2)] || 0);

  const afterLosses = [];
  const overtrading = [];
  for (const [day, list] of byDay) {
    const opened = [...list].sort((a, b) => a.entryAt - b.entryAt || a.exitAt - b.exitAt || a.index - b.index);
    const closed = rows.filter((r) => r.day === day && r.timed).sort((a, b) => a.exitAt - b.exitAt || a.index - b.index);
    let next = 0;
    let streak = 0;
    let stopped = false;
    opened.forEach((row, i) => {
      while (!stopped && next < closed.length && closed[next].exitAt <= row.entryAt) {
        const { result } = closed[next].trade;
        next += 1;
        if (result === 'loss') streak += 1;
        else if (result === 'win') streak = 0;
        stopped = streak >= LOSS_STREAK;
      }
      if (stopped) afterLosses.push({ row, money: row.pnl });
      if (i >= limit) overtrading.push({ row, money: row.pnl });
    });
  }
  return { afterLosses, overtrading, limit };
}

// Everything that could be the one thing, each with the trades it touched and
// what each of them cost. `off` is one that means nothing over these trades.
function candidatesOf(rows, dayLimit) {
  const all = (list) => list.map((row) => ({ row, money: row.pnl }));
  const { afterLosses, overtrading, limit } = dayHabits(rows, dayLimit);
  const without = rows.filter((r) => !r.stop);
  return [
    ...groupsOf(rows, 'mistake').map((g) => ({ kind: 'mistake', value: g.value, need: MARKED, hits: all(g.rows) })),
    {
      kind: 'stop',
      need: HABIT,
      hits: rows
        .filter((r) => r.risk > 0 && r.pnl < -(r.risk * STOP_SLIPPAGE + r.fees))
        .map((row) => ({ row, money: row.pnl + row.risk + row.fees })),
    },
    { kind: 'afterLosses', value: LOSS_STREAK, need: HABIT, hits: afterLosses },
    { kind: 'overtrading', value: limit, need: HABIT, hits: overtrading },
    // When most trades have no stop, it is not written down rather than missing.
    { kind: 'noStop', need: HABIT, hits: all(without), off: without.length * 2 > rows.length },
    ...['pair', 'session', 'strategy'].flatMap((kind) => groupsOf(rows, kind).map((g) => ({
      kind, value: g.value, need: GROUP, group: true, hits: all(g.rows), off: g.trades === rows.length,
    }))),
  ];
}

function measure(candidate, week) {
  const weeks = new Map();
  for (const { row, money } of candidate.hits) weeks.set(row.week, (weeks.get(row.week) || 0) + money);
  const nets = [...weeks.values()].map(cents);
  const now = candidate.hits.filter(({ row }) => row.week === week);
  return {
    ...candidate,
    now,
    weekMoney: cents(sum(now, (h) => h.money)),
    money: cents(sum(candidate.hits, (h) => h.money)),
    badWeeks: nets.filter((n) => n < 0).length,
    goodWeeks: nets.filter((n) => n > 0).length,
    activeWeeks: nets.length,
  };
}

const describe = (c, repeats) => ({
  kind: c.kind,
  value: c.value ?? null,
  repeats,
  week: { trades: c.now.length, money: c.weekMoney },
  window: { trades: c.hits.length, money: c.money, badWeeks: c.badWeeks, activeWeeks: c.activeWeeks },
  list: [...c.now].sort((a, b) => a.money - b.money).slice(0, 3).map(({ row, money }) => tradeOf(row, money)),
});

/**
 * One thing, not a list. First a habit that keeps coming back and cost money
 * this week too, the most expensive one. Then a market, session or strategy
 * that keeps losing. Then a mistake marked this week. With none of these, what
 * is missing from the journal, and if nothing is, that there is nothing.
 */
function improvementOf(rows, week) {
  const thisWeek = rows.filter((r) => r.week === week);
  const lost = Math.abs(sum(rows.filter((r) => r.pnl < 0), (r) => r.pnl));
  const costly = candidatesOf(rows).map((c) => measure(c, week))
    .filter((c) => !c.off && c.now.length && c.weekMoney < 0 && c.money < 0)
    .sort((a, b) => a.money - b.money);
  const repeats = costly.filter((c) => c.hits.length >= c.need.trades && c.badWeeks >= c.need.weeks
    && c.badWeeks > c.goodWeeks && Math.abs(c.money) >= lost * HABIT_SHARE);

  const habit = repeats.find((c) => !c.group) || repeats.find((c) => c.group);
  if (habit) return describe(habit, true);
  const marked = costly.find((c) => c.kind === 'mistake');
  if (marked) return describe(marked, false);

  const missing = (kind, trades) => ({
    kind, value: null, repeats: false, week: { trades, money: 0 }, window: null, list: [],
  });
  const noStop = thisWeek.filter((r) => !r.stop).length;
  if (thisWeek.length >= 2 && noStop * 2 >= thisWeek.length) return missing('missingStop', noStop);
  const noStrategy = thisWeek.filter((r) => !r.values.strategy.length && !r.values.setup.length).length;
  if (thisWeek.length >= 2 && noStrategy * 2 >= thisWeek.length) return missing('missingStrategy', noStrategy);
  return missing(rows.length < WEEKLY_MIN_TRADES ? 'early' : 'none', 0);
}

/**
 * @param {object[]} trades every trade of the user, from all journals
 * @param {object}   options
 * @param {string}   options.week   the week's Sunday, 'YYYY-MM-DD'
 * @param {string}   options.today  the current day in Israel; a week that is not over is summed up to it
 * @param {number}   [options.weeks] how many weeks the trades cover, when it is fewer than the window
 */
export function buildWeeklySummary(trades, { week, today, weeks = WEEKLY_WINDOW }) {
  const rows = rowsOf(trades, week, weeks);
  const thisWeek = rows.filter((r) => r.week === week);
  const before = rows.filter((r) => r.week === shiftDay(week, -7));
  const end = shiftDay(week, 6);
  const ordered = [...thisWeek].sort((a, b) => b.pnl - a.pnl);
  const [top] = ordered;
  const bottom = ordered[ordered.length - 1];
  const worked = rowsFor(thisWeek, 'worked');
  const cost = rowsFor(thisWeek, 'cost');

  return {
    week,
    end,
    // The last day the numbers cover.
    through: today && today < end && today >= week ? today : end,
    finished: !today || today > end,
    weeks,
    windowTrades: rows.length,
    ...totalsOf(thisWeek),
    previous: before.length ? totalsOf(before) : null,
    days: Array.from({ length: 7 }, (_, i) => {
      const day = shiftDay(week, i);
      const list = thisWeek.filter((r) => r.day === day);
      return { day, trades: list.length, net: cents(sum(list, (r) => r.pnl)) };
    }),
    best: top?.pnl > 0 ? tradeOf(top) : null,
    worst: bottom?.pnl < 0 ? tradeOf(bottom) : null,
    worked: worked.map(plainRow),
    cost: cost.map(plainRow),
    shared: { worked: shared(worked), cost: shared(cost) },
    improve: thisWeek.length ? improvementOf(rows, week) : null,
  };
}

/**
 * Last week's one thing: did it happen again this week? Null when last week
 * had none, or it was about something missing from the journal.
 */
export function weeklyFollowUp(trades, { week, weeks = WEEKLY_WINDOW }) {
  const before = shiftDay(week, -7);
  // Last week looked at its own window, which opens a week earlier.
  const rows = rowsOf(trades, week, weeks + 1);
  const past = rows.filter((r) => r.week <= before);
  if (!past.some((r) => r.week === before)) return null;
  const asked = improvementOf(past, before);
  if (!asked.list.length) return null;
  const again = candidatesOf(rows, asked.kind === 'overtrading' ? asked.value : 0)
    .find((c) => c.kind === asked.kind && (c.value ?? null) === asked.value);
  const now = (again?.hits || []).filter(({ row }) => row.week === week);
  return { kind: asked.kind, value: asked.value, trades: now.length, money: cents(sum(now, (h) => h.money)) };
}

/** How many full weeks up to `week` a list covers when its oldest closing or entry was at `oldest`. */
export function fullWeeksSince(oldest, week) {
  return weeksBetween(shiftDay(weekStartOf(israelClock(oldest).day), 7), week) + 1;
}
