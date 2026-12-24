// The market a trade was taken in, in the trader's own words. Three answers, none
// of them required. The session, the fourth piece of context, already has a field
// of its own (`session`).
//
// A trade without an answer does not store the field, and nothing fills one in for
// it: a trade from before these fields stays without them.

/** Longest name a trader can give a setup type of their own. */
export const MAX_CONTEXT_LENGTH = 40;

export const MARKET_REGIMES = ['Trending', 'Range', 'High Volatility', 'Low Volatility'];
export const DIRECTION_BIASES = ['Bullish', 'Bearish', 'Neutral'];
// Names that fit any market and any method. A trader adds their own, and hides
// the ones they do not use.
export const SETUP_TYPES = ['Breakout', 'Pullback', 'Reversal', 'Continuation', 'Mean Reversion', 'News'];

export const CONTEXT_LABELS = {
  marketRegime: 'Market Regime',
  setupType: 'Setup Type',
  directionBias: 'Direction Bias',
};
const CONTEXT_KEYS = Object.keys(CONTEXT_LABELS);

export const EMPTY_CONTEXT = { marketRegime: '', setupType: '', directionBias: '' };

/** One answer as it is stored and compared: a short single line, or ''. */
export function cleanContext(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, MAX_CONTEXT_LENGTH).trim() : '';
}

/** The three answers of a trade. '' where there is none. */
export function readContext(trade) {
  return Object.fromEntries(CONTEXT_KEYS.map((key) => [key, cleanContext(trade?.[key])]));
}

/**
 * The answers to write when a form is saved. One that was left empty is not
 * written, so an old trade that is opened and saved keeps its shape. One that was
 * there and got cleared is written empty.
 */
export function contextToSave(form, trade) {
  const next = readContext(form);
  const before = readContext(trade);
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value || before[key]));
}

/** The answers a trade has, as { label, value }, for its details window. */
export function contextItems(trade) {
  return Object.entries(readContext(trade))
    .filter(([, value]) => value)
    .map(([key, value]) => ({ label: CONTEXT_LABELS[key], value }));
}
