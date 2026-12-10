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
});
