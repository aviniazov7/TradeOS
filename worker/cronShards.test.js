import { describe, expect, it } from 'vitest';
import {
  EXCHANGE_SHARDS,
  MAX_EXCHANGES_PER_TICK,
  cronMinute,
  cronRound,
  exchangeKeysForTick,
  isMainTick,
  shardOf,
} from './cronShards.js';

// Synthetic key names only.
const keys = (n) => Array.from({ length: n }, (_, i) => `pushexch:user${i}:${i % 2 ? 'mexc' : 'bybit'}`);
const minutes = [1, 2, 3, 4, 5, 6, 7, 8, 9];

describe('cron shards', () => {
  it('reads the minute from the scheduled time, in UTC', () => {
    expect(cronMinute(Date.UTC(2026, 11, 9, 14, 37, 12))).toBe(37);
    expect(cronMinute(Date.UTC(2026, 11, 9, 22, 0, 0))).toBe(0);
  });

  it('treats :00, :10 ... :50 as the main tick', () => {
    expect([0, 10, 20, 30, 40, 50].every(isMainTick)).toBe(true);
    expect([1, 9, 11, 59].some(isMainTick)).toBe(false);
  });

  it('gives the same shard for the same key every time', () => {
    const name = 'pushexch:abc:bybit';
    expect(shardOf(name)).toBe(shardOf(name));
    expect(shardOf(name)).toBeGreaterThanOrEqual(0);
    expect(shardOf(name)).toBeLessThan(EXCHANGE_SHARDS);
  });

  it('checks no exchange on the main tick', () => {
    expect(exchangeKeysForTick(keys(50), 0)).toEqual([]);
    expect(exchangeKeysForTick(keys(50), 30)).toEqual([]);
  });

  it('checks every exchange exactly once across minutes 1-9 of a block', () => {
    const all = keys(120);
    const seen = minutes.flatMap((m) => exchangeKeysForTick(all, m));
    expect(seen.sort()).toEqual([...all].sort());
  });

  it('uses the same shard for minute 3 and minute 13', () => {
    const all = keys(60);
    expect(exchangeKeysForTick(all, 13)).toEqual(exchangeKeysForTick(all, 3));
  });

  it('keeps each minute under the cap with the expected load', () => {
    const all = keys(EXCHANGE_SHARDS * 12);
    for (const m of minutes) expect(exchangeKeysForTick(all, m).length).toBeLessThanOrEqual(MAX_EXCHANGES_PER_TICK);
  });

  it('rotates an oversized shard so every key is still checked', () => {
    // 30 keys forced into one shard with a cap of 7.
    const all = keys(30);
    const opts = (round) => ({ shards: 1, maxPerTick: 7, round });
    expect(exchangeKeysForTick(all, 1, opts(0))).toHaveLength(7);
    const seen = new Set();
    for (let r = 0; r < 5; r += 1) exchangeKeysForTick(all, 1, opts(r)).forEach((k) => seen.add(k));
    expect(seen.size).toBe(30);
  });

  it('advances the round once per 10-minute block', () => {
    const t = Date.UTC(2026, 11, 9, 10, 0, 0);
    expect(cronRound(t + 9 * 60_000)).toBe(cronRound(t));
    expect(cronRound(t + 10 * 60_000)).toBe(cronRound(t) + 1);
  });

  it('handles an empty or missing index', () => {
    expect(exchangeKeysForTick([], 4)).toEqual([]);
    expect(exchangeKeysForTick(null, 4)).toEqual([]);
  });
});
