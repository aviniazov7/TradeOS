import { describe, expect, it } from 'vitest';
import { cleanSubscription, isPushService } from './pushService.js';

const keys = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };

describe('isPushService', () => {
  it.each([
    ['Chrome', 'https://fcm.googleapis.com/fcm/send/abc:APA91b'],
    ['Chrome, the newer path', 'https://fcm.googleapis.com/wp/abc'],
    ['Firefox', 'https://updates.push.services.mozilla.com/wpush/v2/gAAAA'],
    ['Safari', 'https://web.push.apple.com/QOaBcd'],
    ['Edge', 'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB'],
  ])('knows %s', (name, address) => {
    expect(isPushService(address)).toBe(true);
  });

  it.each([
    'https://example.com/fcm.googleapis.com',
    'https://fcm.googleapis.com.example.com/x',
    'https://example.com/?to=https://fcm.googleapis.com/x',
    'https://example.com#fcm.googleapis.com',
    'https://fcm.googleapis.com@example.com/x',
    'https://user:pass@fcm.googleapis.com/x',
    'https://storage.googleapis.com/x',
    'https://notpush.apple.com/x',
    'https://push.apple.com.example.com/x',
    'https://evilnotify.windows.com/x',
    'https://fcm.googleapis.com:8443/x',
    'http://fcm.googleapis.com/x',
    'https://127.0.0.1/x',
    'data:text/plain,fcm.googleapis.com',
    'fcm.googleapis.com/x',
    `https://fcm.googleapis.com/${'a'.repeat(2048)}`,
    '', null, undefined, 5, {}, ['https://fcm.googleapis.com/x'],
  ])('refuses %j', (address) => {
    expect(isPushService(address)).toBe(false);
  });
});

describe('cleanSubscription', () => {
  const endpoint = 'https://web.push.apple.com/QOaBcd';

  it('keeps what the sender needs, and nothing else', () => {
    expect(cleanSubscription({ endpoint, expirationTime: null, keys, more: 'x'.repeat(1e6) })).toEqual({ endpoint, expirationTime: null, keys });
    expect(cleanSubscription({ endpoint, expirationTime: 1790000000000, keys: { ...keys, more: 1 } })).toEqual({ endpoint, expirationTime: 1790000000000, keys });
  });

  it('needs an address of a push service and both keys', () => {
    expect(cleanSubscription({ endpoint: 'https://example.com/x', keys })).toBeNull();
    expect(cleanSubscription({ endpoint })).toBeNull();
    expect(cleanSubscription({ endpoint, keys: { p256dh: keys.p256dh } })).toBeNull();
    expect(cleanSubscription({ endpoint, keys: { ...keys, auth: 'x'.repeat(500) } })).toBeNull();
    expect(cleanSubscription({ endpoint, keys: { ...keys, auth: { length: 22 } } })).toBeNull();
    for (const junk of [null, undefined, 'x', 7, [], {}]) expect(cleanSubscription(junk)).toBeNull();
  });
});
