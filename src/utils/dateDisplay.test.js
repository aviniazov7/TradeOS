import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate, formatDateShort } from './formatters';

// Numeric dates read dd/mm/yyyy (or dd/mm) across the app. The he-IL locale
// prints them with dots ("10.12.2026"), so numeric dates go through the
// shared formatters instead. Spelled-out dates ("10 בדצמבר") may still use
// the locale. The admin panel has its own helpers and is out of scope here.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'src');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(jsx?|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

describe('date display', () => {
  it('formats numeric dates with slashes', () => {
    const d = new Date(2026, 11, 10, 15, 30);
    expect(formatDate(d)).toBe('10/12/2026');
    expect(formatDateShort(d)).toBe('10/12');
    expect(formatDate(d.getTime())).toBe('10/12/2026');
    expect(formatDate(null)).toBe('—');
  });

  it('does not print numeric dates through the he-IL locale', () => {
    const found = [];
    for (const file of walk(SRC)) {
      const rel = relative(ROOT, file);
      if (rel.includes(`components${'/'}admin`)) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const m = line.match(/toLocaleDateString\('he-IL'(\s*\)|,\s*\{[^}]*\})/);
        if (!m) return;
        // A bare call, or options with a 2-digit/numeric month, is a numeric date.
        if (m[1].trim() === ')' || /month:\s*'(2-digit|numeric)'/.test(m[1])) found.push(`${rel}:${i + 1}`);
      });
    }
    expect(found).toEqual([]);
  });
});
