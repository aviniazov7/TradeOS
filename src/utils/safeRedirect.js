// Where to send the user after sign-in, from the ?redirect= query value.
//
// Only a path inside this app is accepted. A plain "starts with / and not //"
// check is not enough: browsers read "/\evil.com" and "/<tab>/evil.com" as
// "//evil.com", so history.replaceState throws a SecurityError and the login
// page crashes. Resolving against a fixed placeholder origin catches every
// such form: anything that lands on another origin is rejected.
const BASE = 'https://app.invalid';

export function safeRedirectPath(raw, fallback = '/') {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return fallback;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    // Backslash, control characters (tab, newline, ...) and DEL.
    if (code === 92 || code < 32 || code === 127) return fallback;
  }
  let url;
  try {
    url = new URL(raw, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
