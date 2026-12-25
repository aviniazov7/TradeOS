// Which candles get a label on the time axis, and what it says. The bigger the
// change a candle brings the sooner it gets one: a year, a month, a day, noon,
// six hours, three... Whoever has no room next to a bigger one goes without.

import { tradingDate } from './replayMarket';

const ROOM = 72; // px from one label to the next
const YEAR = 12;
const MONTH = 11;
const DAY = 10;
const PARTS_OF_DAY = [720, 360, 180, 60, 30, 15, 5]; // minutes

const two = (n) => String(n).padStart(2, '0');

/** What a clock and a calendar show when a candle opens. A daily candle is named by its trading day. */
function momentOf(t, daily, kind) {
  if (daily) {
    const d = tradingDate(t, kind);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), minute: 0 };
  }
  const d = new Date(t);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), minute: d.getHours() * 60 + d.getMinutes() };
}

function weightOf(now, before) {
  if (now.year !== before.year) return YEAR;
  if (now.month !== before.month) return MONTH;
  if (now.day !== before.day) return DAY;
  const part = PARTS_OF_DAY.findIndex((size) => Math.floor(now.minute / size) !== Math.floor(before.minute / size));
  return part < 0 ? 0 : PARTS_OF_DAY.length - part;
}

function textOf(moment, weight, daily) {
  if (weight === YEAR) return String(moment.year);
  if (weight === MONTH && daily) return `${two(moment.month)}/${moment.year}`;
  if (weight >= DAY) return `${two(moment.day)}/${two(moment.month)}`;
  return `${two(Math.floor(moment.minute / 60))}:${two(moment.minute % 60)}`;
}

/**
 * @param opens    { count, at(i) } when each candle opens, with the ones still ahead after the last
 * @param barSpace the width of a candle in px
 * @returns [{ index, text, strong }] from left to right. `strong`: more than an hour, or on a daily chart a day, has changed.
 */
export function timeTicks({ opens, tf, kind, barSpace }) {
  const daily = tf === '1D' || tf === '1W';
  const byWeight = Array.from({ length: YEAR + 1 }, () => []);
  let before = null;
  for (let i = 0; i < opens.count; i += 1) {
    const now = momentOf(opens.at(i), daily, kind);
    // Nothing is known about what came before the first candle.
    if (before) byWeight[weightOf(now, before)].push({ index: i, moment: now });
    before = now;
  }

  // Chosen among all the candles and not only those in sight, so a label never
  // jumps to another candle while the chart is dragged.
  const room = Math.max(1, Math.ceil(ROOM / barSpace));
  const taken = new Uint8Array(opens.count);
  const ticks = [];
  for (let weight = YEAR; weight >= 0; weight -= 1) {
    for (const { index, moment } of byWeight[weight]) {
      if (taken[index]) continue;
      taken.fill(1, Math.max(0, index - room + 1), index + room);
      ticks.push({ index, text: textOf(moment, weight, daily), strong: weight > (daily ? DAY : DAY - 1) });
    }
  }
  return ticks.sort((a, b) => a.index - b.index);
}
