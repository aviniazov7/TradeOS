import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIGEST_MAX_AGE_MS, DIGEST_REFRESH_MS, headlineId, readDigestState, refreshDigest, worthBuilding } from './newsDigest.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const MODELS = ['big', 'small', 'other'];
const ai = { apiKey: 'test-key', url: 'https://groq.test/chat', models: MODELS, retryable: new Set([404, 429, 500, 503]), reasoningOpt: () => ({}) };

// Made-up headlines. Every desk gives the same feed, so there are five of them.
const feed = (names) => `<rss><channel>${names.map((name, i) => `<item><title>${name}</title><link>https://news.test/${name}</link><pubDate>${new Date(NOW - (i + 1) * 60_000).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
const answer = (stories) => new Response(JSON.stringify({ choices: [{ message: { content: typeof stories === 'string' ? stories : JSON.stringify({ stories }) } }] }));
const GOOD = [{ ids: ['0', 99], headline: 'הבנק המרכזי הוריד ריבית', why: 'משפיע על כל השוק', impact: 'high', category: 'ריבית' }];

function memoryKv(seed = {}) {
  const store = new Map(Object.entries(seed));
  return { store, get: async (key) => store.get(key) ?? null, put: vi.fn(async (key, value) => { store.set(key, value); }) };
}
/** `replies` is what each call to the AI gets, in order. */
function net(replies, names = ['a', 'b', 'c', 'd', 'e']) {
  const asked = [];
  const fetchImpl = vi.fn(async (url, init) => {
    if (url !== ai.url) return new Response(feed(names));
    asked.push(JSON.parse(init.body).model);
    return replies.shift() ?? new Response('{}', { status: 429 });
  });
  return { fetchImpl, asked };
}
const run = (kv, network, now = NOW) => refreshDigest({ kv, market: 'all', ai, now, fetchImpl: network.fetchImpl });
const brief = (kv) => JSON.parse(kv.store.get('news:digest:all') || 'null');

describe('the AI brief of the news', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('is saved with real links, and remembers what it saw', async () => {
    const kv = memoryKv();
    const network = net([answer(GOOD)]);
    await run(kv, network);
    expect(brief(kv)).toMatchObject({ market: 'all', updatedAt: NOW, stories: [{ headline: 'הבנק המרכזי הוריד ריבית', impact: 'high', category: 'ריבית' }] });
    expect(brief(kv).stories[0].sources).toHaveLength(1);
    expect(brief(kv).stories[0].sources[0].link).toMatch(/^https:\/\/news\.test\//);
    expect(network.asked).toEqual(['big']);
    const state = readDigestState(kv.store.get('news:digest:all:ts'));
    expect(state.at).toBe(NOW);
    expect(state.seen).toContain(headlineId({ link: 'https://news.test/a' }));
  });

  it('goes to the next model when the quota of the first is out, or when it writes no JSON', async () => {
    const kv = memoryKv();
    const network = net([new Response('{}', { status: 429 }), answer('sorry'), answer(GOOD)]);
    await run(kv, network);
    expect(network.asked).toEqual(MODELS);
    expect(brief(kv).stories).toHaveLength(1);
  });

  it('keeps the old brief when no model answers, and asks each only once', async () => {
    const old = { market: 'all', updatedAt: 1, stories: [] };
    const kv = memoryKv({ 'news:digest:all': JSON.stringify(old), 'news:digest:all:ts': String(NOW - DIGEST_REFRESH_MS) });
    const network = net([]);
    expect(await run(kv, network)).toBeNull();
    expect(network.asked).toEqual(MODELS);
    expect(brief(kv)).toEqual(old);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('does not try the others with a key that is not valid', async () => {
    const network = net([new Response('{}', { status: 401 })]);
    expect(await run(memoryKv(), network)).toBeNull();
    expect(network.asked).toEqual(['big']);
  });

  it('asks for nothing before it is time', async () => {
    const network = net([answer(GOOD)]);
    // The bare time is what the version before this one saved.
    for (const saved of [String(NOW - DIGEST_REFRESH_MS + 1), JSON.stringify({ at: NOW - 60_000, seen: [] })]) {
      expect(await run(memoryKv({ 'news:digest:all:ts': saved }), network)).toBeNull();
    }
    expect(network.fetchImpl).not.toHaveBeenCalled();
  });

  it('is built after an hour only when there is enough that is new, and after three hours in any case', async () => {
    const kv = memoryKv();
    await run(kv, net([answer(GOOD)]));
    const hour = NOW + DIGEST_REFRESH_MS;
    const same = net([answer(GOOD)], ['x', 'y', 'c', 'd', 'e']);
    expect(await run(kv, same, hour)).toBeNull();
    expect(same.asked).toEqual([]);
    const fresh = net([answer(GOOD)], ['x', 'y', 'z', 'd', 'e']);
    expect((await run(kv, fresh, hour)).updatedAt).toBe(hour);

    const quiet = memoryKv();
    await run(quiet, net([answer(GOOD)]));
    expect((await run(quiet, net([answer(GOOD)]), NOW + DIGEST_MAX_AGE_MS)).updatedAt).toBe(NOW + DIGEST_MAX_AGE_MS);
  });

  it('is built once an hour with a cron of ten minutes', () => {
    // A build ends less than a minute after its tick.
    const builtAt = 45_000;
    const next = [1, 2, 3, 4, 5, 6, 7].map((i) => i * 600_000).find((tick) => tick - builtAt >= DIGEST_REFRESH_MS);
    expect(next).toBe(3_600_000);
  });

  it('reads whatever was saved', () => {
    expect(readDigestState(null)).toEqual({ at: 0, seen: [] });
    expect(readDigestState('not json')).toEqual({ at: 0, seen: [] });
    expect(readDigestState('1798323645424')).toEqual({ at: 1798323645424, seen: [] });
    expect(worthBuilding([], { at: 0, seen: [] }, NOW)).toBe(true);
  });
});
