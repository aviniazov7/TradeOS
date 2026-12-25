/**
 * Pure helpers behind the trade form's "pro" features: scale-in fills,
 * per-journal commission presets, the plan checklist, the remembered
 * strategy/timeframe/trigger, and the SL→BE shortcut. The trade P&L/R math
 * itself stays in calculations.js — these only shape the INPUTS fed to it.
 */
import { initialStopLoss, isStopOnRiskSide } from './calculations';
import { getContractSpec, isCfdSpec, WYCKOFF_TRIGGER_NAMES } from './constants';
import { paidPointValue } from './mtStatement';

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Size-weighted aggregate of entry fills (scale-in / add to position).
 * fills: [{ price, quantity }] — strings are fine, invalid rows are ignored.
 * price is the volume-weighted average entry, quantity the total size and
 * notional Σ price × quantity. All zero when no fill is valid.
 */
export function aggregateFills(fills) {
  let quantity = 0;
  let notional = 0;
  for (const f of fills || []) {
    const p = num(f?.price);
    const q = num(f?.quantity);
    if (p > 0 && q > 0) {
      quantity += q;
      notional += p * q;
    }
  }
  return { price: quantity > 0 ? notional / quantity : 0, quantity, notional };
}

/**
 * Percent of the position already closed by the recorded exits. Futures exits
 * carry a contract count (exact, against the total contracts); crypto/stocks
 * exits carry a percent.
 */
export function exitsClosedPercent(exits, { isFutures = false, totalContracts = 0 } = {}) {
  const list = exits || [];
  if (isFutures) {
    if (!(totalContracts > 0)) return 0;
    const sum = list.reduce((s, e) => s + num(e?.contracts), 0);
    return (sum / totalContracts) * 100;
  }
  return list.reduce((s, e) => s + num(e?.percent), 0);
}

/** A positive number as a short string, or '' when there is nothing to show. */
function trimQty(n) {
  if (!(n > 0) || !Number.isFinite(n)) return '';
  return String(+n.toPrecision(10));
}

/**
 * Keep one exit's percent and quantity in step. Percent is what status and
 * P&L read; quantity is that same slice in units. Typing either fills the
 * other. A missing total leaves the other field blank instead of inventing one.
 */
export function syncExitSize(exit, field, value, totalUnits) {
  const next = { ...(exit || {}), [field]: value };
  const total = num(totalUnits);
  if (field === 'percent') {
    const p = num(value);
    next.quantity = total > 0 && p > 0 ? trimQty((total * p) / 100) : '';
  } else if (field === 'quantity') {
    const q = num(value);
    next.percent = total > 0 && q > 0 ? trimQty((q / total) * 100) : '';
  }
  return next;
}

/**
 * Close whatever is still open, without a take-profit row. `stop` uses the
 * stop price; `price` uses the typed exit price. Null when the price is
 * missing or the position is already fully closed — a loss must not require
 * a TP parked on the stop.
 */
export function remainderClose({
  kind, price, stop, date = null, usedPercent = 0, totalUnits = 0,
  isFutures = false, usedContracts = 0, totalContracts = 0,
} = {}) {
  if (kind !== 'stop' && kind !== 'price') return null;
  const exitPrice = kind === 'stop' ? num(stop) : num(price);
  if (!(exitPrice > 0)) return null;
  if (isFutures) {
    const total = num(totalContracts);
    const left = total - num(usedContracts);
    if (!(left > 0)) return null;
    return {
      price: exitPrice,
      contracts: left,
      percent: total > 0 ? (left / total) * 100 : 0,
      quantity: trimQty(left),
      date: date || null,
      kind,
    };
  }
  const remaining = 100 - num(usedPercent);
  if (!(remaining > 0.049)) return null;
  const units = num(totalUnits);
  return {
    price: exitPrice,
    percent: remaining,
    quantity: units > 0 ? trimQty((units * remaining) / 100) : '',
    date: date || null,
    kind,
  };
}

/** An exit row ready to store. Null when it has no price or no size. */
export function storedExit(exit, { isFutures = false, totalContracts = 0 } = {}) {
  const price = num(exit?.price);
  if (!(price > 0)) return null;
  const date = exit?.date || null;
  const kind = exit?.kind === 'stop' || exit?.kind === 'price' ? exit.kind : undefined;
  const quantity = num(exit?.quantity);
  if (isFutures) {
    const contracts = num(exit?.contracts);
    if (!(contracts > 0)) return null;
    return {
      price,
      contracts,
      percent: num(totalContracts) > 0 ? (contracts / num(totalContracts)) * 100 : 0,
      ...(quantity > 0 ? { quantity } : {}),
      ...(date ? { date } : {}),
      ...(kind ? { kind } : {}),
    };
  }
  const percent = num(exit?.percent);
  if (!(percent > 0)) return null;
  return {
    price,
    percent,
    ...(quantity > 0 ? { quantity } : {}),
    ...(date ? { date } : {}),
    ...(kind ? { kind } : {}),
  };
}

/**
 * A close date with no exit price used to save silently and leave the trade
 * open. Block that. Imported closes that already settled P&L without an exit
 * price stay allowed — they have nothing new to price.
 * @returns {string|null}
 */
export function closeDateWithoutExitPrice({ exitDate, pricedExit, keepsImportedClose } = {}) {
  if (!exitDate) return null;
  if (pricedExit) return null;
  if (keepsImportedClose) return null;
  return 'כדי לשמור תאריך סגירה צריך מחיר יציאה';
}

/**
 * Form updater for a cleared exit price. Typing the exit fills the close date
 * on its own; clearing it again means the trade is still open, so that date
 * goes too. A close date the user picked, or one that a priced partial exit
 * still needs, is kept.
 */
export function dropAutoCloseDate(form) {
  if (!form?.exitDate || form.exitDateEdited) return form;
  const rows = Array.isArray(form.additionalExits) ? form.additionalExits : [];
  if (rows.some((row) => parseFloat(row?.price) > 0)) return form;
  return { ...form, exitDate: null };
}

/** sessionStorage key for the calculator → new-trade handoff. */
export const TRADE_PREFILL_KEY = 'tradeos-trade-prefill';

/**
 * Fields the position calculator can seed into a new trade. Quantity is the
 * sized amount (the form treats it as a manual size, so a later risk edit
 * does not rescale it). A target becomes a planned TP, not a close.
 * Null when the calculator has no valid position.
 */
export function tradePrefillFromCalculator(form, results) {
  if (!form || !results || results.error) return null;
  const entry = num(form.entryPrice);
  const stop = num(form.stopLoss);
  if (!(entry > 0) || !(stop > 0)) return null;
  const qty = num(results.quantity);
  const risk = num(results.riskAmount);
  const target = num(form.targetPrice);
  return {
    direction: form.direction === 'short' ? 'short' : 'long',
    entryPrice: String(form.entryPrice),
    stopLoss: String(form.stopLoss),
    leverage: form.leverage != null && String(form.leverage) !== '' ? String(form.leverage) : '',
    riskAmount: risk > 0 ? risk.toFixed(2) : '',
    quantity: qty > 0 ? trimQty(qty) : '',
    targetPrice: target > 0 ? String(form.targetPrice) : '',
  };
}

// ── Commission presets ──────────────────────────────────────────────────────
// Stored on the journal document as ONE map field (`commissions`) so it adds
// a single key to the field-count-bounded journal doc:
//   cryptoMakerPct / cryptoTakerPct — % of notional per side
//   stockPerShare / stockMinPerOrder — $ per share, minimum $ per order
//   futuresPerContractSide — $ per contract per side
export const COMMISSION_KEYS = ['cryptoMakerPct', 'cryptoTakerPct', 'stockPerShare', 'stockMinPerOrder', 'futuresPerContractSide'];

/** Sanitise a commissions map for storage: finite, non-negative numbers only. */
export function normalizeCommissions(raw) {
  const out = {};
  for (const k of COMMISSION_KEYS) {
    const v = num(raw?.[k]);
    out[k] = v > 0 ? v : 0;
  }
  return out;
}

/** True when the preset defines a fee for this asset class. */
export function hasCommissionPreset(assetClass, preset) {
  if (!preset) return false;
  if (assetClass === 'futures_cme') return num(preset.futuresPerContractSide) > 0;
  if (assetClass === 'stocks') return num(preset.stockPerShare) > 0 || num(preset.stockMinPerOrder) > 0;
  return num(preset.cryptoMakerPct) > 0 || num(preset.cryptoTakerPct) > 0;
}

/**
 * Round-trip commission estimate from a journal preset.
 *   fills — entry fills [{ price, quantity }] (units / shares / contracts)
 *   exits — recorded exits [{ price, quantity }] in the same unit; whatever
 *           size is not exited yet is assumed to leave in ONE order at the
 *           average entry price (so an open trade still gets a round trip).
 * Crypto: entry notional × (maker for a limit order, taker for market) +
 *         exit notional × taker (exits are treated as taker — conservative).
 * Stocks: every fill and every exit is an order: max(min, perShare × shares).
 * Futures and CFDs: $ per contract (or per lot) per side × size × 2.
 * Fractional lots scale the same way (0.1 lot is a tenth of one lot).
 * Returns null when no preset applies or there is no size yet.
 */
export function estimateCommission({ assetClass = 'crypto', preset, orderType = 'market', fills = [], exits = [] } = {}) {
  if (!hasCommissionPreset(assetClass, preset)) return null;
  const entry = aggregateFills(fills);
  if (!(entry.quantity > 0)) return null;

  const validExits = (exits || [])
    .map((e) => ({ price: num(e?.price), quantity: num(e?.quantity) }))
    .filter((e) => e.price > 0 && e.quantity > 0);
  const exitedQty = validExits.reduce((s, e) => s + e.quantity, 0);
  const remainder = Math.max(0, entry.quantity - exitedQty);
  const hasRemainder = remainder > entry.quantity * 1e-9;

  if (assetClass === 'futures_cme') {
    return round2(num(preset.futuresPerContractSide) * entry.quantity * 2);
  }

  if (assetClass === 'stocks') {
    const perShare = num(preset.stockPerShare);
    const minOrder = num(preset.stockMinPerOrder);
    const orderFee = (q) => Math.max(minOrder, perShare * q);
    let total = (fills || [])
      .filter((f) => num(f?.price) > 0 && num(f?.quantity) > 0)
      .reduce((s, f) => s + orderFee(num(f.quantity)), 0);
    total += validExits.reduce((s, e) => s + orderFee(e.quantity), 0);
    if (hasRemainder) total += orderFee(remainder);
    return round2(total);
  }

  const maker = num(preset.cryptoMakerPct) / 100;
  const taker = num(preset.cryptoTakerPct) / 100;
  const entryRate = orderType === 'limit' ? maker : taker;
  const exitNotional = validExits.reduce((s, e) => s + e.price * e.quantity, 0)
    + (hasRemainder ? remainder * entry.price : 0);
  return round2(entry.notional * entryRate + exitNotional * taker);
}

// ── Trading-plan checklist ──────────────────────────────────────────────────

/**
 * Rows for the pre-entry checklist: the plan's current items (in plan order)
 * with their ticked state from the trade's stored snapshot, followed by any
 * stored item the plan no longer has — so editing a plan never erases what
 * the trade recorded. stored: [{ item, done }] (the persisted shape).
 */
export function buildChecklistRows(planItems, stored) {
  const items = (Array.isArray(planItems) ? planItems : [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const storedList = Array.isArray(stored) ? stored.filter((r) => r && typeof r.item === 'string' && r.item.trim()) : [];
  const doneByItem = new Map(storedList.map((r) => [r.item, !!r.done]));
  const rows = [];
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    rows.push({ item, done: doneByItem.get(item) || false });
  }
  for (const r of storedList) {
    if (seen.has(r.item)) continue;
    seen.add(r.item);
    rows.push({ item: r.item, done: !!r.done });
  }
  return rows;
}

/** Checklist adherence: % of items ticked (rounded), null when there are none. */
export function checklistAdherence(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return null;
  return Math.round((list.filter((r) => r?.done).length / list.length) * 100);
}

// ── Remembered choices (per journal) ────────────────────────────────────────

const lastChoicesKey = (journalId) => `tradeos_tradeForm_last_${journalId || 'default'}`;

const LAST_CHOICE_KEYS = ['strategy', 'timeframe', 'trigger', 'instrument', 'direction', 'broker'];

function blankChoices() {
  return { strategy: '', timeframe: '', trigger: '', instrument: '', direction: '', broker: '' };
}

/** Last strategy / timeframe / trigger / instrument / direction / broker in this journal, or null.
 *  A new ticket only reuses the timeframe (and, for futures, the instrument).
 *  Strategy, trigger and direction are per trade. */
export function loadLastTradeChoices(journalId, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(lastChoicesKey(journalId));
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object') return null;
    const out = blankChoices();
    for (const k of LAST_CHOICE_KEYS) out[k] = typeof v[k] === 'string' ? v[k] : '';
    if (out.direction !== 'long' && out.direction !== 'short') out.direction = '';
    return out;
  } catch {
    return null;
  }
}

const WYCKOFF_TRIGGERS = new Set(WYCKOFF_TRIGGER_NAMES);

function isWyckoffStrategy(strategy) {
  const name = String(strategy || '').trim().toLowerCase();
  return name === 'wyckoff' || name === 'ויקוף' || name === 'וויקוף';
}

/**
 * Wyckoff events (Spring, LPSY, SOS, …) only fit a Wyckoff strategy.
 * A trigger the user added themselves is allowed on any strategy.
 * An empty trigger always fits.
 */
export function triggerFitsStrategy(strategy, trigger) {
  const name = String(trigger || '').trim();
  if (!name || !WYCKOFF_TRIGGERS.has(name)) return true;
  return isWyckoffStrategy(strategy);
}

/** Triggers to show for this strategy. A saved value stays visible while
 *  editing, even if it no longer fits, until the strategy field changes. */
export function triggersForStrategy(strategy, triggers, current = '') {
  const list = [];
  const seen = new Set();
  const push = (raw) => {
    const name = String(raw || '').trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    list.push(name);
  };
  for (const item of triggers || []) {
    if (triggerFitsStrategy(strategy, item)) push(item);
  }
  if (current) push(current);
  return list;
}

/** Defaults for a brand-new ticket. Timeframe is the one preference kept. */
export function freshTradeChoices(last) {
  const timeframe = String(last?.timeframe || '').trim();
  return { strategy: '', trigger: '', direction: '', timeframe: timeframe || '4H' };
}

export function saveLastTradeChoices(journalId, choices = {}, storage = globalThis.localStorage) {
  try {
    const prev = loadLastTradeChoices(journalId, storage) || blankChoices();
    const next = blankChoices();
    for (const k of LAST_CHOICE_KEYS) next[k] = typeof choices[k] === 'string' ? choices[k] : (prev[k] || '');
    if (next.direction !== 'long' && next.direction !== 'short') next.direction = '';
    storage?.setItem(lastChoicesKey(journalId), JSON.stringify(next));
  } catch { /* storage unavailable — remembering is a convenience only */ }
}

/**
 * Positive size in the instrument's unit. CFDs keep fractional lots;
 * CME futures stay whole contracts (0.1 is not one micro).
 */
export function parseInstrumentSize(raw, spec) {
  const n = spec?.kind === 'cfd' ? parseFloat(raw) : parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The contract behind the form's instrument. Our list decides, except for a
 * trade a broker priced: while its instrument stays the same it keeps the
 * contract it came with. Its point value is in dollars also for a yen pair, an
 * index can have another size, and the instrument may not be in our list at
 * all. CME contracts are the same everywhere, so they stay ours. `currency` is
 * there when the account is in another money, `quote` once it was turned.
 */
export function formContractSpec(pair, trade = null) {
  const listed = getContractSpec(pair);
  const own = trade?.pnlFromExchange != null ? trade.contract : null;
  if (!own || !pair || pair !== (trade.pair || trade.symbol || own.symbol)) return listed;
  if (listed && !isCfdSpec(listed)) return listed;
  if (!(num(own.pointValue) > 0) || !(num(own.tickSize) > 0)) return listed;

  let pointValue = num(own.pointValue);
  if (listed?.currency && listed.currency !== 'USD' && pointValue === listed.pointValue) {
    // A report imported before the point value was taken from what the broker
    // paid: the profit is in dollars and the point value still in yen.
    pointValue = paidPointValue({
      direction: trade.direction, entryPrice: num(trade.entryPrice), exitPrice: num(trade.exitPrice),
      lots: num(own.contracts), profit: num(trade.pnlFromExchange),
    });
    if (!pointValue) return listed;
  }
  const kind = own.kind || listed?.kind;
  return {
    symbol: own.symbol || pair,
    pointValue,
    tickSize: num(own.tickSize),
    ...(kind ? { kind } : {}),
    ...(own.quote ? { currency: 'USD', quote: own.quote, usdRate: own.usdRate } : {}),
    ...(trade.accountCurrency && own.currency && !own.quote ? { currency: own.currency } : {}),
    ...(listed && pointValue === listed.pointValue ? { note: listed.note } : {}),
  };
}

/**
 * Defaults for a new trade's instrument. A Vantage journal opens on XAUUSD
 * in lots. A remembered instrument applies only when it was saved for the
 * same broker (or before a broker was remembered). `direction` is still
 * returned for callers that want it; the live ticket ignores it and starts
 * long unless a calculator handoff set a direction.
 */
export function defaultInstrumentChoice({ assetClass = 'crypto', broker = '', last = null } = {}) {
  const journalBroker = String(broker || '').trim().toLowerCase();
  const rememberedBroker = String(last?.broker || '').trim().toLowerCase();
  const brokerMatches = !rememberedBroker || rememberedBroker === journalBroker;
  const direction = brokerMatches && (last?.direction === 'long' || last?.direction === 'short')
    ? last.direction
    : '';
  if (assetClass === 'stocks') return { pair: 'AAPL', direction, contracts: '1', fractional: false };
  if (assetClass !== 'futures_cme') return { pair: 'BTCUSDT', direction, contracts: '1', fractional: false };
  const remembered = brokerMatches ? getContractSpec(last?.instrument) : null;
  const spec = remembered || getContractSpec(journalBroker === 'vantage' ? 'XAUUSD' : 'ES');
  const fractional = spec?.kind === 'cfd';
  return {
    pair: spec?.symbol || 'ES',
    direction,
    contracts: fractional ? '0.1' : '1',
    fractional: !!fractional,
  };
}

// ── Stop to breakeven ───────────────────────────────────────────────────────

/**
 * Whether the SL→BE shortcut applies: the trade has a real initial stop on
 * the risk side (so the form keeps accepting a stop AT entry as a trail, and
 * originalStopLoss keeps the R) and the current stop is not already at entry.
 */
export function canMoveStopToBreakeven(t) {
  const entry = num(t?.entryPrice);
  if (!(entry > 0)) return false;
  if (!(initialStopLoss(t) > 0)) return false;
  // Tolerance: a scale-in average is written back rounded (toPrecision), so
  // "already at entry" must not hinge on the 12th significant digit.
  return Math.abs(num(t?.stopLoss) - entry) > entry * 1e-9;
}

/** The breakeven stop as a clean input string (no float noise). */
export function breakevenStopValue(entryPrice) {
  const e = num(entryPrice);
  return e > 0 ? String(+e.toPrecision(12)) : '';
}

// ── Ticket summary (display only) ───────────────────────────────────────────
// The numbers in the trade ticket's summary rail. None of these feed the
// saved trade — handleSubmit computes what is stored on its own.

/**
 * The trade's risk against the account. With a balance: % of it, flagged
 * when it breaks a percent limit (critical past twice the limit). Without a
 * balance: only a fixed-$ limit can be checked. null when there is nothing
 * to report. limitLabel is the journal limit for display ("1%" / "$100").
 */
export function riskBudgetCheck(risk, { riskType, riskValue, currentBalance, balanceKnown = null } = {}) {
  const r = num(risk);
  if (!(r > 0)) return null;
  const limit = num(riskValue);
  const limitLabel = limit > 0
    ? (riskType === 'percent' ? `${riskValue}%` : riskType === 'fixed' ? `$${riskValue}` : null)
    : null;
  // A blank journal opening balance used to fall through to "current P&L" as
  // the denominator, so "% of portfolio" was just this trade against itself.
  // Callers pass balanceKnown:false in that case; we ask for a real balance
  // instead of inventing a percent. A fixed-$ limit can still be checked.
  if (balanceKnown === false && !(num(currentBalance) > 0)) {
    if (riskType === 'fixed' && limit > 0 && r > limit) {
      return {
        percent: null,
        exceeds: true,
        missingBalance: true,
        limitLabel,
        severity: r > limit * 2 ? 'critical' : 'warning',
        message: `סיכון $${r.toFixed(2)}, חורג מהמגבלה ($${riskValue})`,
      };
    }
    return {
      percent: null,
      exceeds: false,
      missingBalance: true,
      limitLabel,
      severity: 'info',
      message: 'הגדר יתרה התחלתית בהגדרות היומן כדי לראות אחוז מהתיק',
    };
  }
  if (num(currentBalance) > 0) {
    const percent = (r / num(currentBalance)) * 100;
    const exceeds = riskType === 'percent' && limit > 0 && percent > limit;
    const critical = exceeds && percent > limit * 2;
    return {
      percent,
      exceeds,
      limitLabel,
      severity: critical ? 'critical' : exceeds ? 'warning' : 'info',
      message: exceeds
        ? `סיכון ${percent.toFixed(1)}% מהתיק: חורג מהמגבלה (${riskValue}%)`
        : `סיכון ${percent.toFixed(1)}% מהתיק`,
    };
  }
  if (riskType === 'fixed' && limit > 0 && r > limit) {
    return {
      percent: null,
      exceeds: true,
      limitLabel,
      severity: r > limit * 2 ? 'critical' : 'warning',
      message: `סיכון $${r.toFixed(2)}, חורג מהמגבלה ($${riskValue})`,
    };
  }
  return null;
}

/**
 * Notional sized from a dollar risk and a stop. null when the stop is missing
 * or sits on the wrong side of the entry (long stop must be below, short
 * above) — abs(entry − stop) would otherwise invent a position and a
 * positive R from a stop that doesn't define risk.
 */
export function riskSizedNotional(direction, entry, stop, risk) {
  const e = num(entry);
  const s = num(stop);
  const r = num(risk);
  if (!(e > 0) || !(s > 0) || !(r > 0) || e === s) return null;
  if (!isStopOnRiskSide(direction, e, s)) return null;
  return (r * e) / Math.abs(e - s);
}

/** Dollar risk to the stop: size × |entry − stop| × point value (1 outside futures). */
export function riskToStop({ entry, stop, units, pointValue = 1 } = {}) {
  const e = num(entry);
  const s = num(stop);
  const u = num(units);
  if (!(e > 0) || !(s > 0) || !(u > 0)) return 0;
  return u * Math.abs(e - s) * num(pointValue);
}

/** Stop distance as % of the entry price, or null when either is missing. */
export function stopDistancePct(entry, stop) {
  const e = num(entry);
  const s = num(stop);
  if (!(e > 0) || !(s > 0)) return null;
  return (Math.abs(e - s) / e) * 100;
}

/**
 * Signed R multiple of a price: the move from entry in the trade's favour,
 * in units of the stop distance (long 100 / stop 95 → 110 = +2R, 95 = −1R).
 * null when entry, stop or price is missing.
 */
export function rMultiple(direction, entry, stop, price) {
  const e = num(entry);
  const s = num(stop);
  const p = num(price);
  if (!(e > 0) || !(s > 0) || !(p > 0) || e === s) return null;
  const move = direction === 'short' ? e - p : p - e;
  return move / Math.abs(e - s);
}

/**
 * Planned reward:risk of the targets — to TP1 and to the blended target.
 * targets: [{ price, weight }] where weight is the % of the position the
 * target closes (0 / empty = not set). Targets with a weight keep it; the
 * rest of the position is split evenly over the targets without one, so a
 * plain list of TPs blends equally. Fields are null when there is no stop or
 * no target.
 */
export function plannedRewardRisk({ direction, entry, stop, targets } = {}) {
  const list = (targets || [])
    .map((t) => ({ price: num(t?.price), weight: Math.max(0, num(t?.weight)) }))
    .filter((t) => t.price > 0);
  const tp1 = list.length ? rMultiple(direction, entry, stop, list[0].price) : null;
  if (tp1 == null) return { tp1: null, blended: null };
  const used = list.reduce((s, t) => s + t.weight, 0);
  const open = list.filter((t) => !(t.weight > 0)).length;
  const rest = Math.max(0, 100 - used);
  const weights = list.map((t) => (t.weight > 0 ? t.weight : open ? rest / open : 0));
  const total = weights.reduce((s, w) => s + w, 0);
  const price = total > 0 ? list.reduce((s, t, i) => s + t.price * weights[i], 0) / total : list[0].price;
  return { tp1, blended: rMultiple(direction, entry, stop, price) };
}

function minuteMs(d) {
  return Math.floor(d.getTime() / 60000);
}

function asDate(value) {
  return value instanceof Date && Number.isFinite(value.getTime()) ? value : null;
}

/** Local midnight of `value`, for a date-only minDate (the time stays in filterTime). */
export function startOfLocalDay(value) {
  const d = asDate(value);
  if (!d) return null;
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** True when `value`'s minute is strictly after `min`'s minute. */
export function isAfterMinute(value, min) {
  const a = asDate(value);
  const b = asDate(min);
  if (!a || !b) return false;
  return minuteMs(a) > minuteMs(b);
}

/**
 * True when `value` is missing or its clock minute is >= `min`'s minute.
 * Same displayed minute counts as equal — an exit stamped a few seconds
 * before the entry used to fail the save even though both read as 14:32.
 */
export function isOnOrAfterMinute(min, value) {
  const a = asDate(min);
  const b = asDate(value);
  if (!a || !b) return true;
  return minuteMs(b) >= minuteMs(a);
}

/**
 * Entry-price message for the ticket. Empty, negative and zero each say
 * what is actually wrong (they used to share "please enter an entry price").
 */
export function entryPriceProblem(raw) {
  if (raw === '' || raw == null) return 'נא להזין מחיר כניסה';
  const n = typeof raw === 'number' ? raw : parseFloat(raw);
  if (!Number.isFinite(n)) return 'נא להזין מחיר כניסה';
  if (n < 0) return 'מחיר הכניסה לא יכול להיות שלילי';
  if (n === 0) return 'מחיר הכניסה חייב להיות גדול מ-0';
  return null;
}

/**
 * Time-slot filter for the entry/exit date pickers.
 *
 * Slots are compared by minute, and the minimum is applied per calendar day:
 * on the entry's day a slot must be that minute or later; on a later day any
 * non-future time is allowed. Comparing full timestamps (and passing the
 * entry datetime as minDate) collapsed the list to the current minute,
 * because the entry and "now" were the same minute and every 15-minute slot
 * fell just before the entry or just after now.
 *
 * @param {Date} time  the candidate slot (date + time)
 * @param {{ now?: Date, min?: Date|null }} [opts]
 */
export function isSelectableTradeTime(time, { now = new Date(), min = null } = {}) {
  const slot = asDate(time);
  const clock = asDate(now);
  if (!slot || !clock) return false;
  if (minuteMs(slot) > minuteMs(clock)) return false;
  const earliest = asDate(min);
  if (!earliest) return true;
  const slotDay = startOfLocalDay(slot).getTime();
  const minDay = startOfLocalDay(earliest).getTime();
  if (slotDay < minDay) return false;
  if (slotDay === minDay && minuteMs(slot) < minuteMs(earliest)) return false;
  return true;
}

/**
 * Extra clock times for the exit picker. 15-minute slots skip the current
 * minute when it isn't on a quarter hour, so an exit opened in the same
 * minute as the entry had no selectable time at all. Inject that minute
 * (and the entry minute) — but only when they fall on `selected`'s day.
 * react-datepicker keeps the injected Date's own calendar day on click, so
 * a time from another day would jump the calendar.
 */
export function exitPickerInjectTimes(selected, entry, now = new Date(), extras) {
  const day = startOfLocalDay(selected || now);
  if (!day) return [];
  const dayMs = day.getTime();
  const out = [];
  const seen = new Set();
  const extraList = Array.isArray(extras) ? extras : extras ? [extras] : [];
  for (const candidate of [entry, now, ...extraList]) {
    const d = asDate(candidate);
    if (!d || startOfLocalDay(d).getTime() !== dayMs) continue;
    const t = new Date(day);
    t.setHours(d.getHours(), d.getMinutes(), 0, 0);
    if (seen.has(t.getTime())) continue;
    seen.add(t.getTime());
    out.push(t);
  }
  return out;
}

/**
 * Datetime a partial exit should show before the user picks one.
 * The trade close, or the entry when the trade is still open. A copy —
 * the row must not share the close/entry Date object.
 */
export function partialExitDefaultDate(close, entry) {
  const chosen = asDate(close) || asDate(entry);
  return chosen ? new Date(chosen.getTime()) : null;
}

/**
 * Keep partial-exit times aligned with the close (or the entry).
 * A row the user changed (`dateEdited`) keeps its time, including a time
 * loaded from a saved trade. Untouched rows follow the default, so a close
 * edited after the row was added does not leave the exit at midnight —
 * midnight of the entry day is before the entry and blocks the save.
 * Returns the same array when nothing moved.
 */
export function syncPartialExitDates(rows, close, entry) {
  const list = rows || [];
  const next = partialExitDefaultDate(close, entry);
  if (!next) return list;
  let changed = false;
  const out = list.map((row) => {
    if (!row || row.dateEdited) return row;
    const current = asDate(row.date);
    if (current && current.getTime() === next.getTime()) return row;
    changed = true;
    return { ...row, date: new Date(next.getTime()) };
  });
  return changed ? out : list;
}
