// Coupon codes are short (3-32 chars) and chosen by hand, so anyone who reads
// this public repo could try codes in a loop until one answers. These limits
// cap how many codes one IP can look up and how many redeem attempts one user
// or one IP can make per hour. Every attempt counts, found or not.
//
// The per-IP windows go through one Durable Object per hashed IP (the same
// rlip:{hash} object the credential store uses), so every Worker instance sees
// the same count. The edge counter alone is per instance on workers.dev: a new
// connection could land on a fresh instance and start from zero. If the object
// is unavailable, the caller falls back to the edge counter.

export const COUPON_WINDOW_SEC = 3600;
export const COUPON_LOOKUPS_PER_IP = 30;
export const COUPON_REDEEMS_PER_USER = 10;
export const COUPON_REDEEMS_PER_IP = 20;
export const COUPON_LIMIT_ERROR = 'יותר מדי ניסיונות של קוד קופון. נסה שוב בעוד שעה.';

// The raw IP never becomes part of an object name or a key.
async function ipName(request, sha256Hex) {
  const ip = String(request.headers.get('CF-Connecting-IP') || 'unknown').slice(0, 64);
  return `rlip:${(await sha256Hex(ip)).slice(0, 32)}`;
}

// deps: { sha256Hex, bumpIp(objectName, key, windowSec) -> count }
export async function couponLookupAllowed(request, deps) {
  const name = await ipName(request, deps.sha256Hex);
  const hits = await deps.bumpIp(name, 'couponlookup', COUPON_WINDOW_SEC);
  return hits <= COUPON_LOOKUPS_PER_IP;
}

// deps: { sha256Hex, bumpIp(objectName, key, windowSec) -> count, bumpUser(key, windowSec) -> count }
export async function couponRedeemAllowed(request, uid, deps) {
  const name = await ipName(request, deps.sha256Hex);
  const [userHits, ipHits] = await Promise.all([
    deps.bumpUser(`rl:couponredeem:${uid}`, COUPON_WINDOW_SEC),
    deps.bumpIp(name, 'couponredeem', COUPON_WINDOW_SEC),
  ]);
  return userHits <= COUPON_REDEEMS_PER_USER && ipHits <= COUPON_REDEEMS_PER_IP;
}

export function couponLimitedResponse(cors) {
  return new Response(JSON.stringify({ ok: false, error: COUPON_LIMIT_ERROR }), {
    status: 429,
    headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(COUPON_WINDOW_SEC) },
  });
}
