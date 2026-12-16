// Yahoo ticker for a coin symbol.
//
// Yahoo names most coins SYMBOL-USD, but for some coins the plain ticker is
// another coin, or does not exist (404). Those coins use a numbered ticker,
// the coin's CoinMarketCap id. Every entry below was checked on 2026-12-16 by
// its Yahoo name and by price against CoinGecko:
//
// - Plain ticker is a different coin: TON-USD is "TON Token" ($0.0014, not
//   Toncoin at $0.70), ARB-USD is "ARbit", JUP-USD is another "Jupiter",
//   M-USD is "MetaVerse-M" (not MemeCore).
// - Plain ticker is a 404: the rest.
export const YAHOO_CRYPTO_IDS = Object.freeze({
  APT: 'APT21794',
  ARB: 'ARB11841',
  GRT: 'GRT6719',
  HYPE: 'HYPE32196',
  IMX: 'IMX10603',
  IO: 'IO29835',
  JUP: 'JUP29210',
  M: 'M35491',
  MOODENG: 'MOODENG33093',
  PENGU: 'PENGU34466',
  PEPE: 'PEPE24478',
  POL: 'POL28321',
  POPCAT: 'POPCAT28782',
  STX: 'STX4847',
  SUI: 'SUI20947',
  TAO: 'TAO22974',
  TON: 'TON11419',
  TRUMP: 'TRUMP35336',
  UNI: 'UNI7083',
});

/** 'TON' → 'TON11419-USD', 'BTC' → 'BTC-USD'. */
export function yahooCryptoTicker(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  return `${YAHOO_CRYPTO_IDS[sym] || sym}-USD`;
}
