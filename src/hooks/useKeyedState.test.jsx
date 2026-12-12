// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { useKeyedState } from './useKeyedState';

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
});

// Records the value every committed render saw, and exposes the setter.
function Probe({ k, init, seen, onSet }) {
  const [value, set] = useKeyedState(k, init);
  useEffect(() => {
    seen.push(value);
    onSet(set);
  });
  return null;
}

async function render({ api, ...props }) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<Probe {...props} onSet={(set) => { api.set = set; }} />); });
}

describe('useKeyedState', () => {
  it('builds the state from the key on mount', async () => {
    const seen = [];
    await render({ k: 'a', init: (k) => `init-${k}`, seen, api: {} });
    expect(seen).toEqual(['init-a']);
  });

  it('resets in the same render when the key changes, with no stale commit', async () => {
    const seen = [];
    const api = {};
    const init = (k, prev) => ({ k, prev: prev?.k ?? null });
    await render({ k: 'a', init, seen, api });
    await render({ k: 'b', init, seen, api });
    expect(seen).toEqual([{ k: 'a', prev: null }, { k: 'b', prev: 'a' }]);
  });

  it('takes a value or an updater', async () => {
    const seen = [];
    const api = {};
    await render({ k: 'a', init: () => 1, seen, api });
    await act(async () => { api.set(5); });
    await act(async () => { api.set((n) => n + 1); });
    expect(seen.at(-1)).toBe(6);
  });

  it('drops a write made with the setter of an old key', async () => {
    const seen = [];
    const api = {};
    await render({ k: 'a', init: (k) => k, seen, api });
    const oldSet = api.set;
    await render({ k: 'b', init: (k) => k, seen, api });
    await act(async () => { oldSet('late answer for a'); });
    expect(seen.at(-1)).toBe('b');
    await act(async () => { api.set('fresh for b'); });
    expect(seen.at(-1)).toBe('fresh for b');
  });
});
