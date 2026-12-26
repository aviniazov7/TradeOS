import { israelClock, isDayKey, shiftDay, weekStartOf } from '../src/utils/israelClock.js';
import { summaryWeekFor, weeklyDue } from '../src/utils/weeklySchedule.js';
import {
  WEEKLY_TRADE_FIELDS, WEEKLY_WINDOW, buildWeeklySummary, fullWeeksSince,
} from '../src/utils/weeklySummary.js';
import { weeklyPushText } from '../src/utils/weeklySummaryText.js';
import { shardOf } from './cronShards.js';
import { decodeFields, docIdFromName } from './firestoreValues.js';
import { putInDollars } from './usdRates.js';

// The weekly summary as a notification. The numbers and the words come from
// the same files the site uses (src/utils/weeklySummary*.js).
//
// The cron does it in two steps. The main tick of every 10 minutes puts the
// users whose time has come in a short queue, and the minutes in between send,
// each to its own share of the users. A summary costs a few fetches, and the
// main tick already spends most of its own on the news.

const QUEUE_KEY = 'weekly:due';
const QUEUE_TTL_SEC = 900;
/** Reading the trades and building the summary also costs CPU, so only a few per minute. */
const MAX_PER_TICK = 2;
const DAY_SEC = 86400;

/** Most trades read per user and date field. Someone with more gets a shorter look back. */
export const TRADES_LIMIT = 400;

const sentKey = (uid, day) => `sent:weekly:${uid}:${day}`;

// Everything that closed in the window. A trade with no closing date counts on
// the day it was opened, so the entry date is asked about as well.
function tradesQuery(fieldPath, since, until) {
  const bound = (op, value) => ({ fieldFilter: { field: { fieldPath }, op, value: { timestampValue: value } } });
  return {
    structuredQuery: {
      select: { fields: WEEKLY_TRADE_FIELDS.map((name) => ({ fieldPath: name })) },
      from: [{ collectionId: 'trades' }],
      where: { compositeFilter: { op: 'AND', filters: [bound('GREATER_THAN_OR_EQUAL', since), bound('LESS_THAN', until)] } },
      orderBy: [{ field: { fieldPath }, direction: 'DESCENDING' }],
      limit: TRADES_LIMIT,
    },
  };
}

/** The week the user asked for, or the one a summary is about today. */
export function weekToSend(asked, now) {
  const today = israelClock(now).day;
  return isDayKey(asked) && weekStartOf(asked) === asked && asked <= today ? asked : summaryWeekFor(today);
}

/**
 * The notification about one week.
 * @param {(body: object) => Promise<object[]|null>} query runs a query over the user's documents, null on failure
 * @returns {Promise<{ push: object|null }|null>} null when the trades could not be read,
 *   `push: null` when there is nothing to tell
 */
export async function weeklyMessage({ week, now, query }) {
  // Israel's midnight is two or three hours before UTC's. The exact cut is in the summary.
  const since = new Date(Date.parse(`${shiftDay(week, -7 * (WEEKLY_WINDOW - 1))}T00:00:00Z`) - 3 * 3600000).toISOString();
  const until = `${shiftDay(week, 7)}T00:00:00Z`;
  const fields = ['exitDate', 'entryDate'];
  const answers = await Promise.all(fields.map((field) => query(tradesQuery(field, since, until))));
  if (answers.some((rows) => !rows)) return null;

  const trades = new Map();
  let weeks = WEEKLY_WINDOW;
  answers.forEach((rows, i) => {
    let last = null;
    for (const { document } of rows) {
      if (!document?.fields) continue;
      if (!trades.has(document.name)) trades.set(document.name, { ...decodeFields(document.fields), id: docIdFromName(document.name) });
      last = trades.get(document.name);
    }
    // The list was cut, newest first: only the weeks after its last trade are whole.
    if (rows.length >= TRADES_LIMIT) weeks = Math.min(weeks, fullWeeksSince(Date.parse(last[fields[i]]), week));
  });

  const summary = buildWeeklySummary(await putInDollars([...trades.values()]), { week, today: israelClock(now).day, weeks: Math.max(1, weeks) });
  const text = weeklyPushText(summary, { tooMany: weeks < 1 });
  return { push: text && { ...text, url: `/weekly?w=${week}`, tag: `weekly-${week}` } };
}

/** Main tick: who is due and has not been told yet. */
export async function queueWeeklySummaries({ kv, put, settingsMap, now }) {
  const due = Object.entries(settingsMap)
    .map(([uid, settings]) => ({ uid, planned: weeklyDue(settings?.weekly, now) }))
    .filter(({ planned }) => planned);
  const sent = await Promise.all(due.map(({ uid, planned }) => kv.get(sentKey(uid, planned.day))));
  const waiting = due.filter((_, i) => !sent[i]).map(({ uid }) => uid);
  if (waiting.length) await put(QUEUE_KEY, JSON.stringify(waiting), { expirationTtl: QUEUE_TTL_SEC });
}

// Nobody got it, and the reason is on the way there and not the device.
const failedForNow = ({ sent, results }) => !sent && results.some(({ status }) => status === 0 || status === 429 || status >= 500);

/**
 * The minutes in between: send to this minute's share of the queue.
 * @param {(uid: string) => (body: object) => Promise<object[]|null>} queryFor
 * @param {(uid: string, push: object) => Promise<{ sent: number, results: object[] }>} push
 */
export async function sendQueuedSummaries({
  kv, put, minute, round, now, queryFor, push, wait = (ms) => new Promise((done) => { setTimeout(done, ms); }),
}) {
  const queue = (await kv.get(QUEUE_KEY, 'json')) || [];
  const mine = queue.filter((uid) => shardOf(uid) === (minute % 10) - 1);
  // Start from someone else every time, so users who keep failing do not hold up the rest.
  const start = mine.length ? (round * MAX_PER_TICK) % mine.length : 0;
  for (const uid of [...mine.slice(start), ...mine.slice(0, start)].slice(0, MAX_PER_TICK)) {
    try {
      // The settings as they are now: it may have been switched off since.
      const planned = weeklyDue((await kv.get(`usettings:${uid}`, 'json'))?.weekly, now);
      if (!planned || await kv.get(sentKey(uid, planned.day))) continue;
      const message = await weeklyMessage({ week: planned.week, now, query: queryFor(uid) });
      if (!message) continue;
      // Marked before it is sent. If the mark cannot be saved, sending would
      // repeat every ten minutes.
      if (!(await put(sentKey(uid, planned.day), '1', { expirationTtl: DAY_SEC }))) continue;
      if (message.push && failedForNow(await push(uid, message.push))) {
        await wait(1100); // KV takes one write a second to the same key
        await kv.delete(sentKey(uid, planned.day));
      }
    } catch (e) {
      console.error('weekly summary', e?.message || e);
    }
  }
}
