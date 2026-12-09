import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// With the CSP enforced, a fetch() made by the service worker is checked
// against the worker's connect-src, not the page's img-src / font-src /
// style-src. Cross-origin assets must therefore never be proxied by the worker.
const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

const start = sw.indexOf('const PASSTHROUGH_DESTINATIONS');
const end = sw.indexOf('// END isCrossOriginAsset');
const isCrossOriginAsset = new Function(`${sw.slice(start, end)}\nreturn isCrossOriginAsset;`)();

const ORIGIN = 'https://tradeoslive.web.app';
const req = (url, destination) => ({ url, destination });

describe('service worker cross-origin assets', () => {
  it('is extracted from sw.js', () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(typeof isCrossOriginAsset).toBe('function');
  });

  it('passes cross-origin images, fonts, styles and media to the browser', () => {
    for (const destination of ['image', 'font', 'style', 'video', 'audio', 'track']) {
      expect(isCrossOriginAsset(req('https://images.example-news.test/a.jpg', destination), ORIGIN)).toBe(true);
    }
  });

  it('keeps same-origin assets on the worker (logos, icons, hashed chunks)', () => {
    expect(isCrossOriginAsset(req(`${ORIGIN}/logos/btc.png`, 'image'), ORIGIN)).toBe(false);
    expect(isCrossOriginAsset(req(`${ORIGIN}/assets/index-abc.css`, 'style'), ORIGIN)).toBe(false);
  });

  it('leaves cross-origin fetch() and script requests to the existing rules', () => {
    expect(isCrossOriginAsset(req('https://api.bybit.com/v5/market/tickers', ''), ORIGIN)).toBe(false);
    expect(isCrossOriginAsset(req('https://www.gstatic.com/x.js', 'script'), ORIGIN)).toBe(false);
  });

  it('treats a bad URL as not an asset', () => {
    expect(isCrossOriginAsset(req('not a url', 'image'), ORIGIN)).toBe(false);
  });

  it('returns before respondWith in the fetch handler', () => {
    const guard = 'if (isCrossOriginAsset(event.request, self.location.origin)) return;';
    expect(sw).toContain(guard);
    const handler = sw.indexOf("self.addEventListener('fetch'");
    expect(sw.indexOf(guard)).toBeGreaterThan(handler);
    expect(sw.indexOf(guard)).toBeLessThan(sw.indexOf('event.respondWith(', handler));
  });
});
