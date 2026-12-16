// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// iOS home-screen app (standalone) sign-in with a Google ID token.
// Synthetic tokens only.

const h = vi.hoisted(() => ({ signInWithCredential: null }));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn(),
  signOut: vi.fn(),
  deleteUser: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signInWithCredential: (...args) => h.signInWithCredential(...args),
  GoogleAuthProvider: { credential: (idToken) => ({ idToken }) },
  getRedirectResult: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  updateProfile: vi.fn(),
  updatePassword: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  sendEmailVerification: vi.fn(),
  browserPopupRedirectResolver: class {},
}));

vi.mock('./firebase', () => ({
  auth: { currentUser: null },
  googleProvider: {},
  rememberSignedInAccount: vi.fn(),
  forgetSignedInAccount: vi.fn(),
}));

let authService;

beforeAll(async () => {
  window.matchMedia = (q) => ({ matches: q === '(display-mode: standalone)' });
  authService = await import('./authService');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('loginWithGoogleIdToken in the iOS home-screen app', () => {
  it('runs in standalone mode for these tests', () => {
    expect(authService.isStandalone).toBe(true);
  });

  it('signs in with the Google credential after the network pause', async () => {
    vi.useFakeTimers();
    h.signInWithCredential = vi.fn(async (_auth, cred) => ({ user: { uid: 'u1' }, cred }));
    const pending = authService.loginWithGoogleIdToken('synthetic-id-token');
    await vi.advanceTimersByTimeAsync(1200);
    const result = await pending;
    expect(result.cred).toEqual({ idToken: 'synthetic-id-token' });
    expect(h.signInWithCredential).toHaveBeenCalledTimes(1);
  });

  it('throws the real network error and never calls a token Worker', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const networkError = Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), {
      code: 'auth/network-request-failed',
    });
    h.signInWithCredential = vi.fn(async () => { throw networkError; });
    const pending = authService.loginWithGoogleIdToken('synthetic-id-token');
    const assertion = expect(pending).rejects.toBe(networkError);
    await vi.advanceTimersByTimeAsync(1200);
    await assertion;
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
