// Firebase's browserLocalPersistence stores the signed-in user at
// firebase:authUser:<apiKey>:<app> in localStorage and notifies every other
// tab through the storage event. That is why signing into account B in one
// tab replaced account A in the others. Session persistence does not use this
// key. Anything left here is the previous shared session; drop it so a reload
// cannot revive that user, and so an old tab still listening signs out of it.
// Journal selection and other preferences are different keys and stay.

export const SHARED_AUTH_USER_PREFIX = 'firebase:authUser:';

export function clearSharedAuthUsers(storage) {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return;
  const shared = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(SHARED_AUTH_USER_PREFIX)) shared.push(key);
    }
  } catch {
    return;
  }
  for (const key of shared) {
    try { storage.removeItem(key); } catch { /* private mode */ }
  }
}

/**
 * True inside an app added to the iPhone or iPad home screen.
 * navigator.standalone exists only on iOS Safari, and is true only there.
 * Such an app has one window and its own storage, separate from Safari, so
 * the one-tab-one-account problem above cannot happen in it.
 */
export function isIosHomeScreenApp(nav) {
  return nav?.standalone === true;
}

/**
 * Where Auth keeps the signed-in user.
 *  'local'   — iOS home-screen app. iOS clears sessionStorage whenever the app
 *              is closed or evicted from memory, which signed users out on
 *              every launch. localStorage survives that.
 *  'session' — every browser tab and every other installed app. A desktop or
 *              Android install shares localStorage with the browser's tabs,
 *              so it keeps per-tab sessions.
 */
export function authPersistenceMode(nav) {
  return isIosHomeScreenApp(nav) ? 'local' : 'session';
}

// ── Last account, for a new tab ─────────────────────────────────────────────
// Session persistence alone signed users out of every new tab, new window,
// link opened from outside the app, and browser restart: from the user's side,
// the site "logs me out for no reason". So the account this tab signs in with
// is also copied here, under a key of our own. A tab that starts with no user
// of its own is seeded from it before Auth starts, and then lives on its own
// sessionStorage as before. Firebase does not listen to this key, so a sign-in
// in another tab still does not replace this tab's account. Signing out
// removes the copy when it is that account.

export const LAST_ACCOUNT_KEY = 'tradeos:lastAuthUser';

/** Firebase's storage key for the signed-in user of an app. */
export function authUserStorageKey(apiKey, appName = '[DEFAULT]') {
  return `${SHARED_AUTH_USER_PREFIX}${apiKey}:${appName}`;
}

function uidOf(raw) {
  try {
    const value = JSON.parse(raw);
    return typeof value?.uid === 'string' && value.uid ? value.uid : null;
  } catch {
    return null;
  }
}

/**
 * Give a tab with no user of its own the last account signed in here.
 * Runs before initializeAuth. Returns true when it seeded the tab.
 */
export function seedTabFromLastAccount(session, local, key) {
  try {
    if (!session || !local || session.getItem(key)) return false;
    const raw = local.getItem(LAST_ACCOUNT_KEY);
    if (!raw || !uidOf(raw)) return false;
    session.setItem(key, raw);
    return true;
  } catch {
    return false; // storage blocked (private mode): the tab starts signed out
  }
}

/** Copy this tab's signed-in user to the last-account key. */
export function rememberTabAccount(session, local, key) {
  try {
    const raw = session?.getItem(key);
    if (raw && uidOf(raw)) local?.setItem(LAST_ACCOUNT_KEY, raw);
  } catch { /* storage blocked */ }
}

/** Drop the last-account copy when it belongs to `uid` (or is unreadable). */
export function forgetLastAccount(local, uid) {
  try {
    const raw = local?.getItem(LAST_ACCOUNT_KEY);
    if (raw == null) return;
    const saved = uidOf(raw);
    if (!saved || !uid || saved === uid) local.removeItem(LAST_ACCOUNT_KEY);
  } catch { /* storage blocked */ }
}
