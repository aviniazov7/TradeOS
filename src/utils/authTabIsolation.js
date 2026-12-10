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
