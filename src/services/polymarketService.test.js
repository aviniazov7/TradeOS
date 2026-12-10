import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dataRows, fetchActivity, fetchHolders, fetchLeaderboard, fetchPositions, fetchTrades,
  normalizeActivity, normalizePosition, normalizeTrade,
} from './polymarketService';

// Synthetic rows shaped like Data API v2 (snake_case, wrapped in { data, pagination }).
const W1 = `0x${'a'.repeat(40)}`;
const W2 = `0x${'b'.repeat(40)}`;
const COND = `0x${'c'.repeat(64)}`;

function mockFetch(body, { ok = true, status = 200 } = {}) {
  const calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    calls.push(String(url));
    return { ok, status, json: async () => body };
  }));
  return calls;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('dataRows', () => {
  it('unwraps v2 and accepts a bare array', () => {
    expect(dataRows({ data: [1, 2] })).toEqual([1, 2]);
    expect(dataRows([3])).toEqual([3]);
    expect(dataRows({ error: 'x' })).toEqual([]);
    expect(dataRows(null)).toEqual([]);
  });
});

describe('fetchLeaderboard (v2)', () => {
  const page = {
    data: [
      { rank: 1, user_id: W1, pnl: 1200.5, volume: 50000, user_name: 'whale', profile_image: 'https://img.example/a.png', x_username: 'wx', verified: true },
      { rank: 2, user_id: W2, pnl: 900, volume: 0, user_name: `${W2}-1759935795465`, profile_image: '', x_username: '', verified: false },
      { rank: 3, user_id: W1, pnl: 1, volume: 1, user_name: 'dupe' },
      { rank: 4, user_id: 'not-a-wallet', pnl: 1, volume: 1 },
    ],
    pagination: { limit: 50, offset: 0, has_more: true, next_cursor: 'CUR2' },
  };

  it('calls /v2/leaderboard without offset and maps snake_case rows', async () => {
    const calls = mockFetch(page);
    const out = await fetchLeaderboard({ category: 'crypto' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe('https://data-api.polymarket.com/v2/leaderboard?timePeriod=month&orderBy=PNL&limit=50&category=crypto');
    expect(calls[0]).not.toContain('offset');
    expect(out.nextCursor).toBe('CUR2');
    expect(out.rows).toEqual([
      { rank: 1, wallet: W1, name: 'whale', xUsername: 'wx', verified: true, volume: 50000, pnl: 1200.5, profileImage: 'https://img.example/a.png' },
      { rank: 2, wallet: W2, name: null, xUsername: null, verified: false, volume: 0, pnl: 900, profileImage: null },
    ]);
  });

  it('continues with the cursor only, and ends with a null cursor', async () => {
    const calls = mockFetch({ data: [], pagination: { has_more: false, next_cursor: null } });
    const out = await fetchLeaderboard({ category: 'overall', cursor: 'a b/c' });
    expect(calls[0]).toBe('https://data-api.polymarket.com/v2/leaderboard?cursor=a%20b%2Fc');
    expect(out).toEqual({ rows: [], nextCursor: null });
  });

  it('throws on an HTTP error, like the retired v1 410', async () => {
    mockFetch({ error: 'Data API v1 has been retired' }, { ok: false, status: 410 });
    await expect(fetchLeaderboard()).rejects.toThrow('Polymarket 410');
  });
});

describe('positions, activity, holders, trades (v2)', () => {
  it('maps a v2 position, including the renamed size, price, cost and P&L', async () => {
    const calls = mockFetch({ data: [{
      proxy_wallet: W1, condition_id: COND, current_size: 100, avg_price: 0.4, current_price: 0.5,
      entry_cost_usdc: 40, current_value: 50, unrealized_pnl: 10, percent_pnl: 25, realized_pnl: -3,
      redeemable: false, end_date: '2027-01-01', title: 'Synthetic market?', slug: 's', event_slug: 'e',
      icon: 'javascript:alert(1)', outcome: 'Yes',
    }], pagination: {} });
    const [p] = await fetchPositions(W1, { limit: 60 });
    expect(calls[0]).toBe(`https://data-api.polymarket.com/v2/positions?user=${W1}&limit=60`);
    expect(p).toEqual({
      wallet: W1, conditionId: COND, title: 'Synthetic market?', slug: 's', eventSlug: 'e', icon: null, outcome: 'Yes',
      size: 100, avgPrice: 0.4, curPrice: 0.5, initialValue: 40, currentValue: 50, cashPnl: 10, percentPnl: 25,
      realizedPnl: -3, redeemable: false, endDate: '2027-01-01',
    });
  });

  it('skips the call for a bad wallet', async () => {
    const calls = mockFetch({ data: [] });
    expect(await fetchPositions('0x123')).toEqual([]);
    expect(await fetchActivity('nope')).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('maps v2 activity; an empty side becomes null', async () => {
    const calls = mockFetch({ data: [{
      proxy_wallet: W1, timestamp: 1700000000, condition_id: COND, type: 'REDEEM', size: 12, usdc_size: 12,
      transaction_hash: '0xtx', price: 0, side: '', outcome_index: 1, title: 'T', slug: 's', event_slug: 'e', outcome: 'No',
    }] });
    const [a] = await fetchActivity(W1, { limit: 10 });
    expect(calls[0]).toBe(`https://data-api.polymarket.com/v2/activity?user=${W1}&limit=10`);
    expect(a).toMatchObject({ id: `0xtx-${COND}-1`, type: 'REDEEM', side: null, usdcSize: 12, outcomeIndex: 1, conditionId: COND, eventSlug: 'e' });
  });

  it('asks holders by condition and maps v2 holder rows', async () => {
    const calls = mockFetch({ data: [{
      token_id: '42',
      holders: [
        { proxy_wallet: W2, name: '', pseudonym: 'Calm-Otter', amount: 5, outcome_index: 0, profile_image: 'https://img.example/b.png', profile_image_optimized: '' },
        { proxy_wallet: 'bad', amount: 1 },
      ],
    }] });
    const out = await fetchHolders(COND);
    expect(calls[0]).toBe(`https://data-api.polymarket.com/v2/holders?condition=${COND}&limit=20`);
    expect(out).toEqual([{ token: '42', holders: [{ wallet: W2, name: 'Calm-Otter', profileImage: 'https://img.example/b.png', amount: 5, outcomeIndex: 0 }] }]);
  });

  it('maps v2 trades and drops bad wallets', async () => {
    const calls = mockFetch({ data: [
      { proxy_wallet: W1, side: 'BUY', condition_id: COND, size: 10, price: 0.5, timestamp: 1700000000, title: 'T', event_slug: 'e', outcome: 'Up', name: 'Trader', transaction_hash: '0xtx' },
      { proxy_wallet: 'bad', size: 1, price: 1 },
    ] });
    const out = await fetchTrades({ limit: 100 });
    expect(calls[0]).toBe('https://data-api.polymarket.com/v2/trades?limit=100');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ wallet: W1, side: 'BUY', usd: 5, name: 'Trader', eventSlug: 'e', conditionId: COND });
  });
});

describe('the old camelCase names still read', () => {
  it('keeps the trade id identical for the socket and REST shapes', () => {
    const v2 = normalizeTrade({ proxy_wallet: W1, condition_id: COND, transaction_hash: '0xtx', timestamp: 5, side: 'SELL', size: 2, price: 0.5 });
    const camel = normalizeTrade({ proxyWallet: W1, conditionId: COND, transactionHash: '0xtx', timestamp: 5, side: 'SELL', size: 2, price: 0.5 });
    expect(v2.id).toBe(`0xtx-${W1}-${COND}-5-SELL-2`);
    expect(camel.id).toBe(v2.id);
  });

  it('reads camelCase positions and activity', () => {
    expect(normalizePosition({ proxyWallet: W1, conditionId: COND, size: 3, curPrice: 0.2, cashPnl: 1 })).toMatchObject({ wallet: W1, size: 3, curPrice: 0.2, cashPnl: 1 });
    expect(normalizeActivity({ transactionHash: '0xa', conditionId: COND, outcomeIndex: 0, usdcSize: 4 })).toMatchObject({ id: `0xa-${COND}-0`, usdcSize: 4 });
  });
});
