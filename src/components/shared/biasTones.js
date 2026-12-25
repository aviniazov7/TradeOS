// The Direction Bias of a trade in the colors of a long and a short, and yellow for neither.
// `chosen` and `rest` are the two states of its button, `word` is the answer in a text.
export const BIAS_TONES = {
  Bullish: { word: 'text-long', chosen: 'border-long/40 bg-long/15 text-long', rest: 'border-border-primary bg-bg-tertiary text-long hover:border-long/40' },
  Bearish: { word: 'text-short', chosen: 'border-short/40 bg-short/15 text-short', rest: 'border-border-primary bg-bg-tertiary text-short hover:border-short/40' },
  Neutral: { word: 'text-flat', chosen: 'border-flat/40 bg-flat-tint text-flat', rest: 'border-border-primary bg-bg-tertiary text-flat hover:border-flat/40' },
};
