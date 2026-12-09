// Polymarket public-data client (read-only, no auth, no private keys).
// The Data API sends `access-control-allow-origin: *`, so the browser calls it
// directly. Data API v1 was retired (every v1 path answers 410). v2 lives under
// /v2, returns snake_case rows wrapped in { data, pagination }, and pages with
// an opaque `cursor` (no `offset`). Gamma is unchanged and still camelCase.
// We normalize to a stable internal shape here so the rest of the app never
// depends on their field names (each reader also accepts the old camelCase
// name, which the live socket still uses) — and we
// sanitize every external URL (image/link) through the app's safeHttpUrl guard
// at this boundary, so nothing downstream ever renders a raw untrusted url.
import { POLYMARKET as C } from '../config/polymarket';
import { safeHttpUrl } from '../utils/urls';

// A wallet is an EVM address; keep only well-formed ones so links/keys are sound.
const isAddress = (w) => typeof w === 'string' && /^0x[0-9a-fA-F]{40}$/.test(w);

async function getJson(url, { signal } = {}) {
  const res = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Polymarket ${res.status}`);
  return res.json();
}

const DATA_V2 = () => `${C.DATA_API}/v2`;

// v2 wraps rows in { data: [...] }. A bare array is accepted too.
export function dataRows(body) {
  if (Array.isArray(body)) return body;
  return Array.isArray(body?.data) ? body.data : [];
}

function nextCursorOf(body) {
  const c = body?.pagination?.next_cursor;
  return typeof c === 'string' && c ? c : null;
}

// First present value among snake_case / camelCase spellings.
function pick(o, ...keys) {
  for (const k of keys) {
    if (o?.[k] !== undefined && o[k] !== null) return o[k];
  }
  return undefined;
}
const pickStr = (o, ...keys) => {
  const v = pick(o, ...keys);
  return typeof v === 'string' && v ? v : null;
};

const walletOf = (r) => pick(r, 'user_id', 'proxy_wallet', 'proxyWallet');

function normalizeLeaderboardRow(r) {
  // The user name is often just the wallet address with a suffix — treat that as "no name".
  const uname = pickStr(r, 'user_name', 'userName') || '';
  const hasRealName = uname && !uname.toLowerCase().startsWith('0x');
  return {
    rank: Number(r.rank) || null,
    wallet: walletOf(r),
    name: hasRealName ? uname : null,
    xUsername: pickStr(r, 'x_username', 'xUsername'),
    verified: !!pick(r, 'verified', 'verifiedBadge'),
    volume: Number(pick(r, 'volume', 'vol')) || 0,
    pnl: Number(r.pnl) || 0,
    profileImage: safeHttpUrl(pick(r, 'profile_image', 'profileImage')) || null,
  };
}

// One leaderboard page. Pass the previous page's `nextCursor` to continue;
// v2 has no offset. Drops malformed wallets and de-dupes by wallet (keeps
// React keys unique). `nextCursor` is null at the end of the board.
export async function fetchLeaderboard({ category = 'overall', limit = C.LEADERBOARD_PAGE, cursor = null, signal } = {}) {
  const url = cursor
    ? `${DATA_V2()}/leaderboard?cursor=${encodeURIComponent(cursor)}`
    : `${DATA_V2()}/leaderboard?timePeriod=${C.TIME_PERIOD}&orderBy=PNL&limit=${limit}`
      + `&category=${encodeURIComponent(category)}`;
  const body = await getJson(url, { signal });
  const seen = new Set();
  const rows = [];
  for (const r of dataRows(body)) {
    const wallet = walletOf(r);
    if (!isAddress(wallet) || seen.has(wallet)) continue;
    seen.add(wallet);
    rows.push(normalizeLeaderboardRow(r));
  }
  return { rows, nextCursor: nextCursorOf(body) };
}

// v2 renames: current_size, current_price, entry_cost_usdc (cost of the
// size still held, v1 initialValue) and unrealized_pnl (v1 cashPnl).
export function normalizePosition(p) {
  return {
    wallet: pick(p, 'proxy_wallet', 'proxyWallet'),
    conditionId: pick(p, 'condition_id', 'conditionId'),
    title: pickStr(p, 'title') || pickStr(p, 'slug') || '—',
    slug: pickStr(p, 'slug'),
    eventSlug: pickStr(p, 'event_slug', 'eventSlug'),
    icon: safeHttpUrl(p.icon) || null,
    outcome: pickStr(p, 'outcome'),
    size: Number(pick(p, 'current_size', 'size')) || 0,
    avgPrice: Number(pick(p, 'avg_price', 'avgPrice')) || 0,
    curPrice: Number(pick(p, 'current_price', 'curPrice')) || 0,
    initialValue: Number(pick(p, 'entry_cost_usdc', 'initialValue')) || 0,
    currentValue: Number(pick(p, 'current_value', 'currentValue')) || 0,
    cashPnl: Number(pick(p, 'unrealized_pnl', 'cashPnl')) || 0,
    percentPnl: Number(pick(p, 'percent_pnl', 'percentPnl')) || 0,
    realizedPnl: Number(pick(p, 'realized_pnl', 'realizedPnl')) || 0,
    redeemable: !!p.redeemable,
    endDate: pickStr(p, 'end_date', 'endDate'),
  };
}

// Current open/closed positions for a wallet — the rich per-market detail.
export async function fetchPositions(wallet, { limit = 100, signal } = {}) {
  if (!isAddress(wallet)) return [];
  const url = `${DATA_V2()}/positions?user=${encodeURIComponent(wallet)}&limit=${limit}`;
  return dataRows(await getJson(url, { signal })).map(normalizePosition);
}

export function normalizeActivity(a) {
  const tx = pickStr(a, 'transaction_hash', 'transactionHash');
  const conditionId = pick(a, 'condition_id', 'conditionId');
  const outcomeIndex = pick(a, 'outcome_index', 'outcomeIndex') ?? null;
  return {
    id: tx ? `${tx}-${conditionId}-${outcomeIndex ?? ''}` : `${conditionId}-${a.timestamp}`,
    type: pickStr(a, 'type') || 'TRADE', // TRADE / REDEEM / SPLIT / MERGE …
    side: pickStr(a, 'side'),            // BUY / SELL (v2 sends '' for a redeem)
    size: Number(a.size) || 0,
    price: Number(a.price) || 0,
    usdcSize: Number(pick(a, 'usdc_size', 'usdcSize')) || 0,
    title: pickStr(a, 'title') || pickStr(a, 'slug') || '—',
    slug: pickStr(a, 'slug'),
    eventSlug: pickStr(a, 'event_slug', 'eventSlug'),
    icon: safeHttpUrl(a.icon) || null,
    outcome: pickStr(a, 'outcome'),
    outcomeIndex,
    conditionId,
    timestamp: Number(a.timestamp) || 0, // unix seconds
  };
}

// A wallet's full chronological trade history (BUY/SELL/redeem…) — how it
// actually trades, not just what it holds now.
export async function fetchActivity(wallet, { limit = 100, signal } = {}) {
  if (!isAddress(wallet)) return [];
  const url = `${DATA_V2()}/activity?user=${encodeURIComponent(wallet)}&limit=${limit}`;
  return dataRows(await getJson(url, { signal })).map(normalizeActivity);
}

function parseJsonArray(v) {
  if (Array.isArray(v)) return v;
  try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch { return []; }
}

// A conditionId is a 32-byte hex hash — validate before using it in URLs/keys.
const isConditionId = (c) => typeof c === 'string' && /^0x[0-9a-fA-F]{64}$/.test(c);

function normalizeMarket(m) {
  const outcomes = parseJsonArray(m.outcomes);
  const prices = parseJsonArray(m.outcomePrices).map((p) => Number(p) || 0);
  const sum = prices.reduce((s, p) => s + p, 0);
  return {
    id: m.id,
    conditionId: m.conditionId,
    question: m.question || '—',
    slug: m.slug || null,
    eventSlug: m.events?.[0]?.slug || null,
    icon: safeHttpUrl(m.icon || m.image) || null,
    outcomes,
    prices,
    priceSum: sum,                               // ≠1 on a binary market → mispricing gap
    volume24hr: Number(m.volume24hr) || 0,
    liquidity: Number(m.liquidityNum ?? m.liquidity) || 0,
    spread: Number(m.spread) || 0,
    oneDayChange: Number(m.oneDayPriceChange) || 0,
    endDate: m.endDate || null,
    isNew: !!m.new,
  };
}

// A market is only usable if it has a price per outcome — one whose
// outcomePrices didn't parse would render 0% and a false "gap 100¢" badge.
const isUsableMarket = (m) => isConditionId(m.conditionId)
  && m.outcomes.length >= 2
  && m.prices.length === m.outcomes.length;

// Open markets from the Gamma API (CORS-open, verified live). Ordered
// server-side; the explorer re-sorts/filters client-side on this set.
export async function fetchMarkets({ limit = 60, order = 'volume24hr', signal } = {}) {
  const url = `${C.GAMMA_API}/markets?closed=false&active=true&limit=${limit}`
    + `&order=${encodeURIComponent(order)}&ascending=false`;
  const rows = await getJson(url, { signal });
  return (Array.isArray(rows) ? rows : []).map(normalizeMarket).filter(isUsableMarket);
}

// One market by conditionId — lets the market page survive a refresh or a
// shared link instead of bouncing back to the board (verified: gamma supports
// ?condition_ids= and returns an exact single match).
export async function fetchMarketByCondition(conditionId, { signal } = {}) {
  if (!isConditionId(conditionId)) return null;
  const url = `${C.GAMMA_API}/markets?condition_ids=${conditionId}`;
  const rows = await getJson(url, { signal });
  const m = (Array.isArray(rows) ? rows : []).map(normalizeMarket).find(isUsableMarket);
  return m || null;
}

// Who holds a market — one entry per outcome token, holders sorted by amount.
// The raw holder rows carry profile fields; keep only what we render.
export async function fetchHolders(conditionId, { signal } = {}) {
  if (!isConditionId(conditionId)) return [];
  // v2 filters by `condition` (v1 used `market`).
  const url = `${DATA_V2()}/holders?condition=${conditionId}&limit=20`;
  return dataRows(await getJson(url, { signal })).map((t) => ({
    token: pick(t, 'token_id', 'token'),
    holders: (Array.isArray(t.holders) ? t.holders : [])
      .filter((h) => isAddress(pick(h, 'proxy_wallet', 'proxyWallet')))
      .map((h) => {
        const outcomeIndex = pick(h, 'outcome_index', 'outcomeIndex');
        return {
          wallet: pick(h, 'proxy_wallet', 'proxyWallet'),
          name: pickStr(h, 'name') || pickStr(h, 'pseudonym'),
          profileImage: safeHttpUrl(
            pickStr(h, 'profile_image_optimized', 'profileImageOptimized') || pickStr(h, 'profile_image', 'profileImage'),
          ) || null,
          amount: Number(h.amount) || 0,
          outcomeIndex: Number.isInteger(outcomeIndex) ? outcomeIndex : null,
        };
      }),
  }));
}

// Market page on Polymarket (fixed https origin + slug-encoded).
export function marketUrl(eventSlug, slug) {
  const s = eventSlug || slug;
  return s ? `https://polymarket.com/event/${encodeURIComponent(s)}` : null;
}

export function normalizeTrade(t) {
  const size = Number(t.size) || 0;
  const price = Number(t.price) || 0;
  const wallet = pick(t, 'proxy_wallet', 'proxyWallet');
  const conditionId = pick(t, 'condition_id', 'conditionId');
  const side = pickStr(t, 'side');
  const name = pickStr(t, 'name');
  return {
    // txHash makes fills unique — a whale sweep split across fills in the same
    // second/side would otherwise collapse into one row in the radar's dedup.
    // Same format as the live socket's id (polymarketLive.js), so they dedup.
    id: `${pickStr(t, 'transaction_hash', 'transactionHash') || 'n'}-${wallet}-${conditionId}-${t.timestamp}-${side}-${size}`,
    wallet,
    name: name && !name.toLowerCase().startsWith('0x') ? name : null,
    side,                               // BUY / SELL
    size,
    price,
    usd: size * price,                  // /trades has no usdc size — derive it
    title: pickStr(t, 'title') || pickStr(t, 'slug') || '—',
    slug: pickStr(t, 'slug'),
    eventSlug: pickStr(t, 'event_slug', 'eventSlug'),
    icon: safeHttpUrl(t.icon) || null,
    outcome: pickStr(t, 'outcome'),
    conditionId,
    timestamp: Number(t.timestamp) || 0,
  };
}

// The live tape — recent trades across all of Polymarket (the whale radar
// polls this and filters by $ size client-side).
export async function fetchTrades({ limit = 100, signal } = {}) {
  const url = `${DATA_V2()}/trades?limit=${limit}`;
  return dataRows(await getJson(url, { signal }))
    .map(normalizeTrade)
    .filter((t) => isAddress(t.wallet));
}

// Profile link on Polymarket. Fixed https origin + validated address → the href
// can never be turned into a javascript:/data: scheme or leave polymarket.com.
export function profileUrl(wallet) {
  return isAddress(wallet) ? `${C.PROFILE_URL}/${wallet}` : null;
}
