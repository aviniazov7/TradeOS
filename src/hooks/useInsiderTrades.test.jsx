// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const fetchInsiderTrades = vi.fn();
vi.mock('../services/insiderApi', () => ({ fetchInsiderTrades: (...a) => fetchInsiderTrades(...a) }));
const { useInsiderTrades } = await import('./useInsiderTrades');

function Probe() {
  const { trades, error, loading } = useInsiderTrades();
  return <output>{loading ? 'loading' : `${trades.length}|${error || ''}`}</output>;
}

let el;
let root;
describe('useInsiderTrades', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    vi.useFakeTimers();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });

  it('keeps the list on screen when a refresh fails, and shows a first-load error', async () => {
    fetchInsiderTrades
      .mockResolvedValueOnce({ trades: [{ id: 'a' }], updatedAt: 'x', error: null })
      .mockResolvedValue({ trades: [], updatedAt: null, error: 'upstream failed' });
    await act(async () => { root.render(<Probe />); });
    expect(el.textContent).toBe('1|');
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    expect(fetchInsiderTrades).toHaveBeenCalledTimes(2);
    expect(el.textContent).toBe('1|');
  });

  it('reports the error when there is nothing to show', async () => {
    fetchInsiderTrades.mockReset().mockResolvedValue({ trades: [], updatedAt: null, error: 'sec_contact_missing' });
    await act(async () => { root.render(<Probe />); });
    expect(el.textContent).toBe('0|sec_contact_missing');
  });
});
