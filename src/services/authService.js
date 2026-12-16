import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
  GoogleAuthProvider,
  getRedirectResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  updatePassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import { auth, googleProvider, rememberSignedInAccount, forgetSignedInAccount } from './firebase';
import { emailReauthMissingPassword, displayNameProblem } from '../utils/profileAccount';
import { startGoogleSignIn } from '../utils/googleSignInFlow';

/** Detect standalone PWA mode */
export const isStandalone =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true);

/** Exchange a Google ID token (from GIS) for a Firebase session.
 * In the iOS home-screen app, wait a moment first: the network may need to
 * recover after the Google sign-in overlay closes. A failure is thrown as is.
 * (A Worker that minted custom tokens used to be the fallback here. No build
 * ever set its URL, so it only failed with a config message; it was removed.) */
export async function loginWithGoogleIdToken(idToken) {
  if (isStandalone) await new Promise(r => setTimeout(r, 1200));
  const credential = GoogleAuthProvider.credential(idToken);
  return signInWithCredential(auth, credential);
}

/** Listen for auth state changes */
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, (user) => {
    // Auth writes the user to this tab's storage before it notifies, so the
    // copy is the current sign-in.
    if (user) rememberSignedInAccount();
    callback(user);
  });
}

// Set only when a Google redirect is about to start. getRedirectResult loads
// the auth iframe, so a normal visit to /login must not call it.
const GOOGLE_REDIRECT_FLAG = 'tradeos-google-redirect';

// True only after the auth iframe was warmed on Firebase's cached instance of
// browserPopupRedirectResolver. signInWithPopup's third argument is that
// class — _getInstance() asserts `cls instanceof Function` and throws
// "Expected a class definition" if it receives an instance, a module
// namespace, or a Promise. Awaiting a dynamic import inside the tap is what
// made Safari drop window.open, so the class is imported statically (it does
// not load the iframe) and the iframe is warmed after first paint.
let resolverReady = false;
let warmPromise = null;

export function preloadPopupResolver() {
  if (!warmPromise) {
    warmPromise = import('@firebase/auth/internal').then(async (mod) => {
      try {
        // Same class, same module cache as signInWithPopup, so this is the
        // instance the tap will reuse. A separately `new`'d resolver is not.
        const instance = mod._getInstance(browserPopupRedirectResolver);
        if (typeof instance?._initialize === 'function') await instance._initialize(auth);
        resolverReady = true;
      } catch {
        // Leave resolverReady false. The tap redirects instead of opening a
        // popup after a warm-up that did not finish.
      }
      return browserPopupRedirectResolver;
    }).catch(() => browserPopupRedirectResolver);
  }
  return warmPromise;
}

function markGoogleRedirect() {
  try { sessionStorage.setItem(GOOGLE_REDIRECT_FLAG, '1'); } catch { /* private mode */ }
}

function withPopupResolver(run) {
  if (resolverReady) return run(browserPopupRedirectResolver);
  return preloadPopupResolver().then(run);
}

/** Handle redirect result (call once on app init). No-ops unless this tab
 *  just returned from a Google redirect, so the auth iframe stays unloaded. */
export function handleRedirectResult() {
  let pending = false;
  try { pending = sessionStorage.getItem(GOOGLE_REDIRECT_FLAG) === '1'; } catch { /* private mode */ }
  if (!pending) return Promise.resolve(null);
  return withPopupResolver((resolver) => getRedirectResult(auth, resolver))
    .finally(() => { try { sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG); } catch { /* ignore */ } });
}

/** Sign in with Google — popup in a browser, redirect in a standalone PWA.
 *  authDomain is tradeoslive.web.app, so both paths load
 *  /__/auth/handler on this origin (the redirect URI registered on the
 *  Google client) via browserPopupRedirectResolver.
 *  The popup runs in the tap's turn when the resolver was preloaded. If it
 *  is not ready yet, this redirects instead of opening a popup after an
 *  await (Safari blocks that and the UI showed "הדפדפן חסם את חלון ההתחברות"). */
export function loginWithGoogle() {
  return startGoogleSignIn({
    standalone: isStandalone,
    resolver: resolverReady ? browserPopupRedirectResolver : null,
    popup: (resolver) => signInWithPopup(auth, googleProvider, resolver),
    redirect: (resolver) => signInWithRedirect(auth, googleProvider, resolver),
    loadResolver: preloadPopupResolver,
    markRedirect: markGoogleRedirect,
  });
}

/** Register with email and password */
export async function registerWithEmail(email, password, displayName) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  // From here the account exists and the user is signed in, so a failure
  // below must not surface as a failed signup (it used to, as "שגיאה
  // בהתחברות"). The name also lands on the Firestore profile via AuthContext.
  if (displayName) {
    try {
      await updateProfile(cred.user, { displayName });
    } catch {
      // non-fatal: the profile doc already carries the chosen name
    }
  }
  // Ask the new user to confirm the address. Non-fatal — the in-app banner
  // offers a resend if this one didn't go out.
  try {
    await sendVerificationEmail();
  } catch {
    // ignore
  }
  return cred;
}

/** Email the signed-in user a verification link (Firebase template, Hebrew). */
export function sendVerificationEmail() {
  const user = auth.currentUser;
  if (!user) return Promise.reject(new Error('No user'));
  auth.languageCode = 'he';
  return sendEmailVerification(user);
}

/** Re-fetch the signed-in user so emailVerified reflects a click on the link. */
export async function refreshEmailVerified() {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  return Boolean(auth.currentUser?.emailVerified);
}

/** Sign in with email and password */
export function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

/** Sign out */
export function logout() {
  forgetSignedInAccount(auth.currentUser?.uid);
  return signOut(auth);
}

/** Send password reset email */
export function resetPassword(email) {
  return sendPasswordResetEmail(auth, email);
}

/** Change password (requires reauthentication) */
export async function changePassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('No email user');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

/** Reauthenticate user before destructive operations.
 *  Email accounts must pass the current password. Skipping that used to
 *  no-op, wipe Firestore, and only then fail deleteUser with
 *  auth/requires-recent-login — the data was already gone and the dialog
 *  closed, so the failure looked silent. */
export async function reauthenticate(currentPassword) {
  const user = auth.currentUser;
  if (!user) throw new Error('No user');
  if (emailReauthMissingPassword(user, currentPassword)) {
    const err = new Error('Recent login required');
    err.code = 'auth/requires-recent-login';
    throw err;
  }
  const isEmailUser = user.providerData.some((p) => p.providerId === 'password');
  if (isEmailUser) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }
  // Google accounts: Firebase's deleteUser() demands a RECENT sign-in
  // (~5 minutes) and throws auth/requires-recent-login otherwise.
  // The popup resolver is loaded here, same as the login button — not at startup.
  await withPopupResolver((resolver) => reauthenticateWithPopup(user, googleProvider, resolver));
}

/** Rename the signed-in user. Firestore profile is updated by the caller. */
export async function updateDisplayName(displayName) {
  const user = auth.currentUser;
  if (!user) throw new Error('No user');
  const problem = displayNameProblem(displayName);
  if (problem) {
    const err = new Error(problem);
    err.code = 'auth/invalid-display-name';
    throw err;
  }
  const name = String(displayName).trim();
  await updateProfile(user, { displayName: name });
  return name;
}

/** Delete the authenticated user account */
export async function deleteAuthUser() {
  const user = auth.currentUser;
  if (!user) throw new Error('No user');
  const { uid } = user;
  await deleteUser(user);
  forgetSignedInAccount(uid);
}

/** Get current authenticated user */
export function getCurrentUser() {
  return auth.currentUser;
}
