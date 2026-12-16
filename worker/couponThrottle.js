// Coupon codes are short (3-32 chars) and chosen by hand, so anyone who reads
// this public repo could try codes in a loop until one answers. These limits
// cap how many codes one IP can look up and how many redeem attempts one user
// or one IP can make per hour. Every attempt counts, found or not.
//
// The lookup routes need no sign-in, so their window lives only on the free
// edge counter: an unauthenticated caller must not be able to spend Durable
// Object requests. The signed-in redeem route also keeps a per-user window,
// which goes through the user's Durable Object when it is available.

export const COUPON_WINDOW_SEC = 3600;
export const COUPON_LOOKUPS_PER_IP = 30;
export const COUPON_REDEEMS_PER_USER = 10;
export const COUPON_REDEEMS_PER_IP = 20;
export const COUPON_LIMIT_ERROR = 'יותר מדי ניסיונות של קוד קופון. נסה שוב בעוד שעה.';

// The raw IP never becomes part of a cache key.
async function ipTag(request, sha256Hex) {
  const ip = String(request.headers.get('CF-Connecting-IP') || 'unknown').slice(0, 64);
  return (await sha256Hex(ip)).slice(0, 32);
}

// deps: { sha256Hex, bumpEdge(key, windowSec) -> count }
export async function couponLookupAllowed(request, deps) {
  const tag = await ipTag(request, deps.sha256Hex);
  const hits = await deps.bumpEdge(`couponlookup:ip:${tag}`, COUPON_WINDOW_SEC);
  return hits <= COUPON_LOOKUPS_PER_IP;
}

// deps: { sha256Hex, bumpEdge(key, windowSec) -> count, bumpUser(key, windowSec) -> count }
export async function couponRedeemAllowed(request, uid, deps) {
  const tag = await ipTag(request, deps.sha256Hex);
  const [userHits, ipHits] = await Promise.all([
    deps.bumpUser(`rl:couponredeem:${uid}`, COUPON_WINDOW_SEC),
    deps.bumpEdge(`couponredeem:ip:${tag}`, COUPON_WINDOW_SEC),
  ]);
  return userHits <= COUPON_REDEEMS_PER_USER && ipHits <= COUPON_REDEEMS_PER_IP;
}

export function couponLimitedResponse(cors) {
  return new Response(JSON.stringify({ ok: false, error: COUPON_LIMIT_ERROR }), {
    status: 429,
    headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(COUPON_WINDOW_SEC) },
  });
}
