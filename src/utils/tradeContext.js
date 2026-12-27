// The market a trade was taken in, in the trader's own words. The form of the journal
// asks for the setup type. The regime and the bias were asked for once: the trades
// that have them keep them, and still show them. The session has a field of its own.
//
// A trade without an answer does not store the field, and nothing fills one in for it.

/** Longest name a trader can give a setup type of their own. */
export const MAX_CONTEXT_LENGTH = 40;

// Names that fit any market and any method. A trader adds their own, and hides
// the ones they do not use.
export const SETUP_TYPES = ['Breakout', 'Pullback', 'Reversal', 'Continuation', 'Mean Reversion', 'News'];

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

/**
 * The setup type to write when a form is saved. One that was left empty is not
 * written, so an old trade that is opened and saved keeps its shape. One that was
 * there and got cleared is written empty. The regime and the bias are never written,
 * so an edit does not touch the ones a trade already has.
 */
export function setupTypeToSave(form, trade) {
  const setupType = cleanContext(form.setupType);
  return setupType || cleanContext(trade?.setupType) ? { setupType } : {};
}

/** The answers a trade has, as { label, value }, for its details window. */
export function contextItems(trade) {
  return Object.entries(readContext(trade))
    .filter(([, value]) => value)
    .map(([key, value]) => ({ label: CONTEXT_LABELS[key], value }));
}
