import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'test-token' } } }));
vi.mock('./firestoreService', () => ({ getUserSetting: vi.fn() }));

const { fetchExchangeBalance } = await import('./exchangeService');

function answer(body) {
  globalThis.fetch = vi.fn(async () => ({ json: async () => body }));
}

describe('fetchExchangeBalance', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('returns the Bybit wallet balance and its equity', async () => {
    answer({ ok: true, balance: 1000.12, equity: 1250.12, currency: 'USD' });
    await expect(fetchExchangeBalance('bybit')).resolves.toEqual({ balance: 1000.12, equity: 1250.12, currency: 'USD' });
  });

  it('reports no equity when the exchange sends none', async () => {
    answer({ ok: true, balance: 394.14, currency: 'USD' });
    await expect(fetchExchangeBalance('mexc')).resolves.toEqual({ balance: 394.14, equity: null, currency: 'USD' });
  });

  it('keeps the error path', async () => {
    answer({ ok: false, error: 'Bybit 10003: invalid key', reason: 'key_invalid' });
    await expect(fetchExchangeBalance('bybit')).rejects.toMatchObject({ reason: 'key_invalid' });
  });
});
