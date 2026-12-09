// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const fetchStockQuotes = vi.fn();
vi.mock('../services/stocksApi', () => ({
  fetchStockQuotes: (...args) => fetchStockQuotes(...args),
}));

const { useMarketQuotes } = await import('./useMarketQuotes');

function Probe({ symbols }) {
  const { quotes, loading } = useMarketQuotes(symbols);
  return <output>{loading ? 'loading' : JSON.stringify(quotes)}</output>;
}

let el;
let root;

async function render(node) {
  await act(async () => { root.render(node); });
}

describe('useMarketQuotes', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  beforeEach(() => {
    vi.useFakeTimers();
    fetchStockQuotes.mockReset();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });

  it('splits long symbol lists into requests of at most 40', async () => {
    const symbols = Array.from({ length: 45 }, (_, n) => `S${n}`);
    fetchStockQuotes.mockImplementation(async (chunk) => Object.fromEntries(chunk.map((s) => [s, { price: 1 }])));
    await render(<Probe symbols={symbols} />);
    expect(fetchStockQuotes).toHaveBeenCalledTimes(2);
    expect(fetchStockQuotes.mock.calls[0][0]).toHaveLength(40);
    expect(fetchStockQuotes.mock.calls[1][0]).toHaveLength(5);
    expect(Object.keys(JSON.parse(el.textContent))).toHaveLength(45);
  });

  it('keeps the last good quotes when a refresh comes back empty', async () => {
    fetchStockQuotes.mockResolvedValueOnce({ GC: { price: 2000 } }).mockResolvedValue({});
    await render(<Probe symbols={['GC']} />);
    expect(el.textContent).toBe('{"GC":{"price":2000}}');
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchStockQuotes).toHaveBeenCalledTimes(2);
    expect(el.textContent).toBe('{"GC":{"price":2000}}');
  });

  it('refreshes every minute with the new prices', async () => {
    fetchStockQuotes.mockResolvedValueOnce({ GC: { price: 2000 } }).mockResolvedValue({ GC: { price: 2010 } });
    await render(<Probe symbols={['GC']} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(el.textContent).toBe('{"GC":{"price":2010}}');
  });

  it('does not show one list\'s quotes under another', async () => {
    let resolveSecond;
    fetchStockQuotes
      .mockResolvedValueOnce({ GC: { price: 2000 } })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    await render(<Probe symbols={['GC']} />);
    await render(<Probe symbols={['ILS=X']} />);
    expect(el.textContent).toBe('loading');
    await act(async () => { resolveSecond({ 'ILS=X': { price: 3.7 } }); });
    expect(el.textContent).toBe('{"ILS=X":{"price":3.7}}');
  });

  it('skips the timer refresh while the page is hidden', async () => {
    fetchStockQuotes.mockResolvedValue({ GC: { price: 2000 } });
    await render(<Probe symbols={['GC']} />);
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchStockQuotes).toHaveBeenCalledTimes(1);
    spy.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fetchStockQuotes).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('stops loading after 15s when the Worker does not answer, then retries', async () => {
    // Like fetchStockQuotes: an aborted request resolves to {}.
    fetchStockQuotes.mockImplementationOnce((_, { signal }) => new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve({}));
    })).mockResolvedValue({ GC: { price: 2000 } });
    await render(<Probe symbols={['GC']} />);
    expect(el.textContent).toBe('loading');
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(el.textContent).toBe('{}');
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(fetchStockQuotes).toHaveBeenCalledTimes(2);
    expect(el.textContent).toBe('{"GC":{"price":2000}}');
  });
});
