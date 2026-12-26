import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'test-token' } } }));
vi.mock('./firestoreService', () => ({ getUserSetting: vi.fn() }));

const { fetchCandles } = await import('./exchangeService');
const ask = { symbol: 'GC', asset: 'futures', from: 0, to: 1000 };

describe('fetchCandles', () => {
  afterEach(() => vi.unstubAllGlobals());

  // The simulator goes on past an empty weekend, but stops and says so when
  // the server is busy.
  it('says which kind of failure it was', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'no data' }, { status: 404 })));
    await expect(fetchCandles(ask)).rejects.toMatchObject({ status: 404, message: 'אין נתוני מחיר זמינים לנכס ולטווח הזה' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'יותר מדי בקשות' }, { status: 429 })));
    await expect(fetchCandles(ask)).rejects.toMatchObject({ status: 429, message: 'יותר מדי בקשות' });
  });

  it('returns the candles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ interval: 5, candles: [] })));
    await expect(fetchCandles(ask)).resolves.toEqual({ interval: 5, candles: [] });
  });
});
