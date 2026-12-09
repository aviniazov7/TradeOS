import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchInsiderTrades } from './insiderApi';

describe('fetchInsiderTrades', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('returns the trades from a valid answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ trades: [{ id: 'a' }], updatedAt: 'x' }))));
    expect(await fetchInsiderTrades()).toEqual({ trades: [{ id: 'a' }], updatedAt: 'x', error: null });
  });

  it('treats a Worker without the route (200, plain text) as an error, not as no trades', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('TradeOS Worker', { status: 200 })));
    expect(await fetchInsiderTrades()).toEqual({ trades: [], updatedAt: null, error: 'bad_response' });
  });

  it('passes the server error code through', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'sec_contact_missing' }), { status: 503 })));
    expect((await fetchInsiderTrades()).error).toBe('sec_contact_missing');
  });

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect((await fetchInsiderTrades()).error).toBe('network');
  });
});
