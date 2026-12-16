import { describe, expect, it } from 'vitest';
import {
  COUPON_LIMIT_ERROR,
  COUPON_LOOKUPS_PER_IP,
  COUPON_REDEEMS_PER_IP,
  COUPON_REDEEMS_PER_USER,
  COUPON_WINDOW_SEC,
  couponLimitedResponse,
  couponLookupAllowed,
  couponRedeemAllowed,
} from './couponThrottle.js';

// Synthetic IPs and uids only.
function counters() {
  const hits = new Map();
  const keys = [];
  const bump = async (key, windowSec) => {
    keys.push({ key, windowSec });
    const n = (hits.get(key) || 0) + 1;
    hits.set(key, n);
    return n;
  };
  const bumpIp = async (name, key, windowSec) => {
    keys.push({ name, key, windowSec });
    const id = `${name}|${key}`;
    const n = (hits.get(id) || 0) + 1;
    hits.set(id, n);
    return n;
  };
  return { hits, keys, bump, bumpIp };
}

const sha256Hex = async (text) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const req = (ip) => new Request('https://x/coupons/info/ABC', { headers: ip ? { 'CF-Connecting-IP': ip } : {} });

describe('couponLookupAllowed', () => {
  it('allows the per-IP limit and blocks the next lookup', async () => {
    const edge = counters();
    const deps = { sha256Hex, bumpIp: edge.bumpIp };
    for (let i = 0; i < COUPON_LOOKUPS_PER_IP; i++) {
      expect(await couponLookupAllowed(req('192.0.2.1'), deps)).toBe(true);
    }
    expect(await couponLookupAllowed(req('192.0.2.1'), deps)).toBe(false);
    expect(await couponLookupAllowed(req('192.0.2.2'), deps)).toBe(true);
    expect(edge.keys.every((k) => k.windowSec === COUPON_WINDOW_SEC)).toBe(true);
  });

  it('never puts the raw IP in a counter key', async () => {
    const edge = counters();
    await couponLookupAllowed(req('192.0.2.77'), { sha256Hex, bumpIp: edge.bumpIp });
    expect(edge.keys[0].name).toMatch(/^rlip:[0-9a-f]{32}$/);
    expect(edge.keys[0].key).toBe('couponlookup');
    expect(JSON.stringify(edge.keys)).not.toContain('192.0.2.77');
  });

  it('puts requests without an IP header in one shared bucket', async () => {
    const edge = counters();
    const deps = { sha256Hex, bumpIp: edge.bumpIp };
    await couponLookupAllowed(req(null), deps);
    await couponLookupAllowed(req(null), deps);
    expect(edge.hits.size).toBe(1);
  });
});

describe('couponRedeemAllowed', () => {
  it('blocks a user after the per-user limit, even from new IPs', async () => {
    const user = counters();
    const edge = counters();
    const deps = { sha256Hex, bumpIp: edge.bumpIp, bumpUser: user.bump };
    for (let i = 0; i < COUPON_REDEEMS_PER_USER; i++) {
      expect(await couponRedeemAllowed(req(`198.51.100.${i}`), 'userA', deps)).toBe(true);
    }
    expect(await couponRedeemAllowed(req('198.51.100.200'), 'userA', deps)).toBe(false);
    expect(await couponRedeemAllowed(req('198.51.100.200'), 'userB', deps)).toBe(true);
    expect(user.keys[0].key).toBe('rl:couponredeem:userA');
    expect(edge.keys[0].key).toBe('couponredeem');
  });

  it('blocks an IP that spreads attempts over many accounts', async () => {
    const user = counters();
    const edge = counters();
    const deps = { sha256Hex, bumpIp: edge.bumpIp, bumpUser: user.bump };
    for (let i = 0; i < COUPON_REDEEMS_PER_IP; i++) {
      expect(await couponRedeemAllowed(req('203.0.113.9'), `user${i}`, deps)).toBe(true);
    }
    expect(await couponRedeemAllowed(req('203.0.113.9'), 'fresh-user', deps)).toBe(false);
  });
});

describe('couponLimitedResponse', () => {
  it('answers 429 with the Hebrew message, CORS and Retry-After', async () => {
    const res = couponLimitedResponse({ 'Access-Control-Allow-Origin': 'https://tradeoslive.web.app' });
    expect(res.status).toBe(429);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tradeoslive.web.app');
    expect(res.headers.get('Retry-After')).toBe(String(COUPON_WINDOW_SEC));
    expect(await res.json()).toEqual({ ok: false, error: COUPON_LIMIT_ERROR });
  });
});
