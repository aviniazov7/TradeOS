import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ user: null }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: state.user }) }));

import { askSimulatorCoach, generateCoachReport } from './aiCoachService';

const answer = (body, init) => vi.fn(async () => (typeof body === 'string' ? new Response(body, init) : Response.json(body, init)));
const sent = (fetch) => { const [url, init] = fetch.mock.calls[0]; return { path: new URL(url).pathname, body: JSON.parse(init.body), auth: init.headers.Authorization }; };

describe('asking the AI', () => {
  beforeEach(() => { state.user = { getIdToken: async () => 'token' }; });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the simulator facts to their own path', async () => {
    const fetch = answer({ ok: true, text: 'תשובה' });
    vi.stubGlobal('fetch', fetch);
    expect(await askSimulatorCoach({ focus: 'setup', plan: {} })).toBe('תשובה');
    expect(sent(fetch)).toEqual({ path: '/ai-simulator', body: { stats: { focus: 'setup', plan: {} } }, auth: 'Bearer token' });
  });

  it('says so when the server is older than the simulator', async () => {
    // It answers any unknown path with a plain 200.
    vi.stubGlobal('fetch', answer('TradeOS Worker'));
    await expect(askSimulatorCoach({ focus: 'market' })).rejects.toThrow('לא זמין כרגע');
  });

  it('passes on what the server says, and does not show an empty answer', async () => {
    vi.stubGlobal('fetch', answer({ error: 'הגעת לתקרה היומית', quotaExceeded: true }, { status: 429 }));
    await expect(askSimulatorCoach({ focus: 'market' })).rejects.toMatchObject({ message: 'הגעת לתקרה היומית', quotaExceeded: true });
    vi.stubGlobal('fetch', answer({ ok: true, text: ' ' }));
    await expect(askSimulatorCoach({ focus: 'market' })).rejects.toThrow('לא החזיר תשובה');
  });

  it('still asks for journal and backtest reports as before', async () => {
    const fetch = answer({ ok: true, text: 'דוח' });
    vi.stubGlobal('fetch', fetch);
    expect(await generateCoachReport({ trades: 3 }, 'deep', 'backtest')).toBe('דוח');
    expect(sent(fetch)).toMatchObject({ path: '/ai-coach', body: { stats: { trades: 3 }, depth: 'deep', mode: 'backtest' } });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed'); }));
    await expect(generateCoachReport({})).rejects.toThrow('בעיית תקשורת');
  });
});
