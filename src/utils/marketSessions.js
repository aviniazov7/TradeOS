// The markets of "שעות מסחר": when each of them is open right now, when it opens
// again, and why it is closed. Their hours are on their own clocks, so summer
// time is right, and their holidays are in marketHolidays.js.

import { earlyClose, isTradingDay, marketHoliday } from './marketHolidays';

const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

// Minutes after midnight there. A session is a business day, as forex traders
// count it. Frankfurt has the hours of its exchange.
export const MARKETS = {
  sydney: { zone: 'Australia/Sydney', open: 9 * 60, close: 18 * 60 },
  tokyo: { zone: 'Asia/Tokyo', open: 9 * 60, close: 18 * 60 },
  frankfurt: { zone: 'Europe/Berlin', open: 9 * 60, close: 17 * 60 + 30 },
  london: { zone: 'Europe/London', open: 8 * 60, close: 17 * 60 },
  newyork: { zone: 'America/New_York', open: 8 * 60, close: 17 * 60 },
};

export const SESSION_LABELS_HE = {
  London: 'לונדון',
  'New York': 'ניו יורק',
  'London/NY Overlap': 'חפיפת לונדון / ניו יורק',
  Asia: 'אסיה',
  Frankfurt: 'פרנקפורט',
};

const clocks = new Map();

/** { date: 'YYYY-MM-DD', minutes } on the clock of a time zone. */
export function clockIn(zone, ms) {
  if (!clocks.has(zone)) {
    clocks.set(zone, new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }));
  }
  const p = Object.fromEntries(clocks.get(zone).formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The moment the clock of a time zone shows `minutes` after midnight on `date`. */
function momentIn(zone, date, minutes) {
  const wall = Date.parse(date) + minutes * MIN_MS;
  const ahead = (ms) => {
    const now = clockIn(zone, ms);
    return Date.parse(now.date) + now.minutes * MIN_MS - ms;
  };
  // Asked again near the answer: the clock may change between the two.
  return wall - ahead(wall - ahead(wall));
}

const dayAfter = (date, days) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
const isWeekend = (date) => [0, 6].includes(new Date(Date.parse(date)).getUTCDay());

/**
 * One market at a moment.
 * @returns { open, from, until, short, reason }: open from `from` until `until` (ms). For a closed market these are
 *   its next hours. `short`: it closes early that day. `reason`: 'כריסמס' or 'סופ״ש' when today is a day off there.
 */
export function marketState(market, now = Date.now()) {
  const { zone, open, close } = MARKETS[market];
  const today = clockIn(zone, now).date;
  const reason = marketHoliday(market, today) || (isWeekend(today) ? 'סופ״ש' : null);
  for (let date = today; ; date = dayAfter(date, 1)) {
    if (!isTradingDay(market, date)) continue;
    const early = earlyClose(market, date);
    const from = momentIn(zone, date, open);
    const until = momentIn(zone, date, Math.min(close, early ?? close));
    if (now < until) return { open: now >= from, from, until, short: early !== null, reason };
  }
}

/** Why there is no trading today, when that is what most of these markets say. */
export function dayOff(markets) {
  const reasons = markets.map((s) => s.reason).filter(Boolean);
  const count = (reason) => reasons.filter((r) => r === reason).length;
  return reasons.sort((a, b) => count(b) - count(a))[0] || null;
}

/**
 * The session that is on, by the markets that are really open.
 * @param open (market) → boolean
 * @returns { session, markets }, or { session: null, markets: [] }. Frankfurt goes with London, and is a session
 *   only on a day that London is closed.
 */
export function activeSession(open) {
  const asia = ['tokyo', 'sydney'].filter(open);
  if (open('london') && open('newyork')) return { session: 'London/NY Overlap', markets: ['london', 'newyork'] };
  if (open('newyork')) return { session: 'New York', markets: ['newyork'] };
  if (open('london')) return { session: 'London', markets: ['london'] };
  if (asia.length) return { session: 'Asia', markets: asia };
  return open('frankfurt') ? { session: 'Frankfurt', markets: ['frankfurt'] } : { session: null, markets: [] };
}

/**
 * The trading hours in one line: { open, session, at, reason }. `at` is when the session ends. With everything
 * closed `session` is the next one, `at` is when it starts, and `reason` is why today is a day off.
 */
export function sessionNow(now = Date.now()) {
  const states = Object.fromEntries(Object.keys(MARKETS).map((market) => [market, marketState(market, now)]));
  const { session, markets } = activeSession((market) => states[market].open);
  if (session) {
    const ends = markets.map((market) => states[market].until);
    // The overlap is over when one of the two closes, and Asia when the last of its markets does.
    return { open: true, session, at: session === 'London/NY Overlap' ? Math.min(...ends) : Math.max(...ends), reason: null };
  }
  const all = Object.values(states);
  const at = Math.min(...all.map((s) => s.from));
  return { open: false, session: activeSession((market) => marketState(market, at).open).session, at, reason: dayOff(all) };
}
