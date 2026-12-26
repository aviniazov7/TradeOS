// What a public wallet address holds, in dollars: { totalUsd, chains, tokens }.
//
// Ethereum, the networks like it and Solana come from Alchemy's "Tokens By
// Wallet": balances, names and prices in one request. Bitcoin comes from
// mempool.space, with the price from Binance. An address and nothing else is
// sent out. Moralis was here before, until it ended its free plan.

export const ALCHEMY_BASE = 'https://api.g.alchemy.com/data/v1';
const TIMEOUT_MS = 10_000;
// A page has up to 100 tokens. More pages than this is a wallet full of spam.
const MAX_PAGES = 5;
const MAX_TOKENS = 30;
// Reading the same wallet again in this time costs nothing.
const CACHE_SECONDS = 60;
const DUST_USD = 1;

const NETWORKS = {
  'eth-mainnet': { chain: 'eth', symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  'base-mainnet': { chain: 'base', symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  'arb-mainnet': { chain: 'arbitrum', symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  'bnb-mainnet': { chain: 'bsc', symbol: 'BNB', name: 'BNB', decimals: 18 },
  'polygon-mainnet': { chain: 'polygon', symbol: 'POL', name: 'Polygon', decimals: 18 },
  'opt-mainnet': { chain: 'optimism', symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  'avax-mainnet': { chain: 'avalanche', symbol: 'AVAX', name: 'Avalanche', decimals: 18 },
  'solana-mainnet': { chain: 'solana', symbol: 'SOL', name: 'Solana', decimals: 9 },
};
// One request takes five networks. Without the first group there is no answer,
// and without the second the wallet is shown all the same.
const EVM_GROUPS = [
  ['eth-mainnet', 'base-mainnet', 'arb-mainnet', 'bnb-mainnet', 'polygon-mainnet'],
  ['opt-mainnet', 'avax-mainnet'],
];

/** 'evm', 'btc', 'sol', or null for something that is not an address. */
export function walletKind(address) {
  const a = typeof address === 'string' ? address : '';
  if (/^0x[a-fA-F0-9]{40}$/.test(a)) return 'evm';
  // bech32 (bc1…) or legacy/P2SH (1…/3…, up to 35 characters). Before Solana,
  // because both use base58: Solana's are 40 to 44 characters long.
  if (/^bc1[a-z0-9]{25,62}$/.test(a) || /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(a)) return 'btc';
  if (/^[1-9A-HJ-NP-Za-km-z]{40,44}$/.test(a)) return 'sol';
  return null;
}

// What went wrong, as a short code. The source's words stay in the log: they
// are in English, and they talk to the owner of the key.
function failed(code, status) {
  return Object.assign(new Error(code), { code, status });
}

const MESSAGES = {
  key: 'מעקב הארנקים לא זמין כרגע. אנחנו על זה.',
  busy: 'יש עומס על מקור הנתונים. נסה שוב בעוד דקה.',
  source: 'לא הצלחנו לקרוא את הארנק כרגע. נסה שוב בעוד כמה דקות.',
};
export const walletErrorMessage = (err) => MESSAGES[err?.code] || MESSAGES.source;

async function getJson(fetchImpl, url, init = {}) {
  let res;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // Not the error itself: the key is part of the address.
    throw failed('source');
  }
  if (res.status === 401 || res.status === 402 || res.status === 403) throw failed('key', res.status);
  if (res.status === 429) throw failed('busy', res.status);
  if (!res.ok) throw failed('source', res.status);
  const data = await res.json().catch(() => null);
  if (!data) throw failed('source', res.status);
  return data;
}

/** A balance in the smallest unit, "0x…" or decimal digits, as a number of coins. */
export function coins(balance, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 77) return 0;
  try { return Number(BigInt(balance)) / 10 ** decimals; } catch { return 0; }
}

/** One token of the source in the shape of the page, or null when it has no value to show. */
export function readToken(token) {
  const network = NETWORKS[token?.network];
  if (!network) return null;
  const native = !token.tokenAddress;
  const meta = token.tokenMetadata || {};
  // Scam tokens arrive with a balance and a price of their own. The known
  // ones have a logo, so the rest is not counted.
  if (!native && !meta.logo) return null;
  const amount = coins(token.tokenBalance, meta.decimals ?? (native ? network.decimals : undefined));
  const price = Number((token.tokenPrices || []).find((p) => String(p?.currency).toLowerCase() === 'usd')?.value);
  const usd = amount * price;
  if (!(usd > 0) || !Number.isFinite(usd)) return null;
  return {
    symbol: meta.symbol || (native ? network.symbol : '?'),
    name: meta.name || (native ? network.name : ''),
    usd, amount, chain: network.chain, logo: meta.logo || null,
  };
}

/** The sum, the split by network and the list, from what readToken gave. */
export function summarize(tokens) {
  const chains = new Map();
  for (const { chain, usd } of tokens) chains.set(chain, (chains.get(chain) || 0) + usd);
  return {
    totalUsd: tokens.reduce((sum, { usd }) => sum + usd, 0),
    chains: [...chains].map(([chain, usd]) => ({ chain, usd })).sort((a, b) => b.usd - a.usd),
    tokens: tokens.filter(({ usd }) => usd >= DUST_USD).sort((a, b) => b.usd - a.usd).slice(0, MAX_TOKENS),
  };
}

async function alchemyTokens(address, networks, key, fetchImpl) {
  const found = [];
  let pageKey;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data } = await getJson(fetchImpl, `${ALCHEMY_BASE}/${key}/assets/tokens/by-address`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        addresses: [{ address, networks }],
        withMetadata: true, withPrices: true, includeNativeTokens: true, includeErc20Tokens: true,
        ...(pageKey ? { pageKey } : {}),
      }),
    });
    if (!Array.isArray(data?.tokens)) throw failed('source');
    found.push(...data.tokens.map(readToken).filter(Boolean));
    pageKey = data.pageKey;
    if (!pageKey) break;
  }
  return found;
}

async function readBitcoin(address, fetchImpl) {
  const { chain_stats: chain = {}, mempool_stats: pending = {} } = await getJson(fetchImpl, `https://mempool.space/api/address/${address}`);
  const sats = (chain.funded_txo_sum || 0) - (chain.spent_txo_sum || 0) + (pending.funded_txo_sum || 0) - (pending.spent_txo_sum || 0);
  const amount = sats / 1e8;
  if (!(amount > 0)) return summarize([]);
  // Without a price the wallet would look empty.
  const price = Number((await getJson(fetchImpl, 'https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT')).price);
  if (!(price > 0)) throw failed('source');
  return summarize([{ symbol: 'BTC', name: 'Bitcoin', usd: amount * price, amount, chain: 'bitcoin', logo: null }]);
}

async function readAlchemy(address, kind, key, fetchImpl) {
  if (kind === 'sol') return summarize(await alchemyTokens(address, ['solana-mainnet'], key, fetchImpl));
  const [main, more] = await Promise.allSettled(EVM_GROUPS.map((networks) => alchemyTokens(address, networks, key, fetchImpl)));
  if (main.status === 'rejected') throw main.reason;
  if (more.status === 'rejected') console.warn('wallet: more networks', more.reason.code, more.reason.status || '');
  return summarize([...main.value, ...(more.value || [])]);
}

/** What `address` holds. Throws an error with a `code` for walletErrorMessage. */
export async function readWallet({ address, key, cache = null, fetchImpl = fetch }) {
  const kind = walletKind(address);
  if (!kind) throw failed('address');
  const id = new Request(`https://cache.tradeos/wallet/${kind === 'evm' ? address.toLowerCase() : address}`);
  const hit = await cache?.match(id).catch(() => null);
  if (hit) return hit.json();
  if (kind !== 'btc' && !key) throw failed('key');
  const wallet = kind === 'btc' ? await readBitcoin(address, fetchImpl) : await readAlchemy(address, kind, key, fetchImpl);
  await cache?.put(id, new Response(JSON.stringify(wallet), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
  })).catch(() => {});
  return wallet;
}
