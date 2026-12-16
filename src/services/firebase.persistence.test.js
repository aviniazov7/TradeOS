// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ persistence: null }));

vi.mock('firebase/app', () => ({ initializeApp: () => ({ name: '[DEFAULT]' }) }));
vi.mock('firebase/app-check', () => ({ initializeAppCheck: () => {}, ReCaptchaV3Provider: class {} }));
vi.mock('firebase/auth', () => ({
  initializeAuth: (_app, options) => { seen.persistence = options.persistence; return {}; },
  GoogleAuthProvider: class {},
  browserLocalPersistence: 'LOCAL',
  browserSessionPersistence: 'SESSION',
  connectAuthEmulator: () => {},
}));

const AUTH_USER_KEY = 'firebase:authUser:test-key:[DEFAULT]';
const LAST_ACCOUNT_KEY = 'tradeos:lastAuthUser';
// The key Firebase uses with the app's real apiKey (no VITE_FIREBASE_API_KEY in tests).
const APP_USER_KEY = 'firebase:authUser:AIzaSyAL7ni8lEqSmd5i6BfA9P3cvlBWEtOgcQ8:[DEFAULT]';

function setStandalone(value) {
  Object.defineProperty(window.navigator, 'standalone', { value, configurable: true });
}

describe('firebase auth persistence at startup', () => {
  beforeEach(() => {
    vi.resetModules();
    seen.persistence = null;
    localStorage.clear();
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ uid: 'pwa-user' }));
  });
  afterEach(() => {
    delete window.navigator.standalone;
    localStorage.clear();
    sessionStorage.clear();
  });

  it('iOS home-screen app: local persistence, and the saved user is kept', async () => {
    setStandalone(true);
    await import('./firebase');
    expect(seen.persistence).toBe('LOCAL');
    expect(localStorage.getItem(AUTH_USER_KEY)).toContain('pwa-user');
  });

  it('browser tab: session persistence, and a shared user is cleared', async () => {
    setStandalone(false);
    await import('./firebase');
    expect(seen.persistence).toBe('SESSION');
    expect(localStorage.getItem(AUTH_USER_KEY)).toBeNull();
  });

  it('no navigator.standalone (Android, desktop): session persistence', async () => {
    await import('./firebase');
    expect(seen.persistence).toBe('SESSION');
  });

  it('new browser tab: opens signed in to the last account', async () => {
    localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify({ uid: 'last-user' }));
    await import('./firebase');
    expect(seen.persistence).toBe('SESSION');
    expect(JSON.parse(sessionStorage.getItem(APP_USER_KEY)).uid).toBe('last-user');
  });

  it('a tab with its own account keeps it', async () => {
    localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify({ uid: 'last-user' }));
    sessionStorage.setItem(APP_USER_KEY, JSON.stringify({ uid: 'this-tab' }));
    await import('./firebase');
    expect(JSON.parse(sessionStorage.getItem(APP_USER_KEY)).uid).toBe('this-tab');
  });

  it('remembers this tab after sign-in and forgets it on sign-out', async () => {
    const fb = await import('./firebase');
    sessionStorage.setItem(APP_USER_KEY, JSON.stringify({ uid: 'tab-user' }));
    fb.rememberSignedInAccount();
    expect(JSON.parse(localStorage.getItem(LAST_ACCOUNT_KEY)).uid).toBe('tab-user');
    fb.forgetSignedInAccount('tab-user');
    expect(localStorage.getItem(LAST_ACCOUNT_KEY)).toBeNull();
  });

  it('iOS home-screen app: does not seed or keep a last-account copy', async () => {
    setStandalone(true);
    localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify({ uid: 'last-user' }));
    const fb = await import('./firebase');
    expect(sessionStorage.getItem(APP_USER_KEY)).toBeNull();
    sessionStorage.setItem(APP_USER_KEY, JSON.stringify({ uid: 'x' }));
    fb.rememberSignedInAccount();
    expect(JSON.parse(localStorage.getItem(LAST_ACCOUNT_KEY)).uid).toBe('last-user');
  });
});
