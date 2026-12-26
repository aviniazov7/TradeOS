// USD/ILS representative rates (Bank of Israel) via the worker's /fx/usdils.
// → { rates: { 'YYYY-MM-DD': 3.65 }, fallback: [days from Yahoo], source }
//
// A closed year never changes, so its rates are also kept in localStorage —
// reopening last year's report costs no request. The current year is cached
// in memory only (a new rate is published every business day).

const WORKER_URL = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
const LS_PREFIX = 'tradeos_fx_usdils_v1:';
const memory = new Map();

const readLs = (key) => {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};
const writeLs = (key, data) => {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(data)); } catch { /* quota / private mode */ }
};

export async function fetchUsdIlsRates(from, to, { signal } = {}) {
  const key = `${from}_${to}`;
  if (memory.has(key)) return memory.get(key);
  const closedRange = to < new Date().toISOString().slice(0, 10);
  if (closedRange) {
    const cached = readLs(key);
    if (cached?.rates) { memory.set(key, cached); return cached; }
  }

  const res = await fetch(`${WORKER_URL}/fx/usdils?from=${from}&to=${to}`, { signal });
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok || !body?.rates) throw new Error(body?.error || 'לא ניתן לטעון שערי דולר כרגע');

  const data = { rates: body.rates, fallback: Array.isArray(body.fallback) ? body.fallback : [], source: body.source || 'boi' };
  memory.set(key, data);
  // Only persist a closed range that came fully from the official source —
  // a fallback answer should be retried against BOI next time.
  if (closedRange && data.fallback.length === 0) writeLs(key, data);
  return data;
}

// ─── What other currencies are worth in dollars ─────────────────
//
// Only for a trade that pays in one and whose own price does not give the rate
// (EURJPY, the DAX), see tradeCurrency.js. One table a year from the Worker's
// /fx/usd: { JPY: { '2026-12-24': 0.0061784 }, EUR: … }. The browser's own
// cache keeps them between visits.

const HOUR_MS = 3600000;
const USD_TIMEOUT_MS = 6000; // saving a trade waits for it
const usdYears = new Map(); // year → { table, at }
const usdLoading = new Map(); // year → promise
const usdListeners = new Set();
let usdTables = [];

/** Every table that has arrived. A new list each time one does. */
export const getUsdRates = () => usdTables;

export function subscribeUsdRates(listener) {
  usdListeners.add(listener);
  return () => usdListeners.delete(listener);
}

/** Loads a year once, and the current one again after an hour. Never throws: without a rate the trade stays in its own currency. */
export function loadUsdRates(year) {
  const known = usdYears.get(year);
  if (known && (year < new Date().getUTCFullYear() || Date.now() - known.at < HOUR_MS)) return Promise.resolve();
  if (usdLoading.has(year)) return usdLoading.get(year);
  const loading = (async () => {
    try {
      const res = await fetch(`${WORKER_URL}/fx/usd?year=${year}`, { signal: AbortSignal.timeout(USD_TIMEOUT_MS) });
      const body = res.ok ? await res.json() : null;
      if (!body?.rates) return;
      usdYears.set(year, { table: body.rates, at: Date.now() });
      usdTables = [...usdYears.values()].map(({ table }) => table);
      usdListeners.forEach((listener) => listener());
    } catch (err) {
      console.warn('exchange rates', year, err?.message || err);
    } finally {
      usdLoading.delete(year);
    }
  })();
  usdLoading.set(year, loading);
  return loading;
}
