// Interactive Brokers Flex Query import (Trades section).
//
// A Flex Query is a report the user defines once in IBKR Client Portal
// (Performance & Reports → Flex Queries) and downloads as XML or CSV. The
// same report is what the Flex Web Service returns, so this parser also
// serves a later automatic sync.
//
// IBKR reports executions (fills), not round trips. Executions of one
// contract in one account are walked in time order and grouped from flat to
// flat: the entry is the volume-weighted price of the opening fills, the exit
// the volume-weighted price of the closing fills. A fill that flips the
// position closes the trade and opens the next one with the rest. The gross
// P&L is computed from those prices, which is exact for a flat-to-flat trade
// (closing proceeds − opening cost), and the commissions become fees.
//
// Not imported, each counted with a reason: positions opened before the
// report starts (closing fills with nothing to close), positions still open
// at the end, options and other asset classes, futures roots the app has no
// contract spec for, and trades in a currency other than USD.
//
// Times: Flex reports trade times in US Eastern time; they are converted to
// UTC here so a trade lands on the right day in Israel.

import { FUTURES_CONTRACTS } from './constants';
import { cleanPair, csvRecords, existingImportKeys, parseNumber } from './csvImport';

const FUTURES_BY_ROOT = new Map(FUTURES_CONTRACTS.map((c) => [c.symbol, c]));

// Flex names → our field. Keys are compared lowercased with every
// non-alphanumeric removed, so the XML attribute "assetCategory" and the CSV
// header "AssetClass" or "Open/CloseIndicator" all match.
const FIELD_ALIASES = {
  account: ['clientaccountid', 'accountid', 'account'],
  assetClass: ['assetclass', 'assetcategory'],
  symbol: ['symbol'],
  underlying: ['underlyingsymbol'],
  description: ['description'],
  conid: ['conid'],
  multiplier: ['multiplier'],
  currency: ['currencyprimary', 'currency'],
  tradeId: ['tradeid', 'transactionid', 'ibexecid'],
  dateTime: ['datetime'],
  tradeDate: ['tradedate', 'date'],
  tradeTime: ['tradetime', 'time'],
  buySell: ['buysell'],
  quantity: ['quantity'],
  price: ['tradeprice', 'price'],
  commission: ['ibcommission', 'commission'],
  openClose: ['opencloseindicator', 'openclose'],
  levelOfDetail: ['levelofdetail'],
};

const norm = (key) => String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function pick(record) {
  const byNorm = {};
  for (const [k, v] of Object.entries(record)) byNorm[norm(k)] = String(v ?? '').trim();
  const out = {};
  for (const [field, names] of Object.entries(FIELD_ALIASES)) {
    const hit = names.find((n) => byNorm[n] !== undefined && byNorm[n] !== '');
    out[field] = hit ? byNorm[hit] : '';
  }
  return out;
}

/** True when the text is an IBKR Flex report (XML, or CSV with a Trades header). */
export function looksLikeIbkrFlex(text) {
  const head = String(text || '').slice(0, 20000);
  if (/<FlexQueryResponse\b|<FlexStatements?\b/.test(head)) return true;
  return csvRecords(head).some(isTradesHeader);
}

function isTradesHeader(cells) {
  const keys = new Set(stripSection(cells).map(norm));
  return keys.has('symbol') && keys.has('quantity')
    && (keys.has('tradeprice') || keys.has('buysell'))
    && (keys.has('assetclass') || keys.has('assetcategory'));
}

// Flex CSV with "Include header and trailer records" prefixes every line with
// a record type ("HEADER", "DATA") and a section code ("TRNT").
const MARKERS = new Set(['BOF', 'BOA', 'BOS', 'EOS', 'EOA', 'EOF', 'TRAILER']);
function stripSection(cells) {
  const first = String(cells[0] || '').trim().toUpperCase();
  return first === 'HEADER' || first === 'DATA' ? cells.slice(2) : cells;
}

function parseCsvExecutions(text) {
  const out = [];
  let header = null;
  for (const cells of csvRecords(text)) {
    const kind = String(cells[0] || '').trim().toUpperCase();
    if (MARKERS.has(kind)) { if (kind === 'BOS' || kind === 'EOS') header = null; continue; }
    if (isTradesHeader(cells)) { header = stripSection(cells).map((h) => h.trim()); continue; }
    if (!header) continue;
    // Another section's header ends the Trades section.
    if (kind === 'HEADER') { header = null; continue; }
    const values = stripSection(cells);
    const record = {};
    header.forEach((h, i) => { record[h] = values[i] ?? ''; });
    out.push(pick(record));
  }
  return out;
}

function parseXmlExecutions(text, Parser) {
  if (!Parser) return [];
  const doc = new Parser().parseFromString(String(text), 'application/xml');
  const out = [];
  for (const el of doc.getElementsByTagName('Trade')) {
    const record = {};
    for (const attr of el.attributes) record[attr.name] = attr.value;
    out.push(pick(record));
  }
  return out;
}

/**
 * Executions in a Flex report. Only execution-level rows are kept (a Flex
 * query can also list orders, closed lots and symbol summaries).
 * @returns {{ format: 'xml'|'csv'|null, accounts: string[], executions: object[] }}
 */
export function parseIbkrFlex(text, { DOMParserImpl } = {}) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  if (!src.trim()) return { format: null, accounts: [], executions: [] };
  const isXml = /^\s*(?:<\?xml|<FlexQueryResponse|<FlexStatement)/.test(src);
  const Parser = DOMParserImpl || (typeof DOMParser !== 'undefined' ? DOMParser : null);
  const raw = isXml ? parseXmlExecutions(src, Parser) : parseCsvExecutions(src);
  const executions = raw.filter((r) => !r.levelOfDetail || r.levelOfDetail.toUpperCase() === 'EXECUTION');
  const accounts = [...new Set(executions.map((r) => r.account).filter(Boolean))].sort();
  return { format: executions.length ? (isXml ? 'xml' : 'csv') : null, accounts, executions };
}

// ── Times ────────────────────────────────────────────────────────────────

const NY_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

// Minutes New York is behind UTC at this instant (240 in summer, 300 in winter).
function nyOffsetMinutes(ms) {
  const p = Object.fromEntries(NY_PARTS.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((ms - asUtc) / 60000);
}

/** A New York wall-clock time → the real instant. */
export function fromNewYorkTime(y, mo, d, h = 0, mi = 0, s = 0) {
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  let ms = wall + nyOffsetMinutes(wall) * 60000;
  // Second pass settles the hours around a daylight-saving change.
  ms = wall + nyOffsetMinutes(ms) * 60000;
  return new Date(ms);
}

/**
 * Flex date/time → Date. Accepts the formats a Flex query can be set to:
 * "20250115;093015", "2025-01-15;09:30:15", "2025-01-15, 09:30:15",
 * "2025-01-15 09:30:15", "01/15/2025;09:30:15", or a date alone.
 */
export function parseFlexDateTime(dateTime, tradeDate = '', tradeTime = '') {
  const text = String(dateTime || [tradeDate, tradeTime].filter(Boolean).join(';')).trim();
  if (!text) return null;
  const [datePart, timePart = ''] = text.split(/[;,T ]+(?=\d)/);
  let y; let mo; let d;
  let m = datePart.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (m) [, y, mo, d] = m.map(Number);
  else if ((m = datePart.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, mo, d, y] = m.map(Number);
  else return null;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  let h = 0; let mi = 0; let s = 0;
  if (timePart) {
    const t = timePart.match(/^(\d{2}):?(\d{2}):?(\d{2})?$/);
    if (!t) return null;
    [h, mi, s] = [Number(t[1]), Number(t[2]), Number(t[3] || 0)];
  }
  return fromNewYorkTime(y, mo, d, h, mi, s);
}

// ── Round trips ──────────────────────────────────────────────────────────

export const IBKR_SKIP_REASON_LABELS = {
  unsupported_asset: 'אופציות או סוג נכס שלא נתמך',
  unknown_symbol: 'חוזה עתידי לא מוכר',
  non_usd: 'מטבע שאינו דולר',
  opened_before: 'עסקה שנפתחה לפני תחילת הדוח',
  still_open: 'עסקה שעדיין פתוחה',
  invalid_row: 'שורה לא תקינה',
  duplicate: 'עסקה שכבר קיימת ביומן',
};

const SUPPORTED = { STK: 'stocks', FUT: 'futures_cme' };

function normalizeFill(r) {
  const qtyRaw = parseNumber(r.quantity);
  const price = parseNumber(r.price);
  const time = parseFlexDateTime(r.dateTime, r.tradeDate, r.tradeTime);
  if (!Number.isFinite(qtyRaw) || qtyRaw === 0 || !(price > 0) || !time) return null;
  const side = r.buySell.toUpperCase();
  // Flex signs the quantity (sells are negative); fall back to Buy/Sell.
  const sign = qtyRaw < 0 || side.startsWith('SELL') ? -1 : 1;
  const commission = parseNumber(r.commission);
  return {
    qty: Math.abs(qtyRaw),
    sign,
    price,
    time,
    commission: Number.isFinite(commission) ? commission : 0,
    tradeId: r.tradeId,
    openClose: r.openClose.toUpperCase(),
  };
}

function instrumentFor(r) {
  const asset = r.assetClass.toUpperCase();
  const assetClass = SUPPORTED[asset];
  if (!assetClass) return { skip: 'unsupported_asset' };
  if (r.currency && r.currency.toUpperCase() !== 'USD') return { skip: 'non_usd' };
  if (assetClass === 'stocks') {
    const pair = cleanPair(r.symbol, 'stocks');
    return pair ? { assetClass, pair, multiplier: 1 } : { skip: 'invalid_row' };
  }
  const root = (r.underlying || r.symbol.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, '')).toUpperCase().trim();
  const spec = FUTURES_BY_ROOT.get(root);
  if (!spec) return { skip: 'unknown_symbol', symbol: root || r.symbol };
  const fileMultiplier = parseNumber(r.multiplier);
  const pointValue = fileMultiplier > 0 ? fileMultiplier : spec.pointValue;
  return { assetClass, pair: spec.symbol, multiplier: pointValue, spec };
}

const vwap = (legs) => {
  const qty = legs.reduce((s, l) => s + l.qty, 0);
  return qty > 0 ? legs.reduce((s, l) => s + l.qty * l.price, 0) / qty : 0;
};
const round = (n, dp = 8) => +n.toFixed(dp);

/**
 * Flex executions → round-trip trade documents. Each one passes the
 * Firestore trade rule (entry > 0, quantity > 0, stop ≥ 0, fees ≥ 0, a
 * contract block for futures, leverage 1 for stocks).
 * @returns {{ trades: object[], counts: Record<string, number>, unknownSymbols: string[] }}
 */
export function buildIbkrImportTrades(executions = [], opts = {}) {
  const seen = existingImportKeys(opts.existingTrades);
  const trades = [];
  const counts = {};
  const unknownSymbols = new Set();
  const skip = (reason, n = 1) => { counts[reason] = (counts[reason] || 0) + n; };

  // Group by account and contract.
  const groups = new Map();
  for (const r of executions) {
    const key = [r.account, r.conid || `${r.assetClass}:${r.symbol}`].join('|');
    if (!groups.has(key)) groups.set(key, { first: r, rows: [] });
    groups.get(key).rows.push(r);
  }

  for (const [groupKey, { first, rows }] of groups) {
    const inst = instrumentFor(first);
    if (inst.skip) {
      // One count per instrument: options can have hundreds of fills.
      skip(inst.skip);
      if (inst.symbol) unknownSymbols.add(inst.symbol);
      continue;
    }
    const fills = [];
    for (const r of rows) {
      const f = normalizeFill(r);
      if (f) fills.push(f); else skip('invalid_row');
    }
    fills.sort((a, b) => a.time - b.time || String(a.tradeId).localeCompare(String(b.tradeId), 'en', { numeric: true }));

    let pos = 0; // signed open quantity
    let cur = null;
    let orphan = false;
    const finish = () => {
      trades.push(toTrade(cur, inst, groupKey, first.account));
      cur = null;
    };

    for (const f of fills) {
      let qty = f.qty;
      const perUnitCommission = f.commission / f.qty;
      if (pos === 0) {
        // A closing fill with nothing open: the position began before the report.
        if (f.openClose.includes('C') && !f.openClose.includes('O')) {
          if (!orphan) { skip('opened_before'); orphan = true; }
          continue;
        }
        orphan = false;
      }
      if (pos !== 0 && Math.sign(pos) !== f.sign) {
        const closeQty = Math.min(qty, Math.abs(pos));
        cur.closes.push({ qty: closeQty, price: f.price, time: f.time });
        cur.commission += perUnitCommission * closeQty;
        pos += f.sign * closeQty;
        qty -= closeQty;
        if (Math.abs(pos) < 1e-9) { pos = 0; finish(); }
      }
      if (qty > 1e-9) {
        if (!cur) cur = { direction: f.sign > 0 ? 'long' : 'short', opens: [], closes: [], commission: 0, firstId: f.tradeId || String(f.time.getTime()) };
        cur.opens.push({ qty, price: f.price, time: f.time });
        cur.commission += perUnitCommission * qty;
        pos += f.sign * qty;
      }
    }
    if (cur) skip('still_open');
  }

  // Duplicates last, so a re-import reports what is already in the journal.
  const fresh = [];
  for (const t of trades) {
    if (seen.has(t.importKey)) { skip('duplicate'); continue; }
    seen.add(t.importKey);
    fresh.push(t);
  }
  return { trades: fresh, counts, unknownSymbols: [...unknownSymbols].sort() };
}

function toTrade(cur, inst, groupKey, account) {
  const quantity = round(cur.opens.reduce((s, l) => s + l.qty, 0));
  const entryPrice = round(vwap(cur.opens));
  const exitPrice = round(vwap(cur.closes));
  const dir = cur.direction === 'long' ? 1 : -1;
  const gross = (exitPrice - entryPrice) * quantity * inst.multiplier * dir;
  // IBKR commissions are negative; a positive total is a rebate.
  const cost = -cur.commission;
  const fees = cost > 0 ? round(cost) : 0;
  const pnl = cost > 0 ? round(gross) : round(gross - cost);
  const entryDate = cur.opens[0].time;
  const exitDate = cur.closes[cur.closes.length - 1].time;
  const isFutures = inst.assetClass === 'futures_cme';
  return {
    pair: inst.pair,
    direction: cur.direction,
    marketType: isFutures ? 'futures' : 'spot',
    assetClass: inst.assetClass,
    strategy: '',
    timeframe: '4H',
    entryPrice,
    exitPrice,
    stopLoss: 0,
    originalStopLoss: 0,
    quantity,
    positionSize: round(entryPrice * inst.multiplier * quantity),
    leverage: 1,
    fees,
    ...(isFutures ? {
      contract: { symbol: inst.spec.symbol, pointValue: inst.multiplier, tickSize: inst.spec.tickSize, contracts: quantity },
    } : {}),
    pnlFromExchange: pnl,
    entryDate,
    exitDate,
    notes: '',
    status: 'closed',
    source: 'ibkr_import',
    importKey: ['ibkr_import', account || '', groupKey.split('|')[1], cur.firstId].join('|'),
  };
}

/** "עסקה שעדיין פתוחה (3) · עסקה שכבר קיימת ביומן (2)" */
export function describeIbkrSkipped(counts = {}) {
  return Object.keys(IBKR_SKIP_REASON_LABELS)
    .filter((reason) => counts[reason] > 0)
    .map((reason) => `${IBKR_SKIP_REASON_LABELS[reason]} (${counts[reason]})`)
    .join(' · ');
}
