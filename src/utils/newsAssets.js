// Asset classes for the unified news page. The Worker tags every article with
// them (worker/newsFeed.js) and the page filters by them. The client also runs
// the same classifier when an older Worker returns untagged items, so both
// sides must share this module.

export const NEWS_ASSETS = [
  { key: 'crypto', label: 'קריפטו' },
  { key: 'stocks', label: 'מניות' },
  { key: 'commodities', label: 'זהב וסחורות' },
  { key: 'bonds', label: 'אג"ח וריבית' },
  { key: 'forex', label: 'מט"ח' },
];

export const NEWS_ASSET_KEYS = NEWS_ASSETS.map((a) => a.key);

const ASSET_LABELS = Object.fromEntries(NEWS_ASSETS.map((a) => [a.key, a.label]));

export function newsAssetLabel(key) {
  return ASSET_LABELS[key] || '';
}

export function isNewsAsset(key) {
  return Object.prototype.hasOwnProperty.call(ASSET_LABELS, key);
}

// English keyword rules on title + description. An article can belong to more
// than one class ("Fed decision lifts the dollar and gold" is rates, forex and
// commodities), so every matching class is kept.
const ASSET_RULES = {
  crypto: /bitcoin|\bbtc\b|ethereum|\bether\b|crypto|blockchain|stablecoin|altcoin|\bdefi\b|\bnfts?\b|solana|\bxrp\b|coinbase|binance|tether|memecoin|\btokens?\b|tokeniz/i,
  stocks: /\bstocks?\b|\bshares\b|equit|s&p|nasdaq|\bdow\b|wall st|earnings|\bipos?\b|nyse|russell 2000|dividend|buyback|market cap/i,
  commodities: /\bgold\b|\bsilver\b|\boil\b|crude|\bbrent\b|\bwti\b|natural gas|\bgas prices?\b|\bcopper\b|commodit|platinum|palladium|\bwheat\b|\bcorn\b|soybean|\bopec\b|bullion|precious metal|\blng\b/i,
  bonds: /\bbonds?\b|treasur|\byields?\b|interest rates?|rate (cuts?|hikes?|decision|call)|\bfed\b|federal reserve|\bfomc\b|powell|central bank|\becb\b|bank of (england|japan|canada|israel)|\bboe\b|\bboj\b|\brba\b|\brbnz\b|inflation|\bcpi\b|\bpce\b|dot plot|balance sheet runoff/i,
  forex: /\bdollar\b|\beuro\b|\byen\b|sterling|\bpound\b|\bfx\b|forex|currenc|\b(usd|eur|gbp|jpy|chf|aud|nzd|cad|ils)\/(usd|eur|gbp|jpy|chf|aud|nzd|cad|ils)\b|\baussie\b|\bkiwi\b|\bloonie\b|\bdxy\b|exchange rates?|\byuan\b|\brupee\b|\bshekel\b|\bfranc\b/i,
};

// What a source covers. A crypto outlet's article stays crypto even when it
// mentions the Fed. A commodities or forex desk always counts for its own
// class. A general market outlet is classified by keywords and falls back to
// stocks; the economy desk falls back to rates.
export const SOURCE_ASSET = {
  CRYPTO: 'crypto',
  MARKETS: 'markets',
  COMMODITIES: 'commodities',
  FOREX: 'forex',
  ECONOMY: 'economy',
};

export function classifyNewsAssets(text, sourceAsset = SOURCE_ASSET.MARKETS) {
  if (sourceAsset === SOURCE_ASSET.CRYPTO) return ['crypto'];
  const value = String(text || '');
  const found = new Set(NEWS_ASSET_KEYS.filter((key) => ASSET_RULES[key].test(value)));
  if (sourceAsset === SOURCE_ASSET.COMMODITIES || sourceAsset === SOURCE_ASSET.FOREX) {
    found.add(sourceAsset);
  }
  if (!found.size) found.add(sourceAsset === SOURCE_ASSET.ECONOMY ? 'bonds' : 'stocks');
  return NEWS_ASSET_KEYS.filter((key) => found.has(key));
}

// Valid tags from a payload, in canonical order. Anything else is dropped.
export function cleanNewsAssets(value) {
  const list = Array.isArray(value) ? value : [];
  return NEWS_ASSET_KEYS.filter((key) => list.includes(key));
}

// The news page URL: ?tab=calendar opens the calendar, anything else the feed.
// ?asset= picks the filter. Links from the old two-tab page (?tab=crypto,
// ?tab=stocks) open the feed filtered to that asset.
export const LEGACY_NEWS_TABS = new Set(['crypto', 'stocks']);

export function newsViewFromParams(params) {
  const tabParam = params.get('tab');
  const assetParam = params.get('asset');
  const tab = tabParam === 'calendar' ? 'calendar' : 'news';
  let asset = 'all';
  if (isNewsAsset(assetParam)) asset = assetParam;
  else if (LEGACY_NEWS_TABS.has(tabParam)) asset = tabParam;
  return { tab, asset };
}
