// What the simulator's AI is told about the screen. Only percents, R and
// average candles: with a date or a real price a language model can recognise
// the period, and then it knows what came next.

import { parseSections } from './aiReportSections';
import { sessionForDate } from './backtestForm';
import { calculateMaxStreaks, winRateOf } from './calculations';
import { clockText } from './clockTime';
import { exitRows, inR, plannedR } from './replayDraft';
import { bankedR, bestR, stopKind, worstR } from './replayEngine';
import { atr, ema, rsi } from './replayIndicators';
import { levelLines, replayLevels } from './replayLevels';
import { TF_MS, bucketEnd } from './replayMarket';

const MIN_CANDLES = 25;
const MAX_LEVELS = 8;
/** A summary of fewer trades says nothing. */
export const MIN_RUN_TRADES = 3;

/**
 * gives: what the answer is good for.
 * titles: what its three parts are called for this question.
 */
export const COACH_QUESTIONS = [
  { id: 'market', label: 'מה מצב השוק עכשיו?', gives: 'מה המגמה, איפה הרמות ולמה לחכות', titles: ['מה ברור', 'מה לא ברור', 'למה לחכות'] },
  { id: 'setup', label: 'בדוק את העסקה שלי', gives: 'לפני הכניסה: מה טוב, מה מסוכן ומה לשנות', titles: ['מה טוב בעסקה', 'מה מסוכן בה', 'מה לשנות'] },
  { id: 'trade', label: 'תחקר את העסקה האחרונה', gives: 'מה עשית טוב ומה לשפר בעסקה הבאה', titles: ['מה עשית טוב', 'מה פחות טוב', 'לעסקה הבאה'] },
  { id: 'run', label: 'סכם את הסימולציה', gives: 'מה עובד לך, מה לא ועל מה להתאמן', titles: ['מה עובד', 'מה לא עובד', 'לסימולציה הבאה'] },
];
const PARTS = ['חוזקות', 'חולשות', 'המלצות לפעולה'];
const TONES = ['good', 'bad', 'next'];

/** The answer as [{ title, tone, bullets }]. One untitled part when it came in another shape. */
export function coachSections(question, text) {
  const { titles } = COACH_QUESTIONS.find((q) => q.id === question);
  const parts = parseSections(text).filter((p) => PARTS.includes(p.title));
  if (!parts.length) return [{ title: '', tone: 'next', bullets: text.split('\n').map((line) => line.trim()).filter(Boolean) }];
  return parts.map((p) => ({ title: titles[PARTS.indexOf(p.title)], tone: TONES[PARTS.indexOf(p.title)], bullets: p.bullets }));
}

/** The answer as plain text, to keep with the trade. */
export const coachNote = (sections) => ['תחקור AI', ...sections.map((s) => [s.title && `${s.title}:`, ...s.bullets.map((b) => `• ${b}`)].filter(Boolean).join('\n'))]
  .join('\n').replace(/\*\*/g, '');

const r1 = (n) => Number(n.toFixed(1));
const r2 = (n) => Number(n.toFixed(2));
const percent = (share) => Number((share * 100).toFixed(Math.abs(share) < 0.01 ? 3 : 2));
const mean = (list) => (list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : 0);
const highest = (candles) => Math.max(...candles.map((c) => c.h));
const lowest = (candles) => Math.min(...candles.map((c) => c.l));

/** The average candle, in price. Null without enough of them. */
const candleSize = (candles) => (candles.length < MIN_CANDLES ? null : atr(candles, 14).at(-1) || null);

/** One chart in numbers, or null. forming: its last candle has not closed yet. */
export function chartFacts(candles, forming = false) {
  const size = candleSize(candles);
  if (!size) return null;
  const closes = candles.map((c) => c.c);
  const price = closes.at(-1);
  const average = ema(closes, 50);
  const slope = average.at(-11) == null ? null : (average.at(-1) - average.at(-11)) / size;
  const [low, high] = [lowest(candles.slice(-50)), highest(candles.slice(-50))];
  const [older, newer] = [candles.slice(-40, -20), candles.slice(-20)];
  const volumes = (forming ? candles.slice(0, -1) : candles).slice(-21).map((c) => c.v || 0);
  const usual = mean(volumes.slice(0, -1));
  const facts = {
    atrPct: percent(size / price),
    rsi14: Math.round(rsi(closes, 14).at(-1)),
    rangePosition: Math.round(((price - low) / (high - low)) * 100),
    change20Pct: percent(price / candles.at(-21).c - 1),
    // [body, upper wick, lower wick] in average candles. A falling body is negative.
    lastCandles: candles.slice(-6).map((c) => [c.c - c.o, c.h - Math.max(c.o, c.c), Math.min(c.o, c.c) - c.l].map((n) => r1(n / size))),
  };
  if (forming) facts.lastCandleStillOpen = true;
  if (usual > 0) facts.volumeVsAverage = r1(volumes.at(-1) / usual);
  if (older.length === 20) {
    facts.highs = highest(newer) > highest(older) ? 'higher' : 'lower';
    facts.lows = lowest(newer) > lowest(older) ? 'higher' : 'lower';
  }
  if (slope !== null) {
    facts.vsEma50Pct = percent(price / average.at(-1) - 1);
    facts.ema50 = Math.abs(slope) < 0.5 ? 'flat' : slope > 0 ? 'rising' : 'falling';
    const side = Math.sign(facts.vsEma50Pct);
    facts.trend = facts.ema50 !== 'flat' && side === Math.sign(slope) ? (side > 0 ? 'up' : 'down') : 'mixed';
  }
  return facts;
}

/**
 * The screen at one moment.
 * @param replay  the running replay
 * @param at      now, or when a trade was opened. Later candles are never read
 * @param lines   levels in price: [{ text, price }]
 * @param tf      the timeframe a trade's stop is measured on
 */
function readScreen(replay, { at, price, timeframes, lines, tf }) {
  const { kind, symbol } = replay.market;
  const when = new Date(at);
  const charts = {};
  for (const x of [...new Set(timeframes)].sort((a, b) => TF_MS[b] - TF_MS[a])) {
    const candles = replay.candles(x, 0, at);
    const facts = chartFacts(candles, candles.length > 0 && bucketEnd(candles.at(-1).t, x, kind) > at);
    if (facts) charts[x] = facts;
  }
  const nearest = [...lines].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, MAX_LEVELS);
  return {
    size: candleSize(replay.candles(tf, 0, at)),
    lines: nearest,
    facts: {
      asset: `${symbol} (${kind})`,
      when: { weekday: when.toLocaleDateString('en-US', { weekday: 'long' }), time: clockText(when.getHours() * 60 + when.getMinutes()), session: sessionForDate(when) },
      charts,
      levels: nearest.map((line) => ({ name: line.text, distancePct: percent(line.price / price - 1) })),
    },
  };
}

// Where the levels and the trends stand for one trade.
function around(trade, risk, { size, lines, facts }) {
  const reach = Math.max(3, ...exitRows(trade).map((t) => t.r));
  const wanted = trade.direction === 'long' ? 'up' : 'down';
  return {
    stopPct: percent(risk / trade.entry),
    stopInAtr: size ? r1(risk / size) : null,
    trend: Object.fromEntries(Object.entries(facts.charts).filter(([, c]) => c.trend).map(([tf, c]) => [tf, c.trend === 'mixed' ? 'mixed' : c.trend === wanted ? 'with' : 'against'])),
    levelsInR: lines.map((line) => ({ name: line.text, r: inR(trade, line.price) })).filter(({ r }) => r > -2 && r < reach + 1).sort((a, b) => a.r - b.r),
  };
}

/**
 * An order being prepared, a waiting one, or an open trade.
 * @param stage 'preparing' | 'waiting' | 'open'
 */
function planFacts(trade, stage, { price, clock, tags, screen }) {
  const rows = exitRows(trade);
  const risk = trade.risk ?? Math.abs(trade.entry - trade.stop);
  const type = trade.type || trade.orderType;
  return {
    stage,
    direction: trade.direction,
    strategy: tags.strategy || null,
    trigger: tags.trigger || null,
    entry: type,
    ...(stage !== 'open' && type !== 'market' ? { entryDistancePct: percent(trade.entry / price - 1) } : {}),
    ...around(trade, risk, screen),
    targets: rows.map((t) => ({ r: t.r, percent: t.percent })),
    ...(stage === 'open' ? {
      nowR: inR(trade, price),
      bankedR: r2(bankedR(trade)),
      openPercent: Math.round(trade.left * 100),
      stopIs: { stop: 'at its first place', breakeven: 'at the entry', trail: 'in profit' }[stopKind(trade)],
      bestR: r2(bestR(trade)),
      worstR: r2(worstR(trade)),
      heldMinutes: Math.round((clock - trade.entryAt) / 60000),
    } : { plannedR: plannedR(rows), stopMovesToEntryAfterFirstTarget: trade.targets.some((t) => t.toEntry) }),
  };
}

/** A trade saved from the simulator. `screen` is the one it was opened on. */
function closedFacts(t, screen, clock) {
  const trade = { direction: t.direction, entry: t.entryPrice, stop: t.stopLoss, targets: [] };
  return {
    direction: t.direction,
    timeframe: t.timeframe,
    strategy: t.strategy || null,
    trigger: t.trigger || null,
    entry: t.orderType,
    ...around(trade, Math.abs(trade.entry - trade.stop), screen),
    plannedR: t.takeProfit == null ? null : inR(trade, t.takeProfit),
    r: t.rResult,
    bestR: t.maxR,
    worstR: t.maeR,
    potentialR: t.potentialR,
    minutesSinceExit: Math.round((clock - Date.parse(t.exitDate)) / 60000),
    exits: (t.exits || []).map((x) => ({ percent: x.percent, r: x.r, reason: x.reason })),
    heldMinutes: Math.round((Date.parse(t.exitDate) - Date.parse(t.date)) / 60000),
  };
}

const rOf = (t) => Number(t.rResult) || 0;
const count = (trades, result) => trades.filter((t) => t.result === result).length;

function resultFacts(trades) {
  const total = trades.reduce((sum, t) => sum + rOf(t), 0);
  return { trades: trades.length, winRatePct: Math.round(winRateOf(count(trades, 'win'), count(trades, 'loss'))), avgR: r2(total / trades.length), totalR: r2(total) };
}

/** How the same kind of trade did in this journal so far, or null. */
function historyFacts(trades, { strategy, direction, session }) {
  const same = strategy ? trades.filter((t) => t.strategy === strategy) : trades;
  if (!same.length) return null;
  const part = (list) => (list.length ? resultFacts(list) : null);
  return {
    strategy: strategy || 'all',
    all: resultFacts(same),
    sameDirection: part(same.filter((t) => t.direction === direction)),
    sameSession: part(same.filter((t) => t.session === session)),
  };
}

function groups(trades, keyOf) {
  const byKey = {};
  for (const t of trades) (byKey[keyOf(t) || '-'] ||= []).push(t);
  return Object.fromEntries(Object.entries(byKey).map(([key, list]) => [key, resultFacts(list)]));
}

/** All the trades of one simulation. */
function runFacts(trades) {
  const inOrder = [...trades].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const won = inOrder.reduce((sum, t) => sum + Math.max(0, rOf(t)), 0);
  const lost = inOrder.reduce((sum, t) => sum - Math.min(0, rOf(t)), 0);
  const average = (field) => r2(mean(inOrder.map((t) => Number(t[field]) || 0)));
  return {
    ...resultFacts(inOrder),
    profitFactor: lost > 0 ? r2(won / lost) : null,
    maxLossStreak: calculateMaxStreaks(inOrder).maxLoss,
    avgBestR: average('maxR'),
    avgWorstR: average('maeR'),
    leftOnTableR: r2(mean(inOrder.map((t) => Math.max(0, (Number(t.potentialR) || 0) - rOf(t))))),
    byDirection: groups(inOrder, (t) => t.direction),
    bySession: groups(inOrder, (t) => t.session),
    byStrategy: groups(inOrder, (t) => t.strategy),
    byExit: groups(inOrder, (t) => t.exitReason),
    // Newest first: when the list is too long, its end is what is cut.
    list: inOrder.slice(-20).reverse().map((t) => ({ direction: t.direction, r: rOf(t), bestR: t.maxR, worstR: t.maeR, potentialR: t.potentialR, exit: t.exitReason })),
  };
}

/**
 * What one question is answered from.
 * @param now {
 *   replay, price, clock, timeframes,
 *   until       the hour today's range is fixed at
 *   drawings    the user's own; the horizontal lines are levels too
 *   tags        { strategy, trigger }
 *   order       { stage, trade } being prepared, waiting or open, or null
 *   trades      the journal's trades
 *   runTrades   the ones of this simulation
 *   last        the last one that closed
 * }
 * @returns { at, tradeId, facts } at: the moment the answer is about
 */
export function coachFacts(question, now) {
  const { replay, price, clock, timeframes, until, trades, last } = now;
  const { kind, symbol } = replay.market;
  if (question === 'run') return { at: clock, facts: { asset: `${symbol} (${kind})`, run: runFacts(now.runTrades) } };

  const dayLines = (at) => levelLines(replayLevels(replay.levelCandles(at), at, kind, until), { previous: true, today: true, until });
  if (question === 'trade') {
    // The screen as it was at the entry: a trade is judged by what was known then.
    const at = Date.parse(last.date);
    const screen = readScreen(replay, { at, price: last.entryPrice, timeframes, lines: dayLines(at), tf: last.timeframe });
    const others = trades.filter((t) => t.replayId !== last.replayId);
    return { at, tradeId: last.replayId, facts: { ...screen.facts, trade: closedFacts(last, screen, clock), history: historyFacts(others, last) } };
  }

  const own = now.drawings.filter((d) => d.name === 'drawHorizontal').map((d) => ({ text: 'קו שסימנת', price: d.points[0].v }));
  const { stage, trade } = (question === 'setup' && now.order) || {};
  const finest = [...timeframes].sort((a, b) => TF_MS[a] - TF_MS[b])[0];
  const screen = readScreen(replay, { at: clock, price, timeframes, lines: [...dayLines(clock), ...own], tf: trade?.timeframe || finest });
  if (!trade) return { at: clock, facts: screen.facts };
  return {
    at: clock,
    facts: {
      ...screen.facts,
      plan: planFacts(trade, stage, { price, clock, tags: now.tags, screen }),
      history: historyFacts(trades, { strategy: now.tags.strategy, direction: trade.direction, session: screen.facts.when.session }),
    },
  };
}
