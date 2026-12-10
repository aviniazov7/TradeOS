// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_LOGO_SNAPSHOT } from '../data/coinLogoSnapshot.js';
import { TOP_COIN_LOGOS } from '../data/topCoinLogos.js';
import { PREFERRED_IDS, TOP_COUNT, buildSnapshot, compactImage, renderModule, topOf } from '../../scripts/build-coin-logo-snapshot.mjs';

const CDN = 'https://coin-images.coingecko.com/coins/images/';

async function freshCache() {
  vi.resetModules();
  const mod = await import('./coinImageCache');
  await mod.loadCoinLogoSnapshot();
  return mod;
}

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('coin logo snapshot generator', () => {
  it('compacts CoinGecko image URLs and skips placeholders', () => {
    expect(compactImage('https://coin-images.coingecko.com/coins/images/3688/large/hbar.png?1696504364')).toBe('3688/hbar.png');
    expect(compactImage('https://assets.coingecko.com/coins/images/1/small/bitcoin.png')).toBe('1/bitcoin.png');
    expect(compactImage('https://coin-images.coingecko.com/coins/images/9/large/missing_large.png')).toBeNull();
    expect(compactImage('')).toBeNull();
  });

  it('keeps the best-ranked coin for a shared symbol and honours preferred ids', () => {
    const snap = buildSnapshot([
      { id: 'cross-2', symbol: 'one', market_cap_rank: 321, image: `${CDN}67058/large/Group.png` },
      { id: 'harmony', symbol: 'one', market_cap_rank: 886, image: `${CDN}4344/large/Y88JAze.png` },
      { id: 'tokamak-network', symbol: 'ton', market_cap_rank: 918, image: `${CDN}12260/large/x.png` },
      { id: 'the-open-network', symbol: 'gram', market_cap_rank: 34, image: `${CDN}17980/large/Gram.png` },
      { id: 'low', symbol: 'abc', market_cap_rank: 900, image: `${CDN}2/large/low.png` },
      { id: 'high', symbol: 'abc', market_cap_rank: 10, image: `${CDN}1/large/high.png` },
      { id: 'odd', symbol: 'a.b', market_cap_rank: 5, image: `${CDN}3/large/odd.png` },
    ]);
    expect(PREFERRED_IDS).toEqual({ TON: 'the-open-network', ONE: 'harmony' });
    expect(snap.ABC).toBe('1/high.png');
    expect(snap.ONE).toBe('4344/Y88JAze.png');
    expect(snap.TON).toBe('17980/Gram.png');
    expect(snap.GRAM).toBe('17980/Gram.png');
    expect(snap['A.B']).toBeUndefined();
  });

  it('renders a module that quotes symbols starting with a digit', () => {
    const text = renderModule({ BTC: '1/bitcoin.png', '1INCH': '13469/1inch.png' }, '2026-12-09');
    expect(text).toContain("  BTC: '1/bitcoin.png',");
    expect(text).toContain("  '1INCH': '13469/1inch.png',");
  });

  it('ships a well-formed map of the top coins', () => {
    const entries = Object.entries(COIN_LOGO_SNAPSHOT);
    expect(entries.length).toBeGreaterThan(900);
    for (const [symbol, path] of entries) {
      expect(symbol).toMatch(/^[A-Z0-9]{1,15}$/);
      expect(path).toMatch(/^\d+\/[^/?#\s]+$/);
    }
    // The coins from the bug report, with CoinGecko's current image ids.
    expect(COIN_LOGO_SNAPSHOT.HBAR).toBe('3688/hbar.png');
    expect(COIN_LOGO_SNAPSHOT.LDO).toBe('13573/Lido_DAO.png');
    expect(COIN_LOGO_SNAPSHOT.FARTCOIN).toBe('50891/fart.jpg');
    expect(COIN_LOGO_SNAPSHOT.ETHFI).toBe('35958/etherfi.jpeg');
  });
});

describe('bundled top coins', () => {
  it('is the first part of the lazy map, so both always agree', () => {
    expect(Object.keys(TOP_COIN_LOGOS)).toHaveLength(TOP_COUNT);
    expect(TOP_COIN_LOGOS).toEqual(topOf(COIN_LOGO_SNAPSHOT));
    expect(TOP_COIN_LOGOS.BTC).toBe('1/bitcoin.png');
  });

  it('draws common coins before the lazy map has loaded', async () => {
    vi.resetModules();
    const { getCachedImage } = await import('./coinImageCache');
    expect(getCachedImage('BTCUSDT')).toBe(`${CDN}1/small/bitcoin.png`);
    expect(getCachedImage('HBAR')).toBe(`${CDN}3688/small/hbar.png`);
  });
});

describe('coin image lookup', () => {
  it('serves the bundled map with the right image id (HBAR used to point at a dead URL)', async () => {
    const { getCachedImage, hasKnownIcon } = await freshCache();
    expect(getCachedImage('HBARUSDT')).toBe(`${CDN}3688/small/hbar.png`);
    expect(getCachedImage('LDOUSDT')).toBe(`${CDN}13573/small/Lido_DAO.png`);
    expect(getCachedImage('FARTCOINUSDT')).toBe(`${CDN}50891/small/fart.jpg`);
    expect(hasKnownIcon('LDO')).toBe(true);
  });

  it('maps exchange tickers to the coin they trade', async () => {
    const { getCachedImage } = await freshCache();
    expect(getCachedImage('LUNA2USDT')).toBe(getCachedImage('LUNA'));
    expect(getCachedImage('LUNA2USDT')).toContain('/25767/');
    expect(getCachedImage('1000PEPEUSDT')).toBe(getCachedImage('PEPE'));
    expect(getCachedImage('TONUSDT')).toContain('/17980/');
    expect(getCachedImage('ONEUSDT')).toContain('/4344/');
    expect(getCachedImage('MIOTA')).toBe(getCachedImage('IOTA'));
  });

  it('keeps bundled files and hardcoded coins outside the map', async () => {
    const { getCachedImage, cacheImage } = await freshCache();
    cacheImage('SOL', 'https://cdn.example/sol.png');
    expect(getCachedImage('SOL')).toBe('/logos/coins/sol-15954313.png');
    expect(getCachedImage('XAUUSDT')).toBe('/logos/marks/gold.svg');
    expect(getCachedImage('MATIC')).toContain('/4713/');
  });

  it('prefers the bundled map over a pair-search thumbnail of another coin with the same symbol', async () => {
    const { getCachedImage, cacheImage } = await freshCache();
    cacheImage('ADA', 'https://cdn.example/other-ada.png');
    expect(getCachedImage('ADA')).toContain('/975/');
  });

  it('moves to the next known URL when one fails, and to null when none is left', async () => {
    const { getCachedImage, cacheImage, markImageBroken, subscribeCoinImages } = await freshCache();
    cacheImage('HBAR', 'https://cdn.example/hbar-backup.png');
    const seen = vi.fn();
    subscribeCoinImages(seen);
    const first = getCachedImage('HBAR');
    expect(markImageBroken('HBAR', first)).toBe('https://cdn.example/hbar-backup.png');
    expect(seen).toHaveBeenCalled();
    expect(markImageBroken('HBAR', 'https://cdn.example/hbar-backup.png')).toBeNull();
    expect(getCachedImage('HBAR')).toBeNull();
  });

  it('drops stored URLs from an older cache version', async () => {
    localStorage.setItem('tradeos_coin_images', JSON.stringify({
      data: { ZZCOIN: 'https://assets.coingecko.com/coins/images/1/small/old.png' }, ts: Date.now(), v: 8,
    }));
    const { getCachedImage } = await freshCache();
    expect(getCachedImage('ZZCOIN')).toBeNull();
    expect(localStorage.getItem('tradeos_coin_images')).toBeNull();
  });
});

describe('search fallback for coins outside the map', () => {
  it('asks the Worker once, picks the exact symbol with the best rank, and remembers it', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({
      coins: [
        { id: 'bico-fake', symbol: 'BICOX', market_cap_rank: 5, large: `${CDN}1/large/wrong.png` },
        { id: 'small', symbol: 'BICO', market_cap_rank: 2000, large: `${CDN}2/large/small.png` },
        { id: 'biconomy', symbol: 'BICO', market_cap_rank: 1100, large: `${CDN}21061/large/biconomy.png` },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage, getCachedImage, subscribeCoinImages } = await freshCache();
    const seen = vi.fn();
    subscribeCoinImages(seen);
    expect(getCachedImage('BICOUSDT')).toBeNull();
    await expect(resolveCoinImage('BICOUSDT')).resolves.toBe(`${CDN}21061/small/biconomy.png`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/cg\/search\?query=BICO$/);
    expect(seen).toHaveBeenCalled();
    expect(getCachedImage('BICO')).toBe(`${CDN}21061/small/biconomy.png`);
    // Known now: no second request, and it survives a reload.
    await resolveCoinImage('BICO');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const reloaded = await freshCache();
    expect(reloaded.getCachedImage('BICO')).toBe(`${CDN}21061/small/biconomy.png`);
  });

  it('remembers a miss for a day instead of asking on every render', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ coins: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage } = await freshCache();
    await expect(resolveCoinImage('MYBOOK')).resolves.toBeNull();
    await resolveCoinImage('MYBOOK');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const reloaded = await freshCache();
    await reloaded.resolveCoinImage('MYBOOK');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not search for forex pairs or index CFDs', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ coins: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage } = await freshCache();
    // Majors, crosses and the index CFDs all have a bundled flag mark.
    for (const symbol of ['EURUSD', 'AUDNZD', 'GER40', 'UK100', 'NAS100']) await resolveCoinImage(symbol);
    await expect(resolveCoinImage('GBPJPY')).resolves.toBe('/logos/symbols/gbpjpy.svg');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('backs off after a rate limit and does not record a miss', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 429 }, 429));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage } = await freshCache();
    await expect(resolveCoinImage('ZZAAA')).resolves.toBeNull();
    await expect(resolveCoinImage('ZZBBB')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('tradeos_coin_images') || '{"miss":{}}').miss.ZZAAA).toBeUndefined();
  });

  it('shares one request between icons asking for the same coin', async () => {
    let release;
    const fetchMock = vi.fn(() => new Promise((resolve) => { release = () => resolve(jsonResponse({ coins: [] })); }));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage } = await freshCache();
    const a = resolveCoinImage('QQCOIN');
    const b = resolveCoinImage('QQCOINUSDT');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    release();
    await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never searches for free-text symbols or bundled marks', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ coins: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const { resolveCoinImage } = await freshCache();
    await expect(resolveCoinImage('EURUSD.R')).resolves.toBeNull();
    await expect(resolveCoinImage('XAUUSD')).resolves.toBe('/logos/marks/gold.svg');
    await expect(resolveCoinImage('BTCUSDT')).resolves.toContain('/1/small/');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
