import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  auth: { currentUser: null },
  listener: null,
  calls: [],
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth, cb) => { h.listener = cb; return () => {}; },
  signOut: vi.fn(async () => { h.calls.push('signOut'); }),
  deleteUser: vi.fn(async () => { h.calls.push('deleteUser'); }),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signInWithCredential: vi.fn(),
  signInWithCustomToken: vi.fn(),
  GoogleAuthProvider: class {},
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
  auth: h.auth,
  googleProvider: {},
  rememberSignedInAccount: vi.fn(() => { h.calls.push('remember'); }),
  forgetSignedInAccount: vi.fn((uid) => { h.calls.push(`forget:${uid}`); }),
}));

const { onAuthChange, logout, deleteAuthUser } = await import('./authService');

describe('authService keeps the last account for new tabs', () => {
  beforeEach(() => {
    h.calls.length = 0;
    h.auth.currentUser = null;
  });

  it('remembers the account when a user signs in, then calls back', () => {
    const seen = [];
    onAuthChange((user) => { seen.push(user?.uid ?? null); h.calls.push('callback'); });
    h.listener({ uid: 'u1' });
    expect(h.calls).toEqual(['remember', 'callback']);
    expect(seen).toEqual(['u1']);
  });

  it('does not remember anything on a signed-out change', () => {
    const seen = [];
    onAuthChange((user) => { seen.push(user); });
    h.listener(null);
    expect(h.calls).toEqual([]);
    expect(seen).toEqual([null]);
  });

  it('forgets the signed-in account before signing out', async () => {
    h.auth.currentUser = { uid: 'u1' };
    await logout();
    expect(h.calls).toEqual(['forget:u1', 'signOut']);
  });

  it('forgets a deleted account only after the delete succeeds', async () => {
    h.auth.currentUser = { uid: 'u2' };
    await deleteAuthUser();
    expect(h.calls).toEqual(['deleteUser', 'forget:u2']);
  });
});
