import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// One name per metric across the app, the same as the journal stats screen:
// "מקדם רווח" (profit factor), "ירידה מקסימלית" (max drawdown) and
// "אחוז הצלחה" (win rate). "דראודאון" stays only on the prop-firm screens,
// where it is the rule's official name. AI prompts in the worker may still
// name the metrics in English for the model; that is not user-facing copy.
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

// Code lines only: drop // and /* */ comments, so notes about the metrics
// in English do not count.
function codeLines(text) {
  const out = [];
  let block = false;
  text.split('\n').forEach((raw, i) => {
    let line = raw;
    if (block) {
      const end = line.indexOf('*/');
      if (end === -1) return;
      block = false;
      line = line.slice(end + 2);
    }
    line = line.replace(/\{\/\*.*?\*\/\}/g, '').replace(/\/\*.*?\*\//g, '');
    const open = line.indexOf('/*');
    if (open !== -1) { block = true; line = line.slice(0, open); }
    if (/^\s*(\/\/|\*)/.test(line)) return;
    out.push({ n: i + 1, line: line.replace(/(^|[^:"'\\])\/\/\s.*$/, '$1') });
  });
  return out;
}

function hits(pattern, allow = () => false) {
  const found = [];
  for (const file of walk(SRC)) {
    const rel = relative(ROOT, file);
    if (allow(rel)) continue;
    for (const { n, line } of codeLines(readFileSync(file, 'utf8'))) {
      if (pattern.test(line)) found.push(`${rel}:${n}`);
    }
  }
  return found;
}

describe('metric names in the app', () => {
  it('calls profit factor "מקדם רווח" everywhere', () => {
    expect(hits(/פקטור רווח|Profit Factor/)).toEqual([]);
  });

  it('calls win rate "אחוז הצלחה", not "Win Rate"', () => {
    expect(hits(/Win Rate/)).toEqual([]);
  });

  it('keeps "דראודאון" for the prop-firm rule only', () => {
    expect(hits(/דראודאון/, (rel) => rel.includes(`components${'/'}propfirm`))).toEqual([]);
  });

  it('names win rate in Hebrew in the daily summary notification', () => {
    const worker = readFileSync(join(ROOT, 'worker', 'index.js'), 'utf8');
    expect(worker).toContain('· אחוז הצלחה: ‏${wr}%');
    expect(worker).not.toContain('· Win Rate: ‏${wr}%');
  });
});

describe('screen and feature names in the app', () => {
  it('calls the per-symbol tables "לפי נכס", not "לפי זוג"', () => {
    // Journals hold gold and indices too, not only currency pairs.
    expect(hits(/לפי זוג/)).toEqual([]);
  });

  it('names drawdown "ירידה מקסימלית" in the Calmar row too', () => {
    expect(hits(/תשואה\/נפילה/)).toEqual([]);
    const tab = readFileSync(join(SRC, 'components', 'journal', 'JournalAnalyticsTab.jsx'), 'utf8');
    expect(tab).toContain("label: 'תשואה/ירידה מקסימלית'");
  });

  it('calls the journal calendar tab "לוח שנה", not a second "יומן"', () => {
    const journal = readFileSync(join(SRC, 'components', 'journal', 'TradeJournal.jsx'), 'utf8');
    expect(journal.match(/calendar: 'לוח שנה'/g)).toHaveLength(2);
    expect(journal).not.toMatch(/calendar: 'יומן/);
  });

  it('names the AI assistant TradeAI, not "AI Coach", in user-facing copy', () => {
    expect(hits(/AI Coach/)).toEqual([]);
  });

  it('does not promise that every exchange trade lands in the journal by itself', () => {
    // Connecting imports recent trades once; new ones are proposed for approval.
    expect(hits(/ייכנסו ליומן לבד|ייובאו אוטומטית/)).toEqual([]);
  });
});
