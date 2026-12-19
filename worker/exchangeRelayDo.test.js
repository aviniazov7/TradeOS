import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExchangeRelayDO } from './exchangeRelayDo.js';

const CREDS = { apiKey: 'synthetic-key', apiSecret: 'synthetic-secret' };

afterEach(() => vi.unstubAllGlobals());

describe('ExchangeRelayDO', () => {
  it('reads the wallet from where the object runs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ retCode: 0, result: { list: [{ totalWalletBalance: '1419.96', totalEquity: '1430.5' }] } }),
    })));
    const relay = new ExchangeRelayDO({}, {});
    expect(await relay.balance('bybit', CREDS)).toEqual({ ok: true, balance: 1419.96, equity: 1430.5 });
  });

  it('returns the error as data instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ retCode: 33004, retMsg: 'api key expired' }) })));
    const relay = new ExchangeRelayDO({}, {});
    const res = await relay.balance('bybit', CREDS);
    expect(res.ok).toBe(false);
    expect(res.message).toContain('Bybit 33004');
    expect(JSON.stringify(res)).not.toContain('synthetic-secret');
  });
});
