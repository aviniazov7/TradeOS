import { describe, expect, it, vi } from 'vitest';
import { coins, readToken, readWallet, summarize, walletErrorMessage, walletKind } from './walletHoldings.js';

// Made-up balances in the shape of Alchemy's "Tokens By Wallet".
const EVM = `0x${'a'.repeat(40)}`;
const SOL = 'So11111111111111111111111111111111111111112';
const BTC = `bc1q${'x'.repeat(38)}`;
const usd = (value) => [{ currency: 'usd', value: String(value), lastUpdatedAt: '2026-12-26T21:00:00Z' }];
const hex = (amount, decimals) => `0x${(BigInt(Math.round(amount * 1e6)) * 10n ** BigInt(decimals - 6)).toString(16)}`;
const eth = (amount, network = 'eth-mainnet', price = 1500) => ({ network, address: EVM, tokenAddress: null, tokenBalance: hex(amount, 18), tokenMetadata: { decimals: null, logo: null, name: null, symbol: null }, tokenPrices: usd(price) });
const usdc = (amount, network = 'base-mainnet') => ({ network, address: EVM, tokenAddress: '0xb', tokenBalance: hex(amount, 6), tokenMetadata: { decimals: 6, logo: 'https://logo/usdc.png', name: 'USD Coin', symbol: 'USDC' }, tokenPrices: usd(1) });
const page = (tokens, pageKey) => new Response(JSON.stringify({ data: { tokens, ...(pageKey && { pageKey }) } }));
const asked = (fetchImpl, i = 0) => JSON.parse(fetchImpl.mock.calls[i][1].body);

function memoryCache() {
  const store = new Map();
  return { store, match: async (req) => store.get(req.url)?.clone(), put: async (req, res) => { store.set(req.url, res); } };
}

describe('the kind of an address', () => {
  it('tells the networks apart', () => {
    expect([EVM, SOL, BTC, '1BoatSLRHtKNngkdXEeobR76b53LETtpyT'].map(walletKind)).toEqual(['evm', 'sol', 'btc', 'btc']);
    for (const bad of ['', null, undefined, 5, '0x12', `${EVM}a`, 'https://example.com']) expect(walletKind(bad)).toBeNull();
  });
});

describe('one token', () => {
  it('has its amount from the smallest unit, and its value from the dollar price', () => {
    expect(readToken(eth(2))).toEqual({ symbol: 'ETH', name: 'Ethereum', usd: 3000, amount: 2, chain: 'eth', logo: null });
    expect(readToken(usdc(12.5))).toMatchObject({ symbol: 'USDC', usd: 12.5, amount: 12.5, chain: 'base', logo: 'https://logo/usdc.png' });
    expect(readToken(eth(3, 'bnb-mainnet', 400))).toMatchObject({ symbol: 'BNB', chain: 'bsc', usd: 1200 });
    expect(readToken({ ...eth(0, 'solana-mainnet', 60), tokenBalance: '2500000000' })).toMatchObject({ symbol: 'SOL', amount: 2.5, usd: 150, chain: 'solana' });
    expect(coins('0x', 18) + coins('junk', 18) + coins(null, 18) + coins('0x1', undefined) + coins('0x1', -1)).toBe(0);
  });

  it('is left out when it has no price, no known decimals, or only its own word for its value', () => {
    expect(readToken({ ...usdc(5), tokenPrices: [] })).toBeNull();
    expect(readToken({ ...usdc(5), tokenPrices: [{ currency: 'eur', value: '1' }] })).toBeNull();
    expect(readToken({ ...usdc(5), tokenMetadata: { symbol: 'X', logo: 'https://logo/x.png' } })).toBeNull();
    // A scam: a huge balance with a price, and nobody knows it.
    expect(readToken({ ...usdc(9_000_000), tokenMetadata: { decimals: 6, symbol: 'CLAIM', logo: null } })).toBeNull();
    expect(readToken({ ...eth(1), network: 'some-other-chain' })).toBeNull();
    expect(readToken(null)).toBeNull();
  });

  it('counts in the sum also when it is too small for the list', () => {
    const sum = summarize([readToken(usdc(0.5)), readToken(eth(1)), readToken(usdc(20)), readToken(eth(1, 'base-mainnet'))]);
    expect(sum.totalUsd).toBeCloseTo(3020.5);
    expect(sum.chains).toEqual([{ chain: 'base', usd: 1520.5 }, { chain: 'eth', usd: 1500 }]);
    expect(sum.tokens.map((t) => t.usd)).toEqual([1500, 1500, 20]);
  });
});

describe('a wallet', () => {
  it('is read from seven networks in two requests, and from Solana in one', async () => {
    const fetchImpl = vi.fn(async (url, { body }) => page(body.includes('eth-mainnet') ? [eth(1), usdc(100)] : [eth(1, 'opt-mainnet')]));
    const wallet = await readWallet({ address: EVM, key: 'k', fetchImpl });
    expect(wallet).toMatchObject({ totalUsd: 3100, chains: [{ chain: 'eth' }, { chain: 'optimism' }, { chain: 'base' }] });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.g.alchemy.com/data/v1/k/assets/tokens/by-address');
    const groups = [asked(fetchImpl, 0), asked(fetchImpl, 1)].map((b) => b.addresses[0].networks);
    for (const group of groups) expect(group.length).toBeLessThanOrEqual(5);
    expect(new Set(groups.flat()).size).toBe(7);
    expect(asked(fetchImpl)).toMatchObject({ withMetadata: true, withPrices: true, includeNativeTokens: true });

    const solana = vi.fn(async () => page([{ ...eth(0, 'solana-mainnet', 60), tokenBalance: '1000000000' }]));
    expect(await readWallet({ address: SOL, key: 'k', fetchImpl: solana })).toMatchObject({ totalUsd: 60, chains: [{ chain: 'solana', usd: 60 }] });
    expect(asked(solana).addresses).toEqual([{ address: SOL, networks: ['solana-mainnet'] }]);
  });

  it('is read to its last page, and not without an end', async () => {
    const two = vi.fn().mockResolvedValueOnce(page([usdc(1)], 'next')).mockResolvedValueOnce(page([usdc(2)]));
    expect((await readWallet({ address: SOL, key: 'k', fetchImpl: two })).totalUsd).toBe(3);
    expect(asked(two, 1).pageKey).toBe('next');
    const endless = vi.fn(async () => page([usdc(1)], 'again'));
    await readWallet({ address: SOL, key: 'k', fetchImpl: endless });
    expect(endless).toHaveBeenCalledTimes(5);
  });

  it('is shown without the two smaller networks when only they fail', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = vi.fn(async (url, { body }) => (body.includes('eth-mainnet') ? page([eth(1)]) : new Response('no', { status: 500 })));
    expect((await readWallet({ address: EVM, key: 'k', fetchImpl })).totalUsd).toBe(1500);
    warn.mockRestore();
  });

  it('comes from the cache the second time, in any letter case', async () => {
    const cache = memoryCache();
    const fetchImpl = vi.fn(async () => page([eth(1)]));
    await readWallet({ address: EVM, key: 'k', cache, fetchImpl });
    const calls = fetchImpl.mock.calls.length;
    const again = await readWallet({ address: `0x${'A'.repeat(40)}`, key: 'k', cache, fetchImpl });
    expect(again.totalUsd).toBeGreaterThan(0);
    expect(fetchImpl).toHaveBeenCalledTimes(calls);
    // The key is not in what is kept.
    expect([...cache.store.keys()].join()).not.toContain('/k/');
  });

  it('of Bitcoin needs no key', async () => {
    const fetchImpl = vi.fn(async (url) => new Response(JSON.stringify(url.includes('mempool') ? { chain_stats: { funded_txo_sum: 3e8, spent_txo_sum: 1e8 }, mempool_stats: {} } : { price: '50000' })));
    expect(await readWallet({ address: BTC, fetchImpl })).toEqual({ totalUsd: 100000, chains: [{ chain: 'bitcoin', usd: 100000 }], tokens: [{ symbol: 'BTC', name: 'Bitcoin', usd: 100000, amount: 2, chain: 'bitcoin', logo: null }] });
  });

  it('says in Hebrew what went wrong, and never passes on the words of the source or the key', async () => {
    const words = async (options) => { try { await readWallet({ address: SOL, key: 'secret-key', ...options }); } catch (err) { return [err.code, walletErrorMessage(err), JSON.stringify(err) + err.message]; } return null; };
    const status = (code) => vi.fn(async () => new Response('{"message":"Your free usage is paused"}', { status: code }));
    const results = await Promise.all([words({ key: '' }), words({ fetchImpl: status(403) }), words({ fetchImpl: status(429) }), words({ fetchImpl: status(500) }), words({ fetchImpl: vi.fn(async () => new Response('<html>')) }), words({ fetchImpl: vi.fn(async () => { throw new Error('https://x/secret-key failed'); }) })]);
    expect(results.map(([code]) => code)).toEqual(['key', 'key', 'busy', 'source', 'source', 'source']);
    for (const [, message, raw] of results) {
      expect(message).toMatch(/^[א-ת\s.,]+$/);
      expect(raw).not.toMatch(/secret-key|paused/);
    }
  });
});
