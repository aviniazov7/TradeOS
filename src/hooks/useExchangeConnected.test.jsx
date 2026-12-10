// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const getConnectedExchanges = vi.fn();
vi.mock('../services/exchangeService', () => ({
  getConnectedExchanges: (...a) => getConnectedExchanges(...a),
}));

const { useConnectedExchanges, useExchangeConnected } = await import('./useExchangeConnected');

let el;
let root;
const seen = [];
function Probe() {
  seen.push([useConnectedExchanges(), useExchangeConnected()]);
  return null;
}

async function render() {
  el = document.createElement('div');
  root = createRoot(el);
  await act(async () => { root.render(<Probe />); });
}

describe('useConnectedExchanges', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(async () => { await act(async () => root.unmount()); seen.length = 0; });

  it('starts unknown, then gives the connected ids', async () => {
    getConnectedExchanges.mockResolvedValue(['bybit', 'okx']);
    await render();
    expect(seen[0]).toEqual([null, null]);
    expect(seen.at(-1)).toEqual([['bybit', 'okx'], true]);
  });

  it('treats a failed check as nothing connected', async () => {
    getConnectedExchanges.mockRejectedValue(new Error('offline'));
    await render();
    expect(seen.at(-1)).toEqual([[], false]);
  });
});
