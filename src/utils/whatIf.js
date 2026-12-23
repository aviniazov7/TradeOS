import { computeDrawdown, initialRiskUsd, isClosedTrade, safePnl, winRateOf } from './calculations';
import { sessionAtHour } from './sessions';
import { effectiveSetups, setupLabel } from './setupStats';
import { mistakeLabel, tagLabel } from './tagMistakeStats';
import { isolateLtr } from './formatters';
import { asStringList } from './tradeLists';

// "מה היה קורה אם": walk the closed trades in the order they were opened, as if
// a rule had been on from the first one, and compare the money. Pure: no React,
// no Firestore.
//
// A rule may use only what was known at the moment of entry. "Stop after two
// losses" looks at trades that had already CLOSED when the next one opened, and
// a trade the rule skipped never counts towards it. Days and hours are Israel
// time, the clock the journal's own risk rules use.

/** Fewer affected trades than this is a coincidence, not a finding. */
export const WHAT_IF_MIN_AFFECTED = 5;
/** Below this many closed trades no rule is suggested. One can still be picked. */
export const WHAT_IF_MIN_TRADES = 20;
export const WHAT_IF_MAX_WITHOUT = 12;

// A stopped trade often fills a little past the stop, and that is not a broken
// rule. Only a loss beyond 1.1R (plus its fees) counts as ignoring the stop.
const STOP_SLIPPAGE = 1.1;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

const WEEKDAY_LABELS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DIRECTION_LABELS = { long: 'לונג', short: 'שורט' };

/** What a trade can be left out by. `prefix` goes between "בלי" and the value. */
export const WHAT_IF_FACETS = [
  { by: 'pair', title: 'נכס', prefix: '' },
  { by: 'direction', title: 'כיוון', prefix: '' },
  { by: 'weekday', title: 'יום כניסה', prefix: 'יום ' },
  { by: 'session', title: 'סשן', prefix: 'סשן ' },
  { by: 'strategy', title: 'אסטרטגיה', prefix: 'האסטרטגיה ' },
  { by: 'setup', title: 'טריגר', prefix: 'הטריגר ' },
  { by: 'timeframe', title: 'טווח זמן', prefix: 'טווח זמן ' },
  { by: 'tag', title: 'תגית', prefix: 'התגית ' },
  { by: 'mistake', title: 'טעות', prefix: 'הטעות ' },
];
const FACET = Object.fromEntries(WHAT_IF_FACETS.map((f) => [f.by, f]));

const israelFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jerusalem',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
});
const offsets = new Map();

// How far Israel's clock is ahead of UTC at a whole hour. Asking the formatter
// is the slow part of this file, so every answer is kept.
function offsetAtHour(hour) {
  let offset = offsets.get(hour);
  if (offset === undefined) {
    const part = {};
    for (const { type, value } of israelFormat.formatToParts(hour)) part[type] = Number(value);
    offset = Date.UTC(part.year, part.month - 1, part.day, part.hour % 24) - hour;
    offsets.set(hour, offset);
  }
  return offset;
}

// Two questions cover a whole day, except on the two days a year the clock moves.
function israelOffset(ms) {
  const day = Math.floor(ms / DAY_MS) * DAY_MS;
  const morning = offsetAtHour(day);
  return morning === offsetAtHour(day + 23 * HOUR_MS) ? morning : offsetAtHour(Math.floor(ms / HOUR_MS) * HOUR_MS);
}

function israelClock(ms) {
  const local = ms + israelOffset(ms);
  const date = new Date(local);
  return {
    day: date.toISOString().slice(0, 10),
    weekday: date.getUTCDay(),
    minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    midnight: local % DAY_MS === 0,
  };
}

function instant(value) {
  if (!value) return null;
  let d = value;
  if (typeof d.toDate === 'function') d = d.toDate();
  else if (!(d instanceof Date)) d = new Date(d);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

const cents = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const text = (v) => String(v ?? '').trim();
const one = (v) => (v ? [v] : []);

/** Minutes after midnight for "HH:MM", or null. */
function clockMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text(value));
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour > 23 || minute > 59 ? null : hour * 60 + minute;
}

// The end is not included, and a window may cross midnight. Same as the
// journal's trading-hours rule.
function insideHours(minute, { start, end }) {
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

function toRow(trade, index) {
  const exitAt = instant(trade.exitDate) ?? instant(trade.entryDate);
  const entryAt = instant(trade.entryDate) ?? exitAt;
  const entry = entryAt == null ? null : israelClock(entryAt);
  // An import with a date and no hour is stored at midnight. Its place in the
  // day is unknown, so no rule about hours or order may judge it.
  const dateOnly = entry == null || entry.midnight || entryAt % DAY_MS === 0;
  const session = text(trade.session) || (dateOnly ? '' : sessionAtHour(Math.floor(entry.minute / 60)));
  return {
    trade,
    index,
    entryAt: entryAt ?? 0,
    exitAt: Math.max(exitAt ?? 0, entryAt ?? 0),
    day: entry?.day || '',
    closeDay: exitAt == null ? '' : israelClock(exitAt).day,
    minute: entry?.minute ?? 0,
    timed: !dateOnly,
    pnl: safePnl(trade),
    result: trade.result,
    risk: initialRiskUsd(trade),
    fees: Math.max(0, Number(trade.fees) || 0),
    values: {
      pair: one(text(trade.pair || trade.symbol)),
      direction: DIRECTION_LABELS[trade.direction] ? [trade.direction] : [],
      weekday: entry ? [String(entry.weekday)] : [],
      session: one(session),
      strategy: one(text(trade.strategy)),
      setup: effectiveSetups(trade),
      timeframe: one(text(trade.timeframe)),
      tag: asStringList(trade.tags),
      mistake: asStringList(trade.mistakes),
    },
  };
}

/** Closed trades, once by entry (the order rules see) and once by exit (the order money came in). */
export function buildWhatIfBook(trades) {
  const rows = (trades || []).filter(isClosedTrade).map(toRow)
    .sort((a, b) => a.entryAt - b.entryAt || a.exitAt - b.exitAt || a.index - b.index);
  const byExit = rows.map((_, i) => i).sort((a, b) => rows[a].exitAt - rows[b].exitAt || a - b);
  return { rows, byExit };
}

export function emptyWhatIfRules() {
  return {
    lossStreak: { on: false, count: 2 },
    dayLoss: { on: false, amount: null },
    dayWin: { on: false, amount: null },
    dayTrades: { on: false, count: 3 },
    hours: { on: false, start: '09:00', end: '18:00' },
    stop: { on: false },
    fixedRisk: { on: false, amount: null },
    without: [],
  };
}

const positive = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Whatever was saved, as a rules object this version can run. */
export function normalizeWhatIfRules(saved) {
  const base = emptyWhatIfRules();
  if (!saved || typeof saved !== 'object') return base;
  for (const key of ['lossStreak', 'dayTrades']) {
    const count = positive(saved[key]?.count);
    base[key] = { on: saved[key]?.on === true, count: count ? Math.min(99, Math.round(count)) : base[key].count };
  }
  for (const key of ['dayLoss', 'dayWin', 'fixedRisk']) {
    base[key] = { on: saved[key]?.on === true, amount: positive(saved[key]?.amount) };
  }
  for (const side of ['start', 'end']) {
    if (clockMinutes(saved.hours?.[side]) != null) base.hours[side] = text(saved.hours[side]);
  }
  base.hours.on = saved.hours?.on === true;
  base.stop.on = saved.stop?.on === true;
  const seen = new Set();
  for (const item of Array.isArray(saved.without) ? saved.without : []) {
    const value = text(item?.value);
    const key = `${item?.by}:${value}`;
    if (!FACET[item?.by] || !value || seen.has(key)) continue;
    seen.add(key);
    base.without.push({ by: item.by, value });
    if (base.without.length >= WHAT_IF_MAX_WITHOUT) break;
  }
  return base;
}

// The rules as numbers. A switch that is on without a usable value is off.
function readRules(rules) {
  const value = (rule, field) => (rule?.on === true ? positive(rule[field]) : null);
  const start = rules?.hours?.on === true ? clockMinutes(rules.hours.start) : null;
  const end = rules?.hours?.on === true ? clockMinutes(rules.hours.end) : null;
  return {
    lossStreak: value(rules?.lossStreak, 'count'),
    dayLoss: value(rules?.dayLoss, 'amount'),
    dayWin: value(rules?.dayWin, 'amount'),
    dayTrades: value(rules?.dayTrades, 'count'),
    hours: start != null && end != null && start !== end ? { start, end } : null,
    stop: rules?.stop?.on === true,
    risk: value(rules?.fixedRisk, 'amount'),
    without: (rules?.without || []).filter((w) => FACET[w?.by] && w.value),
  };
}

/** How many rules are really working right now. */
export function countActiveRules(rules) {
  const r = readRules(rules);
  return [r.lossStreak, r.dayLoss, r.dayWin, r.dayTrades, r.hours, r.stop, r.risk].filter(Boolean).length + r.without.length;
}

function withoutValue(row, { by, value }) {
  return row.values[by].includes(value);
}

function adjustedPnl(row, r) {
  let pnl = row.pnl;
  if (!(row.risk > 0)) return pnl;
  if (r.stop && pnl < -(row.risk * STOP_SLIPPAGE + row.fees)) pnl = -(row.risk + row.fees);
  if (r.risk) pnl *= r.risk / row.risk;
  return pnl;
}

// Runs the rules over the book. `skip[i]` says which rule kept trade i from
// being opened (null when it was taken) and `pnl[i]` is what it would have made.
function simulate({ rows }, r) {
  const days = new Map();
  const dayOf = (key) => {
    let day = days.get(key);
    if (!day) { day = { net: 0, streak: 0, opened: 0 }; days.set(key, day); }
    return day;
  };
  const running = [];
  const settleUntil = (at) => {
    while (running.length && running[0].exitAt <= at) {
      const { row, pnl } = running.shift();
      const day = dayOf(row.closeDay);
      day.net += pnl;
      if (row.result === 'loss') day.streak += 1;
      else if (row.result === 'win') day.streak = 0;
    }
  };
  const ordered = r.lossStreak || r.dayLoss || r.dayWin || r.dayTrades;
  const skip = new Array(rows.length).fill(null);
  const pnl = new Array(rows.length).fill(0);

  rows.forEach((row, i) => {
    const without = r.without.find((w) => withoutValue(row, w));
    if (without) { skip[i] = `without:${without.by}:${without.value}`; return; }
    if (row.timed) {
      if (r.hours && !insideHours(row.minute, r.hours)) { skip[i] = 'hours'; return; }
      if (ordered) {
        settleUntil(row.entryAt);
        const day = dayOf(row.day);
        if (r.lossStreak && day.streak >= r.lossStreak) skip[i] = 'lossStreak';
        else if (r.dayLoss && day.net <= -r.dayLoss) skip[i] = 'dayLoss';
        else if (r.dayWin && day.net >= r.dayWin) skip[i] = 'dayWin';
        else if (r.dayTrades && day.opened >= r.dayTrades) skip[i] = 'dayTrades';
        if (skip[i]) return;
        day.opened += 1;
      }
    }
    pnl[i] = adjustedPnl(row, r);
    if (ordered && row.timed) {
      const at = running.findIndex((open) => open.exitAt > row.exitAt);
      const open = { row, pnl: pnl[i], exitAt: row.exitAt };
      if (at < 0) running.push(open); else running.splice(at, 0, open);
    }
  });
  return { skip, pnl };
}

function summarize(list) {
  let net = 0;
  let wins = 0;
  let losses = 0;
  let won = 0;
  let lost = 0;
  for (const { row, pnl } of list) {
    net += pnl;
    if (row.result === 'win') wins += 1;
    else if (row.result === 'loss') losses += 1;
    if (pnl > 0) won += pnl;
    else lost -= pnl;
  }
  return {
    trades: list.length,
    wins,
    losses,
    winRate: winRateOf(wins, losses),
    net: cents(net),
    average: list.length ? cents(net / list.length) : 0,
    profitFactor: lost > 0 ? won / lost : (won > 0 ? Infinity : 0),
    maxDrawdown: cents(computeDrawdown(list.map((x) => x.pnl)).maxDrawdownAbs),
  };
}

// Money the rules changed in the first half of the trades, and in the second.
// A rule that paid in only one of them may be luck.
function halfDeltas({ rows, byExit }, { skip, pnl }) {
  const middle = Math.floor(byExit.length / 2);
  const sums = [0, 0];
  byExit.forEach((i, n) => { sums[n < middle ? 0 : 1] += (skip[i] ? 0 : pnl[i]) - rows[i].pnl; });
  return sums.map(cents);
}

/**
 * Running total of the money, real and with the rules. One point per day, or
 * one per trade when there are only a few days.
 */
function curveOf({ rows, byExit }, { skip, pnl }) {
  const points = [];
  const days = new Set(byExit.map((i) => rows[i].closeDay));
  const daily = days.size >= 10;
  let actual = 0;
  let rules = 0;
  byExit.forEach((i, n) => {
    const row = rows[i];
    actual += row.pnl;
    if (!skip[i]) rules += pnl[i];
    const last = points[points.length - 1];
    const point = { key: daily ? row.closeDay : String(n + 1), day: row.closeDay, actual: cents(actual), rules: cents(rules) };
    if (daily && last?.key === point.key) points[points.length - 1] = point;
    else points.push(point);
  });
  return points;
}

/** The whole comparison for the rules that are on. */
export function runWhatIf(book, rules) {
  const { rows, byExit } = book;
  const r = readRules(rules);
  const outcome = simulate(book, r);
  const { skip, pnl } = outcome;
  const kept = [];
  const real = [];
  const skipped = [];
  const changed = [];
  byExit.forEach((i) => {
    const row = rows[i];
    real.push({ row, pnl: row.pnl });
    if (skip[i]) { skipped.push({ trade: row.trade, pnl: row.pnl, by: skip[i], day: row.day }); return; }
    kept.push({ row, pnl: pnl[i] });
    if (Math.abs(pnl[i] - row.pnl) >= 0.005) changed.push({ trade: row.trade, from: row.pnl, to: cents(pnl[i]), day: row.day });
  });
  const actual = summarize(real);
  const after = summarize(kept);
  const needsClock = Boolean(r.lossStreak || r.dayLoss || r.dayWin || r.dayTrades || r.hours);
  const needsStop = Boolean(r.stop || r.risk);
  return {
    active: countActiveRules(rules),
    actual,
    after,
    delta: cents(after.net - actual.net),
    skipped,
    changed,
    affected: skipped.length + changed.length,
    halves: halfDeltas(book, outcome),
    // Trades a rule could not judge. They stay in, unchanged, on both sides.
    noClock: needsClock ? rows.filter((row) => !row.timed).length : 0,
    noStop: needsStop ? rows.filter((row) => !(row.risk > 0)).length : 0,
    curve: curveOf(book, outcome),
  };
}

/** How far the result can be trusted: 'few' | 'both' | 'one' | 'none'. */
export function whatIfTrust({ affected, delta, halves }) {
  if (affected === 0 || delta === 0) return 'none';
  if (affected < WHAT_IF_MIN_AFFECTED) return 'few';
  return halves.every((h) => (delta > 0 ? h > 0 : h < 0)) ? 'both' : 'one';
}

export function facetLabel(by, value) {
  if (by === 'direction') return DIRECTION_LABELS[value] || value;
  if (by === 'weekday') return WEEKDAY_LABELS[Number(value)] || value;
  if (by === 'setup') return setupLabel(value);
  if (by === 'tag') return tagLabel(value);
  if (by === 'mistake') return mistakeLabel(value);
  return value;
}

export function withoutLabel({ by, value }) {
  return `בלי ${FACET[by]?.prefix || ''}${facetLabel(by, value)}`;
}

const usd = (v) => isolateLtr(`$${Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);

/** The rules that are working, each as a short Hebrew sentence. */
export function whatIfLabels(rules) {
  const r = readRules(rules);
  return [
    r.lossStreak && (r.lossStreak === 1 ? 'לעצור ביום אחרי הפסד אחד' : `לעצור ביום אחרי ${r.lossStreak} הפסדים ברצף`),
    r.dayLoss && `לעצור אחרי הפסד יומי של ${usd(r.dayLoss)}`,
    r.dayWin && `לעצור אחרי רווח יומי של ${usd(r.dayWin)}`,
    r.dayTrades && (r.dayTrades === 1 ? 'רק עסקה אחת ביום' : `עד ${r.dayTrades} עסקאות ביום`),
    r.hours && `רק בין ${rules.hours.start} ל-${rules.hours.end}`,
    r.stop && 'לכבד את הסטופ',
    r.risk && `סיכון קבוע של ${usd(r.risk)} בכל עסקה`,
    ...r.without.map(withoutLabel),
  ].filter(Boolean);
}

const sameWithout = (a, b) => a.by === b.by && a.value === b.value;

/** True when everything a suggestion turns on is on right now. */
export function hasWhatIfPatch(rules, patch) {
  return Object.entries(patch).every(([key, value]) => (key === 'without'
    ? value.every((w) => rules.without.some((x) => sameWithout(x, w)))
    : Object.entries(value).every(([field, v]) => rules[key][field] === v)));
}

/** Turns a suggestion on, or off again, and leaves the other rules as they are. */
export function toggleWhatIfPatch(rules, patch) {
  const off = hasWhatIfPatch(rules, patch);
  const next = { ...rules };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'without') {
      const rest = rules.without.filter((x) => !value.some((w) => sameWithout(x, w)));
      next.without = off ? rest : [...rest, ...value].slice(-WHAT_IF_MAX_WITHOUT);
    } else {
      next[key] = off ? { ...rules[key], on: false } : { ...rules[key], ...value };
    }
  }
  return next;
}

/** Everything that can be left out, worst money first, grouped by kind. */
export function whatIfWithoutOptions({ rows }) {
  return WHAT_IF_FACETS.map(({ by, title }) => {
    const buckets = new Map();
    for (const row of rows) {
      for (const value of new Set(row.values[by])) {
        const bucket = buckets.get(value) || { by, value, label: facetLabel(by, value), trades: 0, pnl: 0 };
        bucket.trades += 1;
        bucket.pnl += row.pnl;
        buckets.set(value, bucket);
      }
    }
    // Leaving out something every trade has leaves nothing to compare.
    const values = [...buckets.values()].filter((b) => b.trades < rows.length)
      .map((b) => ({ ...b, pnl: cents(b.pnl) }))
      .sort((a, b) => a.pnl - b.pnl || b.trades - a.trades || a.label.localeCompare(b.label));
    return { by, title, values };
  }).filter((group) => group.values.length);
}

// A round number near `v`, so a rule reads "$200" and not "$193.48".
function roundAmount(v) {
  if (!(v > 0)) return null;
  const size = 10 ** Math.floor(Math.log10(v));
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  return cents(steps.reduce((best, s) => (Math.abs(s * size - v) < Math.abs(best * size - v) ? s : best)) * size);
}

const mean = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : 0);

/** Starting values for the amount fields, taken from this trader's own trades. */
export function whatIfAmounts({ rows }) {
  const loss = Math.abs(mean(rows.filter((row) => row.pnl < 0).map((row) => row.pnl)));
  const win = mean(rows.filter((row) => row.pnl > 0).map((row) => row.pnl));
  const risk = mean(rows.filter((row) => row.risk > 0).map((row) => row.risk));
  return {
    dayLoss: roundAmount(loss * 2) || 100,
    dayWin: roundAmount(win * 2) || 100,
    // Not rounded far: a higher risk would raise the profit all by itself.
    fixedRisk: risk >= 20 ? Math.round(risk) : (cents(risk) || 50),
    averageLoss: loss,
    averageWin: win,
  };
}

function candidates(book) {
  const { dayLoss, dayWin, fixedRisk, averageLoss, averageWin } = whatIfAmounts(book);
  const amounts = (base, times) => [...new Set(times.map((x) => roundAmount(base * x)).filter(Boolean))];
  const list = [];
  const add = (kind, patch) => list.push({ kind, patch });
  for (const count of [1, 2, 3, 4]) add('lossStreak', { lossStreak: { on: true, count } });
  for (const count of [1, 2, 3, 4, 5]) add('dayTrades', { dayTrades: { on: true, count } });
  for (const amount of [...new Set([dayLoss, ...amounts(averageLoss, [1.5, 3])])]) add('dayLoss', { dayLoss: { on: true, amount } });
  for (const amount of [...new Set([dayWin, ...amounts(averageWin, [1, 3])])]) add('dayWin', { dayWin: { on: true, amount } });
  add('stop', { stop: { on: true } });
  add('fixedRisk', { fixedRisk: { on: true, amount: fixedRisk } });
  for (const { by, values } of whatIfWithoutOptions(book)) {
    for (const v of values) {
      if (v.pnl < 0 && v.trades >= WHAT_IF_MIN_AFFECTED) add(by, { without: [{ by, value: v.value }] });
    }
  }
  return list;
}

/**
 * The rules that would have helped this trader most, one per kind.
 *
 * Trading less always "helps" a losing account, so a rule is offered only when
 * the trades it removes were worse than the ones it keeps, when it removes no
 * more than half of them, and when it paid in both halves of the period.
 */
export function suggestWhatIfRules(book, limit = 4) {
  const { rows } = book;
  if (rows.length < WHAT_IF_MIN_TRADES) return [];
  const turnover = rows.reduce((s, row) => s + Math.abs(row.pnl), 0);
  const best = new Map();
  for (const { kind, patch } of candidates(book)) {
    const outcome = simulate(book, readRules({ ...emptyWhatIfRules(), ...patch }));
    let removed = 0;
    let removedPnl = 0;
    let keptPnl = 0;
    let changed = 0;
    let delta = 0;
    const touched = [];
    rows.forEach((row, i) => {
      if (outcome.skip[i]) { removed += 1; removedPnl += row.pnl; delta -= row.pnl; touched.push(i); return; }
      keptPnl += row.pnl;
      const change = outcome.pnl[i] - row.pnl;
      if (Math.abs(change) >= 0.005) { changed += 1; delta += change; touched.push(i); }
    });
    if (removed + changed < WHAT_IF_MIN_AFFECTED || removed > rows.length / 2) continue;
    if (delta < turnover * 0.01) continue;
    if (removed && removedPnl / removed >= keptPnl / (rows.length - removed)) continue;
    if (!halfDeltas(book, outcome).every((h) => h > 0)) continue;
    if (delta > (best.get(kind)?.delta ?? 0)) {
      best.set(kind, { kind, patch, delta: cents(delta), skipped: removed, changed, touched: touched.join() });
    }
  }
  const seen = new Set();
  return [...best.values()].sort((a, b) => b.delta - a.delta).filter((s) => {
    if (seen.has(s.touched)) return false;
    seen.add(s.touched);
    return true;
  }).slice(0, limit).map(({ kind, patch, delta, skipped, changed }) => ({ kind, patch, delta, skipped, changed }));
}
