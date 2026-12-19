import { describe, expect, it, vi } from 'vitest';
import {
  EXCHANGE_READS_PER_MINUTE,
  exchangeRelayStub,
  linkedExchangeBalance,
  readExchangeBalance,
  readExchangeBalanceWithRelay,
  RELAY_LOCATION_HINT,
  UnsupportedExchangeError,
} from './exchangeBalance.js';

const CREDS = { apiKey: 'synthetic-key', apiSecret: 'synthetic-secret' };

function reply(body) {
  return { ok: true, status: 200, json: async () => body };
}

function bybitWallet(balance, equity) {
  return {
    retCode: 0,
    result: { list: [{ totalWalletBalance: String(balance), totalEquity: String(equity) }] },
  };
}

describe('readExchangeBalance', () => {
  it('reads the Bybit unified wallet and its equity', async () => {
    const fetchFn = vi.fn(async () => reply(bybitWallet(1419.96, 1430.5)));
    const wallet = await readExchangeBalance('bybit', CREDS, { fetchFn });
    expect(wallet).toEqual({ balance: 1419.96, equity: 1430.5 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toContain('accountType=UNIFIED');
    expect(fetchFn.mock.calls[0][1].headers['X-BAPI-API-KEY']).toBe('synthetic-key');
  });

  it('falls back to the Bybit CONTRACT wallet when UNIFIED is empty', async () => {
    const fetchFn = vi.fn(async (url) => reply(
      String(url).includes('UNIFIED') ? bybitWallet(0, 0) : bybitWallet(250, 260),
    ));
    const wallet = await readExchangeBalance('bybit', CREDS, { fetchFn });
    expect(wallet).toEqual({ balance: 250, equity: 260 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('sums MEXC stablecoin equity', async () => {
    const fetchFn = vi.fn(async () => reply({
      success: true,
      data: [
        { currency: 'USDT', equity: '100.5' },
        { currency: 'USDC', equity: '20' },
        { currency: 'BTC', equity: '3' },
      ],
    }));
    expect(await readExchangeBalance('mexc', CREDS, { fetchFn })).toEqual({ balance: 120.5, equity: null });
  });

  it('throws on an exchange error and for an exchange it does not read', async () => {
    const fetchFn = vi.fn(async () => reply({ retCode: 10003, retMsg: 'API key is invalid.' }));
    await expect(readExchangeBalance('bybit', CREDS, { fetchFn })).rejects.toThrow('Bybit 10003');
    await expect(readExchangeBalance('vantage', CREDS, { fetchFn })).rejects.toBeInstanceOf(UnsupportedExchangeError);
  });
});

describe('linkedExchangeBalance', () => {
  const deps = (over = {}) => ({
    resolveCreds: vi.fn(async () => CREDS),
    rateLimit: vi.fn(async () => ({ count: 1 })),
    fetchFn: vi.fn(async () => reply(bybitWallet(1419.96, 1430.5))),
    ...over,
  });

  it('reads the wallet for the uid, on the shared exchange counter', async () => {
    const d = deps();
    expect(await linkedExchangeBalance('user1', ' Bybit ', d)).toEqual({ balance: 1419.96, equity: 1430.5 });
    expect(d.resolveCreds).toHaveBeenCalledWith('user1', 'bybit');
    expect(d.rateLimit).toHaveBeenCalledWith('rl:exch:user1', 60);
  });

  it('returns null without a stored key or for a broker it does not read', async () => {
    const noKey = deps({ resolveCreds: vi.fn(async () => null) });
    expect(await linkedExchangeBalance('user1', 'bybit', noKey)).toBeNull();
    expect(noKey.rateLimit).not.toHaveBeenCalled();
    expect(noKey.fetchFn).not.toHaveBeenCalled();

    const manual = deps();
    expect(await linkedExchangeBalance('user1', 'Vantage', manual)).toBeNull();
    expect(await linkedExchangeBalance('user1', '', manual)).toBeNull();
    expect(manual.resolveCreds).not.toHaveBeenCalled();
  });

  it('stops at the per-minute limit without calling the exchange', async () => {
    const d = deps({ rateLimit: vi.fn(async () => ({ count: EXCHANGE_READS_PER_MINUTE + 1 })) });
    expect(await linkedExchangeBalance('user1', 'bybit', d)).toEqual({ error: 'rate_limited' });
    expect(d.fetchFn).not.toHaveBeenCalled();
  });

  it('reports a key problem or a generic error instead of throwing', async () => {
    const badKey = deps({ fetchFn: vi.fn(async () => reply({ retCode: 33004, retMsg: 'api key expired' })) });
    expect(await linkedExchangeBalance('user1', 'bybit', badKey)).toEqual({ error: 'key_expired' });

    const down = deps({ fetchFn: vi.fn(async () => { throw new Error('network down'); }) });
    expect(await linkedExchangeBalance('user1', 'bybit', down)).toEqual({ error: 'exchange_error' });
  });
});

describe('readExchangeBalanceWithRelay', () => {
  const geoBlocked = () => vi.fn(async () => ({
    ok: false, status: 403, json: async () => { throw new SyntaxError('Unexpected token <'); },
  }));

  it('reads here and does not touch the relay when that works', async () => {
    const relay = { balance: vi.fn() };
    const fetchFn = vi.fn(async () => reply(bybitWallet(1419.96, 1430.5)));
    expect(await readExchangeBalanceWithRelay('bybit', CREDS, { relay, fetchFn })).toEqual({ balance: 1419.96, equity: 1430.5 });
    expect(relay.balance).not.toHaveBeenCalled();
  });

  it('asks the relay when the exchange blocks this location', async () => {
    const relay = { balance: vi.fn(async () => ({ ok: true, balance: 1419.96, equity: 1430.5 })) };
    const wallet = await readExchangeBalanceWithRelay('bybit', CREDS, { relay, fetchFn: geoBlocked() });
    expect(wallet).toEqual({ balance: 1419.96, equity: 1430.5 });
    expect(relay.balance).toHaveBeenCalledWith('bybit', CREDS);
  });

  it('does not send a key problem to the relay', async () => {
    const relay = { balance: vi.fn() };
    const fetchFn = vi.fn(async () => reply({ retCode: 33004, retMsg: 'api key expired' }));
    await expect(readExchangeBalanceWithRelay('bybit', CREDS, { relay, fetchFn })).rejects.toThrow('Bybit 33004');
    expect(relay.balance).not.toHaveBeenCalled();
  });

  it('keeps the first error when the relay fails or is missing', async () => {
    const down = { balance: vi.fn(async () => { throw new Error('relay unavailable'); }) };
    await expect(readExchangeBalanceWithRelay('bybit', CREDS, { relay: down, fetchFn: geoBlocked() })).rejects.toThrow('Unexpected token');
    const failed = { balance: vi.fn(async () => ({ ok: false, message: 'blocked there too' })) };
    await expect(readExchangeBalanceWithRelay('bybit', CREDS, { relay: failed, fetchFn: geoBlocked() })).rejects.toThrow('Unexpected token');
    await expect(readExchangeBalanceWithRelay('bybit', CREDS, { fetchFn: geoBlocked() })).rejects.toThrow('Unexpected token');
  });

  it('reports a key problem that only the relay could see', async () => {
    const relay = { balance: vi.fn(async () => ({ ok: false, message: 'Bybit 33004: api key expired' })) };
    await expect(readExchangeBalanceWithRelay('bybit', CREDS, { relay, fetchFn: geoBlocked() })).rejects.toThrow('Bybit 33004');
  });

  it('lets linkedExchangeBalance return the relayed wallet', async () => {
    const relay = { balance: vi.fn(async () => ({ ok: true, balance: 1419.96, equity: null })) };
    const wallet = await linkedExchangeBalance('user1', 'bybit', {
      resolveCreds: vi.fn(async () => CREDS),
      rateLimit: vi.fn(async () => ({ count: 1 })),
      relay,
      fetchFn: geoBlocked(),
    });
    expect(wallet).toEqual({ balance: 1419.96, equity: null });
  });
});

describe('exchangeRelayStub', () => {
  it('places one object per uid with the Middle East hint', () => {
    const ns = { idFromName: vi.fn((name) => `id:${name}`), get: vi.fn(() => ({ balance: vi.fn() })) };
    expect(exchangeRelayStub(ns, 'user1')).toBeTruthy();
    expect(ns.idFromName).toHaveBeenCalledWith('relay:user1');
    expect(ns.get).toHaveBeenCalledWith('id:relay:user1', { locationHint: RELAY_LOCATION_HINT });
    expect(RELAY_LOCATION_HINT).toBe('me');
  });

  it('returns null without a binding', () => {
    expect(exchangeRelayStub(undefined, 'user1')).toBeNull();
    expect(exchangeRelayStub({}, 'user1')).toBeNull();
  });
});
