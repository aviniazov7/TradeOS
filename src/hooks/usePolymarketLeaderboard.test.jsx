// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { usePolymarketLeaderboard } from './usePolymarketLeaderboard';

const calls = vi.hoisted(() => []);
vi.mock('../services/polymarketService', () => ({
  fetchLeaderboard: vi.fn(async (opts) => {
    calls.push(opts);
    const hex = (n) => `0x${String(n).padStart(40, '0')}`;
    if (!opts.cursor) {
      return { rows: Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, wallet: hex(i + 1), pnl: 1000 - i, volume: 20000, name: null })), nextCursor: 'P2' };
    }
    return { rows: [{ rank: 51, wallet: hex(51), pnl: 5, volume: 20000, name: null }], nextCursor: null };
  }),
}));

const handle = { current: null };
function Probe() {
  const lb = usePolymarketLeaderboard('esports');
  useEffect(() => { handle.current = lb; });
  return <output>{lb.loading ? 'loading' : `${lb.rows.length}:${lb.hasMore}`}</output>;
}

describe('usePolymarketLeaderboard (cursor paging)', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  it('loads one page, then the next page by cursor until the cursor ends', async () => {
    const el = document.createElement('div');
    const root = createRoot(el);
    await act(async () => { root.render(<Probe />); });
    expect(el.textContent).toBe('50:true');
    expect(calls[0]).toMatchObject({ category: 'esports', limit: 50 });
    expect(calls[0].cursor).toBeUndefined();

    await act(async () => { await handle.current.loadMore(); });
    expect(calls[1]).toEqual({ category: 'esports', cursor: 'P2' });
    expect(el.textContent).toBe('51:false');

    await act(async () => { await handle.current.loadMore(); });
    expect(calls).toHaveLength(2);
    await act(async () => { root.unmount(); });
  });
});
