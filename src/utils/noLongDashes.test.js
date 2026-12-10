import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Hebrew copy uses a plain hyphen, a colon or a comma, never a long dash.
// A lone "—" is still allowed as the empty-value placeholder in tables.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIRS = ['src', 'worker'];
const HEBREW = /[\u0590-\u05FF]/;
const DASH = /[\u2013\u2014]/;
const PLACEHOLDER = /(['"`>])\s*[\u2013\u2014]\s*(\1|<)/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(jsx?|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

function stripComments(line, state) {
  let code = line;
  if (state.block) {
    const end = code.indexOf('*/');
    if (end === -1) return '';
    state.block = false;
    code = code.slice(end + 2);
  }
  code = code.replace(/\{\/\*.*?\*\/\}/g, '').replace(/\/\*.*?\*\//g, '');
  const open = code.indexOf('/*');
  if (open !== -1) { state.block = true; code = code.slice(0, open); }
  if (/^\s*(\/\/|\*)/.test(code)) return '';
  return code.replace(/(^|[^:"'\\])\/\/\s.*$/, '$1');
}

function hebrewLinesWithLongDash() {
  const hits = [];
  for (const dir of DIRS) {
    for (const file of walk(join(ROOT, dir))) {
      const state = { block: false };
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const code = stripComments(line, state).replace(PLACEHOLDER, '');
        if (HEBREW.test(code) && DASH.test(code)) hits.push(`${relative(ROOT, file)}:${i + 1}`);
      });
    }
  }
  return hits;
}

describe('Hebrew copy', () => {
  it('has no long dashes outside comments and empty-value placeholders', () => {
    expect(hebrewLinesWithLongDash()).toEqual([]);
  });
});
