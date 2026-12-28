// @vitest-environment happy-dom
// users/{uid}.photoURL is written at the signup. The admin page reads it, so it
// has to follow the picture of the account when that one changes.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const auth = vi.hoisted(() => ({ emit: null }));
const api = vi.hoisted(() => ({
  getUserProfile: vi.fn(),
  setUserProfile: vi.fn(async () => {}),
  setUserSetting: vi.fn(async () => {}),
  subscribeToUserProfile: vi.fn(() => () => {}),
  touchLastActive: vi.fn(async () => {}),
  timestamp: () => 'now',
}));

vi.mock('../services/authService', () => {
  const none = vi.fn(async () => {});
  return {
    onAuthChange: (cb) => { auth.emit = cb; return () => {}; },
    handleRedirectResult: none, loginWithGoogle: none, loginWithGoogleIdToken: none, registerWithEmail: none,
    loginWithEmail: none, logout: none, resetPassword: none, changePassword: none, reauthenticate: none,
    deleteAuthUser: none, sendVerificationEmail: none, refreshEmailVerified: none,
  };
});
vi.mock('../services/accountData', () => api);
vi.mock('../services/exchangeCredentialMigration', () => ({ migratePlaintextExchangeKeys: vi.fn(async () => {}) }));

import { AuthProvider } from './AuthProvider';

const OLD = 'https://example.com/old.jpg';
const NEW = 'https://example.com/new.jpg';
const HOUR = 60 * 60 * 1000;

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root;
let host;
beforeEach(async () => {
  vi.clearAllMocks();
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => { root.render(<AuthProvider><i /></AuthProvider>); });
});
afterEach(async () => { await act(async () => { root.unmount(); }); });

async function signIn({ account, saved, lastActive = Date.now() }) {
  api.getUserProfile.mockResolvedValue({ exists: true, data: { photoURL: saved, lastActive } });
  await act(async () => { auth.emit({ uid: 'user1', email: 'dana@example.com', photoURL: account }); });
  await vi.waitFor(() => expect(api.getUserProfile).toHaveBeenCalled());
  await act(async () => { await Promise.resolve(); });
}

describe('the saved picture of the account', () => {
  it('is updated when the account has another picture, also within the hour', async () => {
    await signIn({ account: NEW, saved: OLD });
    expect(api.touchLastActive).toHaveBeenCalledTimes(1);
    expect(api.touchLastActive).toHaveBeenCalledWith('user1', { photoURL: NEW });
  });

  it('is written for a profile that has none', async () => {
    await signIn({ account: NEW, saved: null });
    expect(api.touchLastActive).toHaveBeenCalledWith('user1', { photoURL: NEW });
  });

  it('is not written again when nothing changed', async () => {
    await signIn({ account: OLD, saved: OLD });
    expect(api.touchLastActive).not.toHaveBeenCalled();
  });

  it('stays out of the hourly stamp when nothing changed', async () => {
    await signIn({ account: OLD, saved: OLD, lastActive: Date.now() - 2 * HOUR });
    expect(api.touchLastActive).toHaveBeenCalledWith('user1', {});
  });

  it('is kept when the account has no picture', async () => {
    await signIn({ account: null, saved: OLD });
    expect(api.touchLastActive).not.toHaveBeenCalled();
  });
});
