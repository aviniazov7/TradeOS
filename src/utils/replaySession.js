// What a backtest replay leaves behind: the finished trade as a backtest
// record, and the place it stopped at, so tomorrow it opens where it was left.

import { sessionForDate } from './backtestForm';
import { savedNews } from './econNews';
import { averageExit, bankedR, bestR, followR, worstR } from './replayEngine';
import { REPLAY_TIMEFRAMES, TF_MS, resolveReplayMarket } from './replayMarket';

const r2 = (n) => Number(n.toFixed(2));

/** users/{uid}/settings/{id}: one saved place per backtest journal. */
export const replaySettingId = (journalId) => `backtestReplay-${journalId}`;
export const REPLAY_PREFS_ID = 'backtestReplayPrefs';

export const EXIT_REASONS = {
  target: 'יעד',
  stop: 'סטופ',
  breakeven: 'סטופ בכניסה',
  trail: 'סטופ ברווח',
  manual: 'סגירה ידנית',
};

/**
 * A closed replay position → the document in users/{uid}/backtests.
 * The first group of fields is what the manual form saves, so the table, the
 * filters and the statistics treat both the same way.
 * @param news  the economic news that go with it, as they are known at `clock`
 */
export function replayTradeRecord({ position, symbol, timeframe, strategy, trigger, decimals, feed, runId, chart, follow, news = [], clock }) {
  const r = r2(bankedR(position));
  const last = position.exits[position.exits.length - 1];
  const s = position.direction === 'short' ? -1 : 1;
  const priced = (n) => Number(n.toFixed(decimals));
  return {
    pair: symbol,
    direction: position.direction,
    strategy: strategy || '',
    trigger: trigger || '',
    timeframe,
    session: sessionForDate(new Date(position.entryAt)),
    date: new Date(position.entryAt).toISOString(),
    // "The highest R the trade reached before it was closed"
    maxR: r2(bestR(position)),
    stopDistancePct: Number(((position.risk / position.entry) * 100).toFixed(3)),
    rResult: r,
    result: r > 0 ? 'win' : r < 0 ? 'loss' : 'breakeven',
    entryChartUrl: '',
    managementChartUrl: '',
    notes: '',

    source: 'replay',
    replayId: position.id,
    replayRun: runId,
    feed: feed || '',
    orderType: position.orderType,
    entryPrice: priced(position.entry),
    stopLoss: priced(position.initialStop),
    takeProfit: position.plannedTarget == null ? null : priced(position.plannedTarget),
    exitPrice: priced(averageExit(position)),
    exitDate: new Date(last.at).toISOString(),
    exitReason: last.reason,
    exits: position.exits.map((x) => ({
      price: priced(x.price),
      percent: Math.round(x.fraction * 100),
      date: new Date(x.at).toISOString(),
      reason: x.reason,
      r: r2(((x.price - position.entry) * s) / position.risk),
    })),
    maeR: r2(worstR(position)),
    // How far it went before the first stop would have been hit. Grows while
    // the replay moves on after the exit.
    potentialR: r2(follow ? followR(follow) : bestR(position)),
    chart: chart || null,
    ...(news.length ? { news: news.map((e) => savedNews(e, clock)) } : {}),
  };
}

const isTime = (n) => Number.isFinite(n) && n > 0;
const cleanTimeframes = (list) => (Array.isArray(list) ? list.filter((tf) => REPLAY_TIMEFRAMES.includes(tf)).slice(0, 4) : []);

/** Drop what Firestore refuses (undefined) and stamp the time. */
export function toSavedReplay(session, now = Date.now()) {
  return JSON.parse(JSON.stringify({ v: 1, ...session, updatedAt: now }));
}

/** A saved place that can be opened again, or null. */
export function readSavedReplay(data) {
  if (!data || data.v !== 1 || !isTime(data.clock) || !TF_MS[data.base]) return null;
  const market = resolveReplayMarket(data.symbol);
  const timeframes = cleanTimeframes(data.timeframes);
  if (!market || !timeframes.length) return null;
  const source = market.sources.find((x) => x.id === data.source?.id && x.symbol === data.source?.symbol
    && (x.category || null) === (data.source?.category || null));
  if (!source) return null;
  return {
    ...data,
    market,
    source,
    timeframes,
    follows: Array.isArray(data.follows) ? data.follows : [],
    drawings: Array.isArray(data.drawings) ? data.drawings : [],
    ticket: data.ticket || null,
    position: data.position || null,
  };
}

/** The newer of two saved copies: this device's and the account's. */
export function newestSaved(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return (b.updatedAt || 0) >= (a.updatedAt || 0) ? b : a;
}
