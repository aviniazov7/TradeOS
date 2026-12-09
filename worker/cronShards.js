// Spreads the exchange-alert checks over the minutes of each 10-minute block.
//
// The cron used to run every 10 minutes and check every connected exchange
// in one invocation. Each check makes 2 outbound fetches (open positions,
// closed P&L), and a Workers Free invocation may make about 50, shared with
// the news, calendar and reminder jobs on the same tick. Past roughly 15-20
// connected exchanges the later fetches fail.
//
// Now the cron runs every minute. Minute 0 of each block (:00, :10, :20 ...)
// keeps every other job and checks no exchange. Minutes 1-9 each check one
// shard of the exchanges, picked by a hash of the key name, so every exchange
// is still checked once every 10 minutes and each invocation gets its own
// fetch budget.

export const EXCHANGE_SHARDS = 9;
// Two fetches per exchange plus room for the pushes it may send.
export const MAX_EXCHANGES_PER_TICK = 18;

// Minute of the hour for a cron event. Israel is a whole number of hours
// from UTC, so the minute is the same in both.
export function cronMinute(scheduledTime) {
  const t = Number.isFinite(scheduledTime) ? scheduledTime : Date.now();
  return new Date(t).getUTCMinutes();
}

// The tick that runs every job except the exchange checks.
export function isMainTick(minute) {
  return minute % 10 === 0;
}

// FNV-1a: stable across deploys and isolates, unlike Math.random or order.
export function shardOf(name, shards = EXCHANGE_SHARDS) {
  let h = 0x811c9dc5;
  const s = String(name);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % shards;
}

// Exchange keys to check on this minute. On a main tick: none. Otherwise the
// keys of the minute's shard, sorted so the order does not depend on the
// index. A shard larger than the cap is rotated by `round` (one step per
// 10-minute block), so every key still gets checked, only less often.
export function exchangeKeysForTick(keyNames, minute, {
  shards = EXCHANGE_SHARDS,
  maxPerTick = MAX_EXCHANGES_PER_TICK,
  round = 0,
} = {}) {
  if (!Array.isArray(keyNames) || !keyNames.length || isMainTick(minute)) return [];
  const shard = (minute % 10) - 1;
  if (shard >= shards) return [];
  const mine = keyNames.filter((n) => shardOf(n, shards) === shard).sort();
  if (mine.length <= maxPerTick) return mine;
  const start = (Math.max(0, Math.floor(round)) * maxPerTick) % mine.length;
  return [...mine.slice(start), ...mine.slice(0, start)].slice(0, maxPerTick);
}

// One step per 10-minute block, for the rotation above.
export function cronRound(scheduledTime) {
  const t = Number.isFinite(scheduledTime) ? scheduledTime : Date.now();
  return Math.floor(t / 600_000);
}
