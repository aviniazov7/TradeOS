// Price levels a day trader marks by hand before each replayed day: the
// previous trading day's high and low, and today's range up to a set hour.

import { clockText } from './clockTime';
import { DAY_MS, dayStart, tradingWeekday } from './replayMarket';

/** First time after `from` that the local clock shows `minutes` past midnight. */
export function localTimeAfter(from, minutes) {
  const d = new Date(from);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (d.getTime() <= from) d.setDate(d.getDate() + 1);
  return d.getTime();
}

const range = (candles) => {
  let high = -Infinity;
  let low = Infinity;
  for (const c of candles) {
    if (c.h > high) high = c.h;
    if (c.l < low) low = c.l;
  }
  return { high, low };
};

/**
 * @param candles   what was visible at `clock`, ascending
 * @param rangeUntil  minutes after local midnight at which today's range is fixed
 * @returns { previous: { high, low, from, to } | null, today: { high, low, from, to, fixed } | null }
 */
export function replayLevels(candles, clock, kind, rangeUntil) {
  // At the exact open of a new day the clock already stands in it.
  const today = dayStart(clock, kind);
  const cut = localTimeAfter(today, rangeUntil);

  let previous = null;
  for (let i = candles.length - 1; i >= 0; i -= 1) {
    const day = dayStart(candles[i].t, kind);
    if (day >= today) continue;
    // An exchange trades its gold contract through the weekend. "Yesterday" on
    // a Monday is still Friday.
    const weekday = tradingWeekday(day, kind);
    if (kind !== 'crypto' && (weekday === 0 || weekday === 6)) continue;
    const inDay = candles.filter((c) => c.t >= day && c.t <= candles[i].t);
    previous = { ...range(inDay), from: day, to: today };
    break;
  }

  const morning = candles.filter((c) => c.t >= today && c.t < Math.min(cut, clock));
  return {
    previous,
    today: morning.length ? { ...range(morning), from: today, to: Math.min(cut, today + DAY_MS), fixed: clock >= cut } : null,
  };
}

/** The levels as named lines for the chart. settings: { previous, today, until } */
export function levelLines({ previous, today }, settings) {
  const pair = (range, tone, high, low) => [
    { id: `${tone}:high`, tone, price: range.high, from: range.from, text: high },
    { id: `${tone}:low`, tone, price: range.low, from: range.from, text: low, low: true },
  ];
  const until = today?.fixed ? ` עד ${clockText(settings.until)}` : '';
  return [
    ...(settings.previous && previous ? pair(previous, 'previous', 'גבוה אתמול', 'נמוך אתמול') : []),
    ...(settings.today && today ? pair(today, 'today', `גבוה היום${until}`, `נמוך היום${until}`) : []),
  ];
}
