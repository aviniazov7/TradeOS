/** Recharts / SVG axis label. 12px, and a token that clears WCAG AA on both themes. */
export const chartTick = { fill: 'var(--color-chart-tick)', fontSize: 12 };

/**
 * Y range that fits a balance curve instead of starting at 0, padded by 5% of
 * the span and rounded to a readable step. Works for negative P&L curves too.
 * Pass as a recharts YAxis `domain`.
 */
export function fitDomain(values) {
  const nums = values.filter(Number.isFinite);
  if (!nums.length) return ['auto', 'auto'];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || Math.abs(max) || 1;
  const raw = span / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) || raw;
  return [Math.floor((min - span * 0.05) / step) * step, Math.ceil((max + span * 0.05) / step) * step];
}

/**
 * Y range and ticks for money lines that are read against zero: zero is always
 * one of the ticks, and a side the lines never reach gets no empty band.
 */
export function zeroTicks(values, parts = 4) {
  const nums = values.filter(Number.isFinite);
  const min = Math.min(0, ...nums);
  // A line that is flat on zero still needs a range to be drawn in.
  const max = Math.max(0, ...nums) || (min < 0 ? 0 : 1);
  const raw = (max - min) / parts;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw * 0.999) || raw;
  const from = Math.floor(min / step + 1e-9);
  const to = Math.ceil(max / step - 1e-9);
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** dd/mm (or dd/mm/yy when the days span years) from a YYYY-MM-DD day key. */
export function dayKeyLabel(key, withYear = false) {
  const [y, mo, d] = String(key).split('-');
  if (!d || !mo) return String(key);
  return withYear ? `${d}/${mo}/${y.slice(2)}` : `${d}/${mo}`;
}

/** LRM before the value keeps a negative tick reading "-250" in an RTL page. */
export const ltrTick = (v) => `‎${v}`;
