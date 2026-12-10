import { describe, expect, it } from 'vitest';
import {
  MAX_CUSTOM_RULES, RULE_LABEL_MAX, addRule, cleanRuleLabel, effectiveRules, moveRule,
  normalizeRulesDoc, remapCheckedRules, removeRule, seedRules, updateRule,
} from './morningRules';

const PLAN = { rules: ['Stop before entry', 'Max daily loss 2%'], source: 'plan', planName: 'Swing' };

describe('normalizeRulesDoc', () => {
  it('follows the plan when there is no saved list', () => {
    expect(normalizeRulesDoc(null)).toEqual({ custom: false, rules: [] });
    expect(normalizeRulesDoc({ rules: null })).toEqual({ custom: false, rules: [] });
    expect(normalizeRulesDoc({ other: 1 })).toEqual({ custom: false, rules: [] });
  });

  it('keeps an empty saved list as the trader\'s choice', () => {
    expect(normalizeRulesDoc({ rules: [] })).toEqual({ custom: true, rules: [] });
  });

  it('cleans, dedupes and caps a saved list', () => {
    const many = Array.from({ length: MAX_CUSTOM_RULES + 5 }, (_, i) => `rule ${i}`);
    expect(normalizeRulesDoc({ rules: many }).rules).toHaveLength(MAX_CUSTOM_RULES);
    expect(normalizeRulesDoc({ rules: ['  a   b ', 'a b', 7, '', 'x'.repeat(RULE_LABEL_MAX + 1)] }).rules).toEqual(['a b']);
  });
});

describe('effectiveRules', () => {
  it('uses the plan, then the saved list', () => {
    expect(effectiveRules(null, PLAN)).toEqual(PLAN);
    expect(effectiveRules({ custom: false, rules: [] }, PLAN)).toEqual(PLAN);
    expect(effectiveRules({ custom: true, rules: ['Mine'] }, PLAN)).toEqual({ rules: ['Mine'], source: 'custom', planName: '' });
  });
});

describe('rule edits', () => {
  it('adds, rejecting empty, too long and duplicate text', () => {
    expect(addRule(PLAN.rules, '  New rule ')).toEqual({ ok: true, changed: true, rules: [...PLAN.rules, 'New rule'] });
    expect(addRule(PLAN.rules, '   ').ok).toBe(false);
    expect(addRule(PLAN.rules, 'x'.repeat(RULE_LABEL_MAX + 1)).ok).toBe(false);
    expect(addRule(PLAN.rules, 'Stop before entry')).toEqual({ ok: false, error: 'הכלל כבר ברשימה' });
    const full = Array.from({ length: MAX_CUSTOM_RULES }, (_, i) => `r${i}`);
    expect(addRule(full, 'one more').ok).toBe(false);
  });

  it('renames and reports the old and new text', () => {
    expect(updateRule(PLAN.rules, 0, 'Stop set first')).toEqual({
      ok: true, changed: true, rules: ['Stop set first', 'Max daily loss 2%'], renamed: { from: 'Stop before entry', to: 'Stop set first' },
    });
    expect(updateRule(PLAN.rules, 0, 'Stop before entry').changed).toBe(false);
    expect(updateRule(PLAN.rules, 0, 'Max daily loss 2%').ok).toBe(false);
    expect(updateRule(PLAN.rules, 5, 'x').ok).toBe(false);
    expect(updateRule(PLAN.rules, 0, '').ok).toBe(false);
  });

  it('removes and moves', () => {
    expect(removeRule(PLAN.rules, 0).rules).toEqual(['Max daily loss 2%']);
    expect(removeRule(PLAN.rules, 9).ok).toBe(false);
    expect(moveRule(PLAN.rules, 1, -1).rules).toEqual(['Max daily loss 2%', 'Stop before entry']);
    expect(moveRule(PLAN.rules, 0, -1)).toEqual({ ok: true, changed: false, rules: PLAN.rules });
    expect(moveRule(PLAN.rules, 1, 1).changed).toBe(false);
  });

  it('seeds from a plan rule that is too long by cutting it', () => {
    const long = 'y'.repeat(RULE_LABEL_MAX + 20);
    const [seeded] = seedRules([long]);
    expect(seeded).toHaveLength(RULE_LABEL_MAX);
    expect(cleanRuleLabel(seeded)).toBe(seeded);
  });
});

describe('remapCheckedRules', () => {
  it('keeps a renamed check and drops a removed one', () => {
    expect(remapCheckedRules(['A', 'B', 'C'], ['A2', 'C'], { from: 'A', to: 'A2' })).toEqual(['A2', 'C']);
    expect(remapCheckedRules(['A', 'A', 5], ['A'])).toEqual(['A']);
    expect(remapCheckedRules(null, ['A'])).toEqual([]);
  });
});
