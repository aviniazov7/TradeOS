import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'id-token-test' } } }));

import {
  IBKR_RECONNECT_CODES, connectIbkrFlex, disconnectIbkrFlex, getIbkrFlexStatus, syncIbkrFlexStatement,
  validFlexQueryId, validFlexToken,
} from './ibkrService';

// Synthetic values only.
const TOKEN = '111122223333444455556666';

let fetchMock;
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  fetchMock = vi.fn(async () => reply(200, { ok: true }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ibkrService', () => {
  it('sends the token once, on connect, with the session', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { ok: true, queryId: '987654' }));
    await expect(connectIbkrFlex({ token: TOKEN, queryId: '987654' })).resolves.toEqual({ ok: true, queryId: '987654' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/broker\/ibkr\/connect$/);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer id-token-test');
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN, queryId: '987654' });
  });

  it('syncs and disconnects with no token in the request', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { ok: true, statement: '<FlexQueryResponse />' }));
    await expect(syncIbkrFlexStatement()).resolves.toBe('<FlexQueryResponse />');
    await disconnectIbkrFlex();
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toMatch(/\/broker\/ibkr\/(sync|disconnect)$/);
      expect(init.body || '').not.toContain(TOKEN);
    }
  });

  it('reads the status with a GET', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { connected: true, queryId: '987654' }));
    await expect(getIbkrFlexStatus()).resolves.toEqual({ connected: true, queryId: '987654' });
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
  });

  it("shows the Worker's sentence and keeps its reason code", async () => {
    fetchMock.mockResolvedValueOnce(reply(400, { error: 'token_expired', message: 'תוקף ה-Token פג.' }));
    const err = await syncIbkrFlexStatement().catch((e) => e);
    expect(err.message).toBe('תוקף ה-Token פג.');
    expect(err.code).toBe('token_expired');
    expect(IBKR_RECONNECT_CODES.has(err.code)).toBe(true);
  });

  it('falls back to a fixed sentence when the Worker cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err = await connectIbkrFlex({ token: TOKEN, queryId: '1' }).catch((e) => e);
    expect(err.code).toBe('provider_unavailable');
    expect(err.message).toContain('Interactive Brokers');
  });

  it('checks the formats like the Worker does', () => {
    expect(validFlexToken(TOKEN)).toBe(true);
    expect(validFlexToken('abc')).toBe(false);
    expect(validFlexToken(`${TOKEN} `)).toBe(false);
    expect(validFlexQueryId('987654')).toBe(true);
    expect(validFlexQueryId('98-76')).toBe(false);
  });
});
