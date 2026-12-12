// @vitest-environment happy-dom
// The context objects and their hooks live in *Context.js; the provider
// components live in *Provider.jsx. These tests pin that wiring.
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { AuthContext, useAuth } from './AuthContext';
import { JournalContext, useJournalContext } from './JournalContext';
import { BacktestContext, useBacktestContext } from './BacktestContext';
import { LoggedOutAuth } from './AuthProvider';
import { getCoinIcon, getCachedImage } from '../services/coinImageCache';
import { tickerCoinKey } from '../utils/tickerMarks';

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
});

async function render(node) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(node); });
}

function Read({ useHook, onValue }) {
  const value = useHook();
  useEffect(() => { onValue(value); });
  return null;
}

describe('context hooks', () => {
  it.each([
    ['useAuth', useAuth, 'useAuth must be used within an AuthProvider'],
    ['useJournalContext', useJournalContext, 'useJournalContext must be inside JournalProvider'],
    ['useBacktestContext', useBacktestContext, 'useBacktestContext must be inside BacktestProvider'],
  ])('%s throws outside its provider', async (_name, useHook, message) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Read useHook={useHook} onValue={() => {}} />)).rejects.toThrow(message);
    spy.mockRestore();
  });

  it.each([
    ['useAuth', AuthContext, useAuth],
    ['useJournalContext', JournalContext, useJournalContext],
    ['useBacktestContext', BacktestContext, useBacktestContext],
  ])('%s reads the value of its context', async (_name, Ctx, useHook) => {
    const value = { marker: 'synthetic' };
    let seen = null;
    await render(<Ctx.Provider value={value}><Read useHook={useHook} onValue={(v) => { seen = v; }} /></Ctx.Provider>);
    expect(seen).toBe(value);
  });

  it('LoggedOutAuth gives useAuth a signed-out value', async () => {
    let seen = null;
    await render(<LoggedOutAuth><Read useHook={useAuth} onValue={(v) => { seen = v; }} /></LoggedOutAuth>);
    expect(seen.user).toBeNull();
    expect(seen.isPremium).toBe(false);
  });
});

describe('getCoinIcon', () => {
  it('looks up the cached image of the pair coin', () => {
    expect(getCoinIcon('BTCUSDT')).toBe(getCachedImage(tickerCoinKey('BTCUSDT')));
  });
});
