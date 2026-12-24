// The push services of the browsers. When a user allows notifications, the browser gives an
// address of its own at one of them. The Worker sends to these and to nothing else.
const SERVICES = [
  'fcm.googleapis.com', // Chrome, Opera, Samsung Internet, Edge on a phone
  '*.push.services.mozilla.com', // Firefox
  '*.push.apple.com', // Safari on iPhone, iPad and Mac
  '*.notify.windows.com', // Edge on Windows
];
const LONGEST_ADDRESS = 2048;
const isKey = (key) => typeof key === 'string' && /^[\w+/=-]{8,200}$/.test(key);

export function isPushService(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > LONGEST_ADDRESS) return false;
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return SERVICES.some((name) => (name.startsWith('*.') ? url.hostname.endsWith(name.slice(1)) : url.hostname === name));
}

/** What the sender needs from the subscription of a browser. Null when it is not one. */
export function cleanSubscription(raw) {
  if (!isPushService(raw?.endpoint)) return null;
  const { p256dh, auth } = raw.keys || {};
  if (!isKey(p256dh) || !isKey(auth)) return null;
  return {
    endpoint: raw.endpoint,
    expirationTime: Number.isFinite(raw.expirationTime) ? raw.expirationTime : null,
    keys: { p256dh, auth },
  };
}
