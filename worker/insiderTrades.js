// GET /insider/latest: open-market insider buys and sells (SEC Form 4,
// transaction codes P and S) for the "כסף גדול" tab.
//
// EDGAR full-text search lists the newest Form 4 filings; each filing's XML
// holds the trades. A refresh reads at most FILINGS_PER_REFRESH new filings
// (one subrequest each) and merges them into a rolling list kept in the edge
// cache, so the list grows past one refresh without breaking the Worker's
// subrequest budget. SEC requires automated clients to declare a contact in
// the User-Agent: the owner sets SEC_CONTACT_EMAIL on the Worker.

import { edgeCache } from './edgeCache.js';

export const FILINGS_PER_REFRESH = 35;
export const KEEP_DAYS = 7;
export const MAX_TRADES = 400;
export const MAX_SEEN = 3000;
const FRESH_SECONDS = 600;
const STORE_SECONDS = KEEP_DAYS * 86_400;
const SEARCH_DAYS = 4;
export const SEARCH_PAGES = 2; // 100 hits each
const STORE_KEY = 'https://cache.tradeos.internal/insider-store-v1';
const FRESH_KEY = 'https://cache.tradeos.internal/insider-fresh-v1';
const DAY_MS = 86_400_000;

export function secUserAgent(env) {
  const contact = String(env?.SEC_CONTACT_EMAIL || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? `TradeOS market data ${contact}` : null;
}

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function searchUrl(nowMs = Date.now(), page = 0) {
  const start = isoDay(nowMs - SEARCH_DAYS * DAY_MS);
  const end = isoDay(nowMs);
  const from = page ? `&from=${page * 100}` : '';
  return `https://efts.sec.gov/LATEST/search-index?forms=4&dateRange=custom&startdt=${start}&enddt=${end}${from}`;
}

// Full-text search hits → the filings to read: { adsh, file, cik, filed }.
export function filingsFromSearch(json) {
  const hits = json?.hits?.hits;
  if (!Array.isArray(hits)) return [];
  const out = [];
  for (const hit of hits) {
    const [adsh, file] = String(hit?._id || '').split(':');
    const src = hit?._source || {};
    if (!/^\d{10}-\d{2}-\d{6}$/.test(adsh || '') || !/^[\w.-]+\.xml$/i.test(file || '')) continue;
    if (src.form && src.form !== '4') continue;
    const cik = String((src.ciks || [])[0] || '').replace(/^0+/, '');
    if (!/^\d+$/.test(cik)) continue;
    out.push({ adsh, file, cik, filed: src.file_date || null });
  }
  return out;
}

export function filingXmlUrl({ adsh, file, cik }) {
  return `https://www.sec.gov/Archives/edgar/data/${cik}/${adsh.replace(/-/g, '')}/${file}`;
}

// ---- Form 4 XML (no DOM in Workers: small tag reader) -------------------------

function decode(text) {
  return String(text)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .trim();
}

function tag(xml, name) {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? m[1] : '';
}

function tagAll(xml, name) {
  return [...xml.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'gi'))].map((m) => m[1]);
}

// <x><value>…</value></x> or <x>…</x>
function val(xml, name) {
  const inner = tag(xml, name);
  const v = tag(inner, 'value');
  return decode(v || inner);
}

const flag = (xml, name) => /^(1|true)$/i.test(val(xml, name));

function role(owner) {
  const rel = tag(owner, 'reportingOwnerRelationship');
  const title = val(rel, 'officerTitle');
  return {
    director: flag(rel, 'isDirector'),
    officer: flag(rel, 'isOfficer'),
    tenPercent: flag(rel, 'isTenPercentOwner'),
    title: title.slice(0, 80),
  };
}

// One filing → its open-market buy and/or sell (lines of the same code are
// added up, price is the share-weighted average). Grants, option exercises
// and tax withholding (codes A, M, F, ...) are not open-market trades.
export function tradesFromForm4(xml, filing) {
  const doc = String(xml || '');
  if (!/<ownershipDocument/i.test(doc)) return [];
  const issuer = tag(doc, 'issuer');
  const ticker = val(issuer, 'issuerTradingSymbol').toUpperCase().replace(/[^A-Z0-9.-]/g, '').slice(0, 10);
  const company = val(issuer, 'issuerName').slice(0, 120);
  const issuerCik = val(issuer, 'issuerCik').replace(/^0+/, '');
  const owners = tagAll(doc, 'reportingOwner');
  const insider = owners.map((o) => val(tag(o, 'reportingOwnerId'), 'rptOwnerName')).filter(Boolean).join(', ').slice(0, 160);
  const ownerRole = owners.length ? role(owners[0]) : { director: false, officer: false, tenPercent: false, title: '' };
  const plan = flag(doc, 'aff10b5One');

  const byCode = {};
  for (const row of tagAll(tag(doc, 'nonDerivativeTable'), 'nonDerivativeTransaction')) {
    const code = val(tag(row, 'transactionCoding'), 'transactionCode').toUpperCase();
    if (code !== 'P' && code !== 'S') continue;
    const shares = Number(val(row, 'transactionShares'));
    const price = Number(val(row, 'transactionPricePerShare'));
    if (!Number.isFinite(shares) || shares <= 0) continue;
    const entry = byCode[code] || (byCode[code] = { shares: 0, value: 0, date: '' });
    entry.shares += shares;
    if (Number.isFinite(price) && price > 0) entry.value += shares * price;
    const date = val(row, 'transactionDate');
    if (date > entry.date) entry.date = date;
  }

  const filingUrl = issuerCik
    ? `https://www.sec.gov/Archives/edgar/data/${issuerCik}/${filing.adsh.replace(/-/g, '')}/${filing.adsh}-index.htm`
    : null;
  return Object.entries(byCode).map(([code, e]) => ({
    id: `${filing.adsh}:${code}`,
    side: code === 'P' ? 'buy' : 'sell',
    ticker,
    company,
    insider,
    ...ownerRole,
    plan,
    shares: Math.round(e.shares),
    price: e.shares > 0 && e.value > 0 ? Math.round((e.value / e.shares) * 10_000) / 10_000 : null,
    value: Math.round(e.value),
    date: e.date || null,
    filed: filing.filed,
    url: filingUrl,
  }));
}

// Merge new trades into the rolling store: newest first, last KEEP_DAYS only.
export function mergeStore(store, newTrades, readAdsh, nowMs = Date.now()) {
  const cutoff = isoDay(nowMs - KEEP_DAYS * DAY_MS);
  const byId = new Map();
  for (const t of [...newTrades, ...(store?.trades || [])]) {
    if (!t?.id || byId.has(t.id)) continue;
    if ((t.filed || t.date || '') < cutoff) continue;
    byId.set(t.id, t);
  }
  const trades = [...byId.values()]
    .sort((a, b) => String(b.filed || '').localeCompare(String(a.filed || '')) || b.value - a.value)
    .slice(0, MAX_TRADES);
  const seen = [...new Set([...readAdsh, ...(store?.seen || [])])].slice(0, MAX_SEEN);
  return { trades, seen, updatedAt: new Date(nowMs).toISOString() };
}

function json(body, status, cors, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });
}

export async function handleInsiderLatest(env, cors, { fetchImpl = fetch, cache = edgeCache, now = Date.now() } = {}) {
  const ua = secUserAgent(env);
  if (!ua) return json({ error: 'sec_contact_missing' }, 503, cors);

  const freshReq = new Request(FRESH_KEY);
  const storeReq = new Request(STORE_KEY);
  const hit = await cache.match(freshReq);
  if (hit) return json(await hit.json(), 200, cors, { 'X-Cache': 'HIT' });

  const storeRes = await cache.match(storeReq);
  const store = storeRes ? await storeRes.json().catch(() => null) : null;
  const seen = new Set(store?.seen || []);
  const headers = { 'User-Agent': ua, Accept: 'application/json, text/xml' };

  const pages = await Promise.all(Array.from({ length: SEARCH_PAGES }, async (_, page) => {
    try {
      const r = await fetchImpl(searchUrl(now, page), { headers });
      return r.ok ? filingsFromSearch(await r.json()) : [];
    } catch { return []; /* fall back to the stored list */ }
  }));
  // Newest filing day first; one filing can show up on both pages.
  const byAdsh = new Map(pages.flat().map((f) => [f.adsh, f]));
  const filings = [...byAdsh.values()].sort((a, b) => String(b.filed || '').localeCompare(String(a.filed || '')));

  const todo = filings.filter((f) => !seen.has(f.adsh)).slice(0, FILINGS_PER_REFRESH);
  const read = [];
  const fresh = [];
  await Promise.all(todo.map(async (filing) => {
    try {
      const r = await fetchImpl(filingXmlUrl(filing), { headers });
      if (!r.ok) return;
      read.push(filing.adsh);
      fresh.push(...tradesFromForm4(await r.text(), filing));
    } catch { /* retried on the next refresh */ }
  }));

  if (!read.length && !store) return json({ error: 'upstream failed' }, 502, cors);
  const next = mergeStore(store, fresh, read, now);
  const body = { updatedAt: next.updatedAt, trades: next.trades };
  const text = JSON.stringify(body);
  await cache.put(storeReq, new Response(JSON.stringify(next), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${STORE_SECONDS}` } }));
  await cache.put(freshReq, new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${FRESH_SECONDS}` } }));
  return json(body, 200, cors, { 'X-Cache': 'MISS' });
}
