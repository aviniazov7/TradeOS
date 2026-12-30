import { afterEach, describe, it, expect, vi } from 'vitest';
import worker from './index.js';
import { exchangeKeysForTick } from './cronShards.js';

it('rejects an unauthenticated call to the public API', async () => {
  const res = await worker.fetch(new Request('https://x/api/v1/trades'), {});
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: 'unauthorized' });
});

it('rejects an unauthenticated MCP call and does not open an SSE stream', async () => {
  const res = await worker.fetch(new Request('https://x/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
  }), {});
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: 'unauthorized' });
  const stream = await worker.fetch(new Request('https://x/mcp', { method: 'GET', headers: { Accept: 'text/event-stream' } }), {});
  expect(stream.status).toBe(405);
});

it('loads the worker module and serves /health', async () => {
  const res = await worker.fetch(new Request('https://x/health'), {});
  expect(res.status).toBe(200);
});

it('turns an unhandled route error into JSON 500 with the request CORS headers', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const kv = { get: async () => { throw new Error('boom'); }, put: async () => {}, list: async () => ({ keys: [] }) };
  const origin = 'https://tradeoslive.web.app';
  const res = await worker.fetch(new Request('https://x/coupons/info/ABC', { headers: { Origin: origin } }), { ALERTS_KV: kv });
  expect(res.status).toBe(500);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(res.headers.get('Content-Type')).toBe('application/json');
  expect(await res.json()).toHaveProperty('error');
  spy.mockRestore();
});

it('allows the live hosting origin and its preview channels', async () => {
  const allowed = [
    'https://tradeoslive.web.app',
    'https://tradeoslive.firebaseapp.com',
    'https://tradeoslive--dev-abc123.web.app',
  ];
  for (const origin of allowed) {
    const res = await worker.fetch(new Request('https://x/health', { headers: { Origin: origin } }), {});
    expect(res.headers.get('Access-Control-Allow-Origin'), origin).toBe(origin);
  }
  for (const origin of [
    'https://evil.example',
    'https://tradeoslive.web.app.evil.example',
    'https://nottradeoslive--x.web.app',
    'https://tradeos-91a58.web.app',
    'https://tradeos-91a58.firebaseapp.com',
    'https://tradeos-91a58--pr-12-abc.web.app',
  ]) {
    const res = await worker.fetch(new Request('https://x/health', { headers: { Origin: origin } }), {});
    expect(res.headers.get('Access-Control-Allow-Origin'), origin).toBe('https://tradeoslive.web.app');
  }
});

it('accepts a CSP report on /csp-report and logs one searchable line', async () => {
  const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const res = await worker.fetch(new Request('https://trade-os.tradeos.workers.dev/csp-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/csp-report', Origin: 'https://tradeoslive.web.app' },
    body: JSON.stringify({ 'csp-report': {
      'document-uri': 'https://tradeoslive.web.app/journal?token=secret',
      'effective-directive': 'connect-src',
      'blocked-uri': 'https://cdn.example/a.js?user=1',
      disposition: 'report',
    } }),
  }), {});
  expect(res.status).toBe(204);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  const line = spy.mock.calls.map((args) => args.join(' ')).find((s) => s.includes('CSP report'));
  expect(line).toContain('connect-src');
  expect(line).not.toMatch(/secret|user=1/);
  spy.mockRestore();
});

it('allows the dev channel origin and the staging worker origin', async () => {
  for (const origin of [
    'https://tradeoslive--dev-abc123.web.app',
    'https://trade-os-staging.tradeos.workers.dev',
  ]) {
    const res = await worker.fetch(new Request('https://x/health', { headers: { Origin: origin } }), {});
    expect(res.headers.get('Access-Control-Allow-Origin'), origin).toBe(origin);
  }
});

describe('cron ticks', () => {
  // Synthetic keys and credentials only. The fake KV records every read.
  const fakeKv = (index) => {
    const store = new Map([['pushexch:INDEX', JSON.stringify(index)]]);
    for (const name of index) store.set(name, JSON.stringify({ apiKey: 'k', apiSecret: 's' }));
    const reads = [];
    return {
      reads,
      get: async (key, type) => {
        reads.push(key);
        const v = store.has(key) ? store.get(key) : null;
        return type === 'json' && v != null ? JSON.parse(v) : v;
      },
      put: async (key, value) => { store.set(key, value); },
      delete: async (key) => { store.delete(key); },
      list: async () => ({ keys: [], list_complete: true }),
    };
  };
  const index = Array.from({ length: 27 }, (_, i) => `pushexch:user${i}:bybit`);
  // 22:00 in Israel: the block of the daily summary of an exchange.
  const at = (minute, hour = 20) => {
    const time = Date.UTC(2026, 11, 9, hour, minute, 0);
    vi.useFakeTimers({ toFake: ['Date'], now: time });
    return time;
  };

  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('reads only this minute\'s shard of exchanges at the time of their summary, and runs no other job', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ retCode: 0, result: { list: [] } })));
    vi.stubGlobal('fetch', fetchSpy);
    const kv = fakeKv(index);
    await worker.scheduled({ scheduledTime: at(3) }, { ALERTS_KV: kv, VAPID_JWK: 'x' });
    const checked = kv.reads.filter((k) => /^pushexch:user\d+:bybit$/.test(k));
    expect(checked.sort()).toEqual(exchangeKeysForTick(index, 3));
    expect(checked.length).toBeGreaterThan(0);
    expect(checked.length).toBeLessThan(index.length);
    expect(kv.reads).not.toContain('cron:last');
    // One Bybit call (closed P&L) for each.
    expect(fetchSpy).toHaveBeenCalledTimes(checked.length);
  });

  it('reads no exchange at any other time', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 503 }));
    vi.stubGlobal('fetch', fetchSpy);
    const kv = fakeKv(index);
    for (const [minute, hour] of [[3, 12], [53, 19], [13, 20]]) await worker.scheduled({ scheduledTime: at(minute, hour) }, { ALERTS_KV: kv, VAPID_JWK: 'x' });
    expect(kv.reads.filter((k) => k.startsWith('pushexch:'))).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('runs the main jobs on minute 0 without checking any exchange', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const kv = fakeKv(index);
    await worker.scheduled({ scheduledTime: at(10) }, { ALERTS_KV: kv, VAPID_JWK: 'x' });
    expect(kv.reads).toContain('cron:last');
    expect(kv.reads.some((k) => /^pushexch:user\d+:bybit$/.test(k))).toBe(false);
    spy.mockRestore();
  });
});
