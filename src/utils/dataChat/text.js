// The words of the data chat, written one way. Small on purpose: the Worker imports it
// too, for checking an answer.

/** Fewer trades than this are shown, but nothing is concluded from them. */
export const MIN_SAMPLE = 10;

const MARKS = /[\u0591-\u05BD\u05BF-\u05C7\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Small letters, plain quotes and hyphens, single spaces, no vowel or direction marks. */
export function normalize(raw) {
  return String(raw ?? '')
    .replace(MARKS, '')
    .replace(/[\u05BE\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u05F3\u2018\u2019\u0060\u00B4]/g, "'")
    .replace(/[\u05F4\u201C\u201D]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A name as a whole word, with the letters Hebrew glues to its start ("בלונדון", "ב-BTC"). */
export const nameWord = (name, flags = '') => new RegExp(/[א-ת]/.test(name[0])
  ? `(?<![א-ת])(?:[ושהבלמכ]{1,3}-?)?${escape(name)}(?![א-ת])`
  : `(?<![a-z0-9])${escape(name)}(?![a-z0-9])`, flags);

/** What the answer is about goes first: "בנכס XAUUSD, ההפסד הגדול ביותר...". */
export const about = (scope, text) => (scope ? `${scope}, ${text}` : text);

/** "א, ב וג". A last item that does not start with a Hebrew letter gets "ו-". */
export function listText(items) {
  if (items.length < 2) return items[0] || '';
  const last = items[items.length - 1];
  return `${items.slice(0, -1).join(', ')} ו${/^[א-ת]/.test(last) ? '' : '-'}${last}`;
}
