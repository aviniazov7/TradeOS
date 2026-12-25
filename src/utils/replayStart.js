// Where a new replay starts: a sensible default, or a random day so the user
// does not pick a move they already remember.

import { DAY_MS, baseTimeframe, historyStart, nativeTimeframes } from './replayMarket';

const YEARS_BACK = 3 * 365 * DAY_MS;

const isOpenDay = (kind, date) => kind === 'crypto' || (date.getDay() !== 0 && date.getDay() !== 6);

function atHour(ms, minutes) {
  const d = new Date(ms);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
}

/** A month ago at `minutes` after midnight, on a day the market was open. */
export function defaultStart(market, minutes, now = Date.now()) {
  const d = atHour(now - 30 * DAY_MS, minutes);
  while (market && !isOpenDay(market.kind, d)) d.setDate(d.getDate() - 1);
  return d.getTime();
}

/** First moment the finest of `timeframes` has history for, or null when the source has no fixed limit. */
export function firstStart(market, timeframes, now = Date.now()) {
  const [source] = market.sources;
  return historyStart(source, baseTimeframe(timeframes, nativeTimeframes(market.kind, source)), now);
}

/** A random open day inside that history, at `minutes` after midnight. */
export function randomStart({ market, timeframes, minutes, now = Date.now(), random = Math.random }) {
  // A few days of lead-in on the chart, and a week to trade forward.
  const from = (firstStart(market, timeframes, now) ?? now - YEARS_BACK) + 3 * DAY_MS;
  const to = now - 7 * DAY_MS;
  const d = atHour(from + random() * Math.max(0, to - from), minutes);
  while (!isOpenDay(market.kind, d)) d.setDate(d.getDate() + 1);
  return d.getTime();
}
