// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';

const net = vi.hoisted(() => ({ calls: [] }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ isPremium: true }) }));
vi.mock('../../hooks/usePolymarketLeaderboard', () => ({ usePolymarketLeaderboard: () => ({ rows: [] }) }));
vi.mock('../../hooks/usePolymarketWatch', () => ({ usePolymarketWatch: () => ({ watchedSet: new Set() }) }));
vi.mock('../../hooks/usePolymarkets', () => ({ useMarketHolders: () => ({ holders: [], loading: false }) }));
vi.mock('../../services/polymarketService', () => ({
  marketUrl: () => 'https://example.invalid/market',
  fetchMarketByCondition: (id, opts) => {
    let resolve; let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    net.calls.push({ id, opts, resolve, reject });
    return promise;
  },
}));

import MarketDetailPage from './MarketDetailPage';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});

let root = null;
let host = null;
let go = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  net.calls = [];
});

function Nav() {
  const navigate = useNavigate();
  useEffect(() => { go = navigate; }, [navigate]);
  return null;
}

async function mount(path) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LazyMotion features={domAnimation} strict>
        <MemoryRouter initialEntries={[path]}>
          <Nav />
          <Routes>
            <Route path="/m/:conditionId" element={<MarketDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LazyMotion>,
    );
  });
}
const market = (id, question) => ({ conditionId: id, question, outcomes: [], endDate: null });

describe('MarketDetailPage loading by id', () => {
  it('loads the market from its id', async () => {
    await mount('/m/c1');
    expect(net.calls.map((c) => c.id)).toEqual(['c1']);
    await act(async () => { net.calls[0].resolve(market('c1', 'Will A happen?')); });
    expect(host.textContent).toContain('Will A happen?');
  });

  it('shows "not found" when the id has no market', async () => {
    await mount('/m/c1');
    await act(async () => { net.calls[0].resolve(null); });
    expect(host.textContent).toContain('השוק לא נמצא');
  });

  it('never shows the previous market under a new id', async () => {
    await mount('/m/c1');
    await act(async () => { net.calls[0].resolve(market('c1', 'Will A happen?')); });
    await act(async () => { go('/m/c2'); });
    expect(host.textContent).not.toContain('Will A happen?');
    await act(async () => { net.calls[1].resolve(market('c2', 'Will B happen?')); });
    expect(host.textContent).toContain('Will B happen?');
  });

  it('clears an earlier "not found" when another id is opened', async () => {
    await mount('/m/c1');
    await act(async () => { net.calls[0].resolve(null); });
    await act(async () => { go('/m/c2'); });
    expect(host.textContent).not.toContain('השוק לא נמצא');
  });
});
