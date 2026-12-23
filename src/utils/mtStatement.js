// MetaTrader 4 / 5 statement import. Both terminals export closed trades only
// as an HTML report (MT4: Account History → "Save as Detailed Report"; MT5:
// History → Report → HTML), so this reads that file instead of a CSV.
//
// Rows are found by shape, not by header text, so a report in any terminal
// language works:
//   MT4 closed trade: Ticket | Open Time | Type | Size | Item | Price | S/L |
//                     T/P | Close Time | Price | Commission | Taxes | Swap | Profit
//   MT5 position:     Time | Position | Symbol | Type | Volume | Price | S/L |
//                     T/P | Time | Price | Commission | Swap | Profit
// Open trades, pending orders, deals and balance rows do not match either
// shape (no close time, a "buy limit" type, or a number where the close time
// sits), so only closed trades are imported. The statement's own profit is
// kept, so P&L matches the broker even for JPY crosses and broker contract
// sizes.

import { CFD_INSTRUMENTS } from './constants';
import { existingImportKeys, parseDate, parseNumber } from './csvImport';

const MT_DATE = /^\d{4}\.\d{1,2}\.\d{1,2} \d{1,2}:\d{2}(?::\d{2})?$/;
const SIDES = { buy: 'long', sell: 'short' };

const CFD_BY_SYMBOL = new Map(CFD_INSTRUMENTS.map((c) => [c.symbol, c]));

// Names brokers use for the same instrument.
const SYMBOL_ALIASES = {
  GOLD: 'XAUUSD',
  SILVER: 'XAGUSD',
  SPX500: 'US500',
  SP500: 'US500',
  USA500: 'US500',
  USTEC: 'NAS100',
  NDX100: 'NAS100',
  NQ100: 'NAS100',
  USTECH: 'NAS100',
  DJ30: 'US30',
  WS30: 'US30',
  DOW30: 'US30',
  USA30: 'US30',
  DE40: 'GER40',
  DAX40: 'GER40',
  GER30: 'GER40',
  DE30: 'GER40',
  FTSE100: 'UK100',
};

// Account-type tails: EURUSDm, EURUSD.pro, XAUUSD-ECN, US30.cash, EURUSD+.
const SUFFIXES = ['MICRO', 'MINI', 'CASH', 'SPOT', 'ECN', 'RAW', 'PRO', 'STD', 'VIP', 'M', 'I', 'C', 'R', 'X', 'Z', 'S', 'B', 'E'];

/**
 * Trades the TradeOS program in MetaTrader 5 sent by itself. Their externalId
 * carries the position number, which is the ticket in the HTML report, so a
 * report imported later skips them.
 */
export const MT5_SYNC_SOURCE = 'mt5_sync';
export const mt5ExternalId = (position) => `mt5:${position}`;

/** Names one row of a report for good. `seconds` is the entry time as the import stored it. */
export const mtImportKey = (ticket, symbol, seconds) => ['mt_import', ticket, symbol, seconds].join('|');

/** CFD spec for a MetaTrader symbol ("eurusd", "EURUSD.r", "XAUUSDm", "GOLD"), or null. */
export function mtInstrumentFor(raw) {
  const text = String(raw ?? '').trim().replace(/^[#!]+/, '');
  if (!text) return null;
  const base = text.split(/[.#+_\-\s]/)[0] || text;
  const candidates = [base.toUpperCase()];
  // A lowercase tail on an uppercase name ("XAUUSDm") is the account type.
  const tail = base.match(/^([A-Z0-9]{3,})[a-z]+$/);
  if (tail) candidates.push(tail[1]);
  for (const candidate of candidates) {
    const direct = CFD_BY_SYMBOL.get(candidate) || CFD_BY_SYMBOL.get(SYMBOL_ALIASES[candidate]);
    if (direct) return direct;
    for (const suffix of SUFFIXES) {
      if (candidate.length > suffix.length + 2 && candidate.endsWith(suffix)) {
        const stem = candidate.slice(0, -suffix.length);
        const hit = CFD_BY_SYMBOL.get(stem) || CFD_BY_SYMBOL.get(SYMBOL_ALIASES[stem]);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/**
 * The broker's name for an instrument that is not in our list, without the
 * account-type tail: "BTCUSD.r" and "BTCUSDm" are BTCUSD. Names with spaces
 * ("Volatility 75 Index") stay whole.
 */
export function mtPlainSymbol(raw) {
  let text = String(raw ?? '').trim().replace(/^[#!]+/, '').replace(/[#+!]+$/, '');
  // One capital letter after a dot is a share class (BRK.B), not an account type.
  const dotted = text.match(/^(.{3,})[._-]([a-z]|[A-Za-z]{2,5})$/);
  if (dotted && SUFFIXES.includes(dotted[2].toUpperCase())) [, text] = dotted;
  const tail = text.match(/^([A-Z0-9]{3,})[a-z]{1,5}$/);
  if (tail) [, text] = tail;
  return text.slice(0, 30);
}

/**
 * Money one lot makes when the price moves by 1.0, from what the broker paid.
 * It is in the account's currency whatever the pair is quoted in, so the risk
 * of a yen pair comes out in dollars, and a broker with another contract size
 * is right too. 0 when the profit is too small to divide.
 */
export function paidPointValue({ direction, entryPrice, exitPrice, lots, profit }) {
  const move = (direction === 'short' ? entryPrice - exitPrice : exitPrice - entryPrice) * lots;
  if (!(Math.abs(profit) >= 1) || !(Math.abs(move) > 0)) return 0;
  const value = profit / move;
  return value > 0 && Number.isFinite(value) ? Number(value.toPrecision(6)) : 0;
}

/** The listed value while the broker's own numbers agree with it, else theirs. */
export function closestPointValue(listed, paid) {
  if (!(paid > 0)) return listed > 0 ? listed : 0;
  if (listed > 0 && Math.abs(paid / listed - 1) <= 0.02) return listed;
  return paid;
}

/**
 * Bytes of an uploaded file → text. MT5 writes its report as UTF-16LE;
 * MT4 and CSV files are UTF-8 (or a single-byte code page for MT4).
 */
export function decodeStatementBytes(input, { fallback = '' } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  // UTF-16 without a BOM: every other byte of ASCII text is zero.
  const probe = bytes.subarray(0, 400);
  let oddZeros = 0;
  for (let i = 1; i < probe.length; i += 2) if (probe[i] === 0) oddZeros++;
  if (probe.length >= 8 && oddZeros > probe.length / 4) return new TextDecoder('utf-16le').decode(bytes);
  const text = new TextDecoder('utf-8').decode(bytes);
  if (fallback && text.includes('\uFFFD')) {
    try { return new TextDecoder(fallback).decode(bytes); } catch { /* keep UTF-8 */ }
  }
  return text.replace(/^\uFEFF/, '');
}

/** True when the text looks like an HTML document rather than a CSV. */
export function looksLikeHtml(text) {
  return /^\s*(?:<!doctype html|<html|<head|<body|<table|<meta)/i.test(String(text || '').slice(0, 2000))
    || /<\/?(?:table|tr|td)\b/i.test(String(text || '').slice(0, 20000));
}

function cellText(el) {
  return String(el.textContent || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function isHidden(el) {
  return el.classList?.contains('hidden') || /display\s*:\s*none/i.test(el.getAttribute?.('style') || '');
}

const isDate = (s) => MT_DATE.test(s);
const side = (s) => SIDES[String(s || '').toLowerCase()] || '';
const num = (s) => {
  const n = parseNumber(String(s || '').split('/')[0]);
  return Number.isFinite(n) ? n : 0;
};

function rowFromCells(cells) {
  // MT4 detailed statement.
  if (cells.length >= 14 && side(cells[2]) && isDate(cells[1]) && isDate(cells[8])) {
    return {
      platform: 'mt4',
      ticket: cells[0],
      openTime: cells[1],
      direction: side(cells[2]),
      lots: num(cells[3]),
      symbol: cells[4],
      openPrice: num(cells[5]),
      stopLoss: num(cells[6]),
      takeProfit: num(cells[7]),
      closeTime: cells[8],
      closePrice: num(cells[9]),
      commission: num(cells[10]),
      taxes: num(cells[11]),
      swap: num(cells[12]),
      profit: num(cells[13]),
    };
  }
  // MT5 report, Positions section.
  if (cells.length >= 13 && side(cells[3]) && isDate(cells[0]) && isDate(cells[8])) {
    return {
      platform: 'mt5',
      ticket: cells[1],
      openTime: cells[0],
      direction: side(cells[3]),
      lots: num(cells[4]),
      symbol: cells[2],
      openPrice: num(cells[5]),
      stopLoss: num(cells[6]),
      takeProfit: num(cells[7]),
      closeTime: cells[8],
      closePrice: num(cells[9]),
      commission: num(cells[10]),
      taxes: 0,
      swap: num(cells[11]),
      profit: num(cells[12]),
    };
  }
  return null;
}

/**
 * Closed trades in an MT4/MT5 HTML report.
 * @returns {{ platform: 'mt4'|'mt5'|null, rows: object[] }}
 */
export function parseMtStatement(html, { DOMParserImpl } = {}) {
  const Parser = DOMParserImpl || (typeof DOMParser !== 'undefined' ? DOMParser : null);
  if (!Parser || !html) return { platform: null, rows: [] };
  const doc = new Parser().parseFromString(String(html), 'text/html');
  const rows = [];
  for (const tr of doc.querySelectorAll('tr')) {
    const cells = [...tr.children]
      .filter((el) => /^(TD|TH)$/i.test(el.tagName) && !isHidden(el))
      .map(cellText);
    const row = rowFromCells(cells);
    if (row) rows.push(row);
  }
  const platform = rows.length ? (rows.some((r) => r.platform === 'mt5') ? 'mt5' : 'mt4') : null;
  return { platform, rows };
}

export const MT_SKIP_REASON_LABELS = {
  unknown_symbol: 'סימבול שלא נתמך',
  invalid_row: 'שורה לא תקינה',
  duplicate: 'כבר קיימות ביומן',
};

/**
 * Statement rows → trade documents. Each one passes the Firestore trade rule
 * (entry > 0, contracts > 0, stop ≥ 0, fees ≥ 0, a CFD contract block).
 * Commission, taxes and swap become fees; a net credit (positive swap larger
 * than the costs) is added to the profit instead, because fees must be ≥ 0.
 * Net P&L always equals the statement's profit + commission + taxes + swap.
 */
export function buildMtImportTrades(rows = [], opts = {}) {
  const seen = existingImportKeys(opts.existingTrades);
  const synced = new Set((opts.existingTrades || [])
    .filter((t) => t?.source === MT5_SYNC_SOURCE && t.externalId)
    .map((t) => `${t.externalId}|${t.pair}`));
  const trades = [];
  const counts = {};
  const unknownSymbols = new Set();
  const skip = (reason) => { counts[reason] = (counts[reason] || 0) + 1; };

  for (const row of rows) {
    const spec = mtInstrumentFor(row.symbol);
    if (!spec) {
      unknownSymbols.add(String(row.symbol || '').trim() || '?');
      skip('unknown_symbol');
      continue;
    }
    const entryDate = parseDate(row.openTime);
    const exitDate = parseDate(row.closeTime);
    if (!entryDate || !exitDate || !(row.openPrice > 0) || !(row.closePrice > 0) || !(row.lots > 0)) {
      skip('invalid_row');
      continue;
    }
    const ticket = String(row.ticket || '').trim();
    const importKey = mtImportKey(ticket, spec.symbol, Math.floor(entryDate.getTime() / 1000));
    if (seen.has(importKey) || synced.has(`${mt5ExternalId(ticket)}|${spec.symbol}`)) {
      skip('duplicate');
      continue;
    }
    seen.add(importKey);

    const costs = -(row.commission + row.taxes + row.swap);
    const fees = costs > 0 ? +costs.toFixed(8) : 0;
    const profit = costs > 0 ? row.profit : +(row.profit - costs).toFixed(8);
    const stopLoss = row.stopLoss > 0 ? row.stopLoss : 0;
    const lots = row.lots;
    const pointValue = closestPointValue(spec.pointValue, paidPointValue({
      direction: row.direction, entryPrice: row.openPrice, exitPrice: row.closePrice, lots, profit: row.profit,
    }));

    trades.push({
      pair: spec.symbol,
      direction: row.direction,
      marketType: 'futures',
      assetClass: 'futures_cme',
      strategy: '',
      timeframe: '4H',
      entryPrice: row.openPrice,
      exitPrice: row.closePrice,
      stopLoss,
      originalStopLoss: stopLoss,
      ...(row.takeProfit > 0 ? { takeProfit: row.takeProfit } : {}),
      quantity: lots,
      positionSize: row.openPrice * pointValue * lots,
      leverage: 1,
      fees,
      contract: { symbol: spec.symbol, pointValue, tickSize: spec.tickSize, contracts: lots },
      pnlFromExchange: profit,
      entryDate,
      exitDate,
      notes: '',
      status: 'closed',
      source: 'mt_import',
      importKey,
    });
  }
  return { trades, counts, unknownSymbols: [...unknownSymbols].sort() };
}

/** "3 סימבול שלא נתמך · 2 כבר קיימות ביומן" */
export function describeMtSkipped(counts = {}) {
  // Fixed order, so the toast reads the same however the rows were met.
  const order = [...Object.keys(MT_SKIP_REASON_LABELS), ...Object.keys(counts).filter((k) => !(k in MT_SKIP_REASON_LABELS))];
  return order
    .filter((reason) => counts[reason] > 0)
    .map((reason) => `${counts[reason]} ${MT_SKIP_REASON_LABELS[reason] || reason}`)
    .join(' · ');
}
