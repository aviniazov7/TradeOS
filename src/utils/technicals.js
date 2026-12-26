// ─── Technical Analysis Utilities ─────────────────────────────────

export function computeMA(prices, period) {
  if (prices.length < period) return null;
  const slice = prices.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

export function computeFibonacci(prices) {
  if (!prices.length) return null;
  const high = Math.max(...prices);
  const low = Math.min(...prices);
  const diff = high - low;
  return {
    high,
    low,
    levels: {
      '0.236': high - diff * 0.236,
      '0.382': high - diff * 0.382,
      '0.5': high - diff * 0.5,
      '0.618': high - diff * 0.618,
    },
  };
}

/** Find local support/resistance from significant pivots in price data */
export function computeSupportResistance(prices) {
  if (prices.length < 5) return { support: null, resistance: null };

  const pivots = [];
  for (let i = 2; i < prices.length - 2; i++) {
    const isHigh = prices[i] > prices[i - 1] && prices[i] > prices[i - 2] &&
                   prices[i] > prices[i + 1] && prices[i] > prices[i + 2];
    const isLow = prices[i] < prices[i - 1] && prices[i] < prices[i - 2] &&
                  prices[i] < prices[i + 1] && prices[i] < prices[i + 2];
    if (isHigh) pivots.push({ type: 'high', price: prices[i] });
    if (isLow) pivots.push({ type: 'low', price: prices[i] });
  }

  const current = prices[prices.length - 1];
  const lows = pivots.filter((p) => p.type === 'low' && p.price < current).map((p) => p.price);
  const highs = pivots.filter((p) => p.type === 'high' && p.price > current).map((p) => p.price);

  // Nearest level to the current price: highest low below, lowest high above.
  return {
    support: lows.length ? Math.max(...lows) : null,
    resistance: highs.length ? Math.min(...highs) : null,
  };
}

// ─── Coin Detection ──────────────────────────────────────────────

const COIN_ALIASES = {
  bitcoin: { aliases: ['btc', 'ביטקוין', 'bitcoin'], symbol: 'BTC' },
  ethereum: { aliases: ['eth', 'אתריום', 'ethereum'], symbol: 'ETH' },
  solana: { aliases: ['sol', 'סולנה', 'solana'], symbol: 'SOL' },
  ripple: { aliases: ['xrp', 'ריפל', 'ripple'], symbol: 'XRP' },
  binancecoin: { aliases: ['bnb', 'בינאנס קוין', 'binance coin'], symbol: 'BNB' },
  dogecoin: { aliases: ['doge', 'דוג', 'dogecoin'], symbol: 'DOGE' },
  cardano: { aliases: ['ada', 'קרדנו', 'cardano'], symbol: 'ADA' },
  'avalanche-2': { aliases: ['avax', 'אבלאנצ', 'avalanche'], symbol: 'AVAX' },
  'pax-gold': { aliases: ['xau', 'זהב', 'gold'], symbol: 'XAU' },
  litecoin: { aliases: ['ltc', 'לייטקוין', 'litecoin'], symbol: 'LTC' },
  polkadot: { aliases: ['dot', 'פולקדוט', 'polkadot'], symbol: 'DOT' },
  chainlink: { aliases: ['link', "צ'יינלינק", 'chainlink'], symbol: 'LINK' },
  uniswap: { aliases: ['uni', 'יוניסוואפ', 'uniswap'], symbol: 'UNI' },
  'matic-network': { aliases: ['matic', 'polygon', 'פוליגון'], symbol: 'MATIC' },
  tron: { aliases: ['trx', 'טרון', 'tron'], symbol: 'TRX' },
};

// Hebrew writes "the", "in", "to", "from" and "and" as letters in front of the word:
// "הביטקוין", "בסולנה", "ומהזהב".
const GLUED = /^[והבלמשכ].{3}/;

/** The word, and what is left of it without those letters and without the "USDT" of a pair. */
function forms(word) {
  const out = [word];
  for (let rest = word; GLUED.test(rest);) {
    rest = rest.slice(1);
    // "לדוג" is "for example", and not Dogecoin.
    if (rest !== 'דוג') out.push(rest);
  }
  return out.flatMap((form) => [form, form.replace(/usd[tc]?$/, '')]);
}

/**
 * Detect a coin mentioned in free-form text.
 * Returns { coingeckoId, symbol } or null.
 */
export function detectCoinFromText(text) {
  if (!text) return null;
  // Normalize: lowercase + split into words (handles Hebrew and English)
  const lower = text.toLowerCase();
  const words = new Set(lower.split(/[\s,.\-־?!:;"()/]+/).filter(Boolean).flatMap(forms));

  for (const [geckoId, { aliases, symbol }] of Object.entries(COIN_ALIASES)) {
    for (const alias of aliases) {
      // Check if any word matches the alias exactly, or if the full text contains multi-word aliases
      if (words.has(alias) || (alias.includes(' ') && lower.includes(alias))) {
        return { coingeckoId: geckoId, symbol };
      }
    }
  }
  return null;
}
