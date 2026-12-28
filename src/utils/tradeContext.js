// The market a trade was taken in, in the trader's own words: its regime, the type of
// the setup and the direction that was expected. The forms asked for them once, and do
// not any more. A trade that has them keeps them, still shows them, and an edit does not
// write them. The session is asked for, and has a field of its own.

/** The longest answer there is. */
export const MAX_CONTEXT_LENGTH = 40;

export const CONTEXT_LABELS = {
  marketRegime: 'Market Regime',
  setupType: 'Setup Type',
  directionBias: 'Direction Bias',
};
const CONTEXT_KEYS = Object.keys(CONTEXT_LABELS);

/** One answer as it is stored and compared: a short single line, or ''. */
export function cleanContext(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, MAX_CONTEXT_LENGTH).trim() : '';
}

/** The three answers of a trade. '' where there is none. */
export function readContext(trade) {
  return Object.fromEntries(CONTEXT_KEYS.map((key) => [key, cleanContext(trade?.[key])]));
}

/** The answers a trade has, as { label, value }, for its details window. */
export function contextItems(trade) {
  return Object.entries(readContext(trade))
    .filter(([, value]) => value)
    .map(([key, value]) => ({ label: CONTEXT_LABELS[key], value }));
}
