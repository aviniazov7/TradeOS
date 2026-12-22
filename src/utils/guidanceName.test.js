import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  GUIDANCE_CHAT_WELCOME,
  GUIDANCE_COACH_IDENTITY,
  GUIDANCE_COUPON_DESCRIPTION,
  GUIDANCE_FEATURE_NAME,
  GUIDANCE_WYCKOFF_IDENTITY,
} from './guidanceName';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// The old feature name, and the marketing phrase that used it.
// Split so this test file is not itself a hit for the scan below.
const OLD_FEATURE = ['מצב', 'מנטור'].join(' ');
const OLD_WORD = ['מנ', 'טור'].join('');

const ALLOW_OLD_WORD = new Set([
  'docs/redesign/00-master-plan.md',
  'CHANGELOG.md',
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(abs, out);
    else if (/\.(js|jsx|html|md|json|xml|txt)$/.test(name)) out.push(abs);
  }
  return out;
}

describe('guidance display name', () => {
  it('is the single professional name', () => {
    expect(GUIDANCE_FEATURE_NAME).toBe('ליווי מקצועי');
    for (const text of [
      GUIDANCE_COUPON_DESCRIPTION,
      GUIDANCE_CHAT_WELCOME,
      GUIDANCE_WYCKOFF_IDENTITY,
      GUIDANCE_COACH_IDENTITY,
    ]) {
      expect(text).toContain(GUIDANCE_FEATURE_NAME);
      expect(text).not.toContain(OLD_WORD);
      expect(text).not.toContain(OLD_FEATURE);
    }
  });

  it('is what the chat and the worker render', () => {
    const worker = readFileSync(join(ROOT, 'worker/index.js'), 'utf8');
    const chat = readFileSync(join(ROOT, 'src/components/market/AIChat.jsx'), 'utf8');
    expect(worker).toContain('GUIDANCE_WYCKOFF_IDENTITY');
    expect(worker).toContain('GUIDANCE_COACH_IDENTITY');
    expect(worker).toContain('GUIDANCE_COUPON_DESCRIPTION');
    expect(chat).toContain('GUIDANCE_CHAT_WELCOME');
    for (const rel of [
      'src/components/journal/TradeJournal.jsx',
      'src/components/journal/AICoachPanel.jsx',
      'src/components/journal/JournalSettingsModal.jsx',
    ]) {
      const source = readFileSync(join(ROOT, rel), 'utf8');
      expect(source).toContain('GUIDANCE_FEATURE_NAME');
    }
  });

  it('does not leave the old name in product copy', () => {
    const hits = [];
    for (const abs of walk(ROOT)) {
      const rel = relative(ROOT, abs).replaceAll('\\', '/');
      if (rel === 'src/utils/guidanceName.test.js') continue;
      if (ALLOW_OLD_WORD.has(rel)) continue;
      const text = readFileSync(abs, 'utf8');
      if (text.includes(OLD_WORD) || text.includes(OLD_FEATURE) || /mentor mode|mentoring/i.test(text)) {
        hits.push(rel);
      }
    }
    expect(hits).toEqual([]);
  });
});
