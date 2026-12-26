import { LTR_RUN_RE } from '../bidiNumbers';
import { normalizeSignedToken } from '../signedNumbers';
import { nameWord } from './text';

// Splits an answer into the runs that need their own direction. Inside a Hebrew paragraph
// the browser moves the sign of a number to its other side ("120-$"), and a number that
// comes after an English name joins it. The answer is kept as plain text, for copying and
// for the log, and only the screen puts these runs in elements of their own.

const LATIN = /[A-Za-z]/;
const DATE = '\\d{1,2}/\\d{1,2}/\\d{4}';
const TIME = '\\d{1,2}:\\d{2}';
const WORD = '[A-Za-z0-9]*[A-Za-z][A-Za-z0-9]*';
const RUNS = new RegExp([
  `${DATE}(?:\\s*-\\s*${DATE})?`,
  `${TIME}(?:\\s*-\\s*${TIME})?`,
  LTR_RUN_RE.source,
  `${WORD}(?:[ /&+._'-]{1,3}${WORD})*`,
].join('|'), 'gu');

/**
 * The names of an answer that have to be kept in one piece, such as "EMA 200" or "A+ Setup".
 * @param {string} text
 * @param {{ names: string[] }[]} entities
 */
export function namesInText(text, entities) {
  const names = new Set((entities || []).flatMap((entity) => entity.names));
  return [...names].filter((name) => LATIN.test(name) && nameWord(name, 'i').test(text)).sort((a, b) => b.length - a.length);
}

/**
 * @param {string} text plain text, one paragraph
 * @param {string[]} [names] from namesInText(), longest first
 * @returns {{ text: string, kind: 'text' | 'name' | 'run' }[]} `name` takes the direction
 *   of its first letter, and `run` goes from left to right
 */
export function textParts(text, names = []) {
  let parts = [{ text: String(text ?? ''), kind: 'text' }];
  const split = (pattern, kind, write = (found) => found) => {
    parts = parts.flatMap((part) => {
      if (part.kind !== 'text') return [part];
      const out = [];
      let from = 0;
      for (const found of part.text.matchAll(pattern)) {
        if (!found[0]) continue;
        if (found.index > from) out.push({ text: part.text.slice(from, found.index), kind: 'text' });
        out.push({ text: write(found[0]), kind });
        from = found.index + found[0].length;
      }
      if (from < part.text.length) out.push({ text: part.text.slice(from), kind: 'text' });
      return out;
    });
  };
  for (const name of names) split(nameWord(name, 'gi'), 'name');
  split(RUNS, 'run', (run) => (LATIN.test(run[0]) || run.includes('/') || run.includes(':') ? run : normalizeSignedToken(run)));
  return parts;
}
