// Helpers for the stock side of "כסף גדול": open-market insider trades
// (SEC Form 4, codes P = buy, S = sell) as the Worker returns them.

export const FLOW_VIEWS = [
  { key: 'all', label: 'הכל' },
  { key: 'stocks', label: 'מניות' },
  { key: 'crypto', label: 'קריפטו' },
];

export function isFlowView(key) {
  return FLOW_VIEWS.some((v) => v.key === key);
}

export const SIDE_OPTIONS = [
  { key: 'all', label: 'הכל' },
  { key: 'buy', label: 'קניות' },
  { key: 'sell', label: 'מכירות' },
];

export const MIN_VALUE_OPTIONS = [
  { value: 0, label: 'הכל' },
  { value: 100_000, label: '$100K+' },
  { value: 1_000_000, label: '$1M+' },
];

const TITLE_HE = [
  [/\b(chief executive|ceo)\b/i, 'מנכ"ל'],
  [/\b(chief financial|cfo)\b/i, 'סמנכ"ל כספים'],
  [/\b(chief operating|coo)\b/i, 'סמנכ"ל תפעול'],
  [/\b(president)\b/i, 'נשיא'],
  [/\b(chair(man|woman|person)?)\b/i, 'יו"ר'],
];

// Who the insider is, in Hebrew; the officer title wins over the board seat.
export function insiderRole(trade) {
  if (trade?.officer) {
    const title = String(trade.title || '');
    const hit = TITLE_HE.find(([re]) => re.test(title));
    return hit ? hit[1] : 'נושא משרה';
  }
  if (trade?.director) return 'דירקטור';
  if (trade?.tenPercent) return 'בעל 10% ומעלה';
  return 'בעל עניין';
}

export function filterTrades(trades, { side = 'all', min = 0 } = {}) {
  return (Array.isArray(trades) ? trades : [])
    .filter((t) => (side === 'all' || t.side === side) && (Number(t.value) || 0) >= min);
}

export function summarizeTrades(trades) {
  const out = { buyValue: 0, sellValue: 0, buyCount: 0, sellCount: 0 };
  for (const t of Array.isArray(trades) ? trades : []) {
    const v = Number(t.value) || 0;
    if (t.side === 'buy') { out.buyValue += v; out.buyCount += 1; }
    else if (t.side === 'sell') { out.sellValue += v; out.sellCount += 1; }
  }
  return out;
}

// Tickers where two or more different insiders bought: a classic signal that
// the people who know the company best agree.
export function clusterBuys(trades, minInsiders = 2) {
  const byTicker = new Map();
  for (const t of Array.isArray(trades) ? trades : []) {
    if (t.side !== 'buy' || !t.ticker) continue;
    const row = byTicker.get(t.ticker) || { ticker: t.ticker, company: t.company, insiders: new Set(), value: 0 };
    row.insiders.add(t.insider);
    row.value += Number(t.value) || 0;
    byTicker.set(t.ticker, row);
  }
  return [...byTicker.values()]
    .filter((r) => r.insiders.size >= minInsiders)
    .map((r) => ({ ticker: r.ticker, company: r.company, insiders: r.insiders.size, value: r.value }))
    .sort((a, b) => b.insiders - a.insiders || b.value - a.value);
}

export function formatUsdShort(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${Math.round(v)}`;
}

// dd/mm/yyyy from an ISO day (yyyy-mm-dd).
export function formatDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}
