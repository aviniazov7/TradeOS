// The morning journal's "rules I commit to" list. By default it follows the
// active trading plan (or the built-in defaults, see rulesFromPlan). Once the
// trader edits the list in the journal, the edited list is saved on
// users/{uid}/settings/morningRules and replaces the plan's rules there. The
// plan itself is never changed. "Back to the plan's rules" writes
// `{ rules: null }`, which follows the plan again.
//
// Journal entries keep storing the checked rule texts (`rulesChecked`), so a
// rule is identified by its text. Duplicate texts are not allowed.

export const MORNING_RULES_SETTING = 'morningRules';
export const MAX_CUSTOM_RULES = 12;
export const RULE_LABEL_MAX = 160;

export function cleanRuleLabel(value) {
  if (typeof value !== 'string') return '';
  const label = value.replace(/\s+/g, ' ').trim();
  if (!label || label.length > RULE_LABEL_MAX) return '';
  return label;
}

function cleanList(list, { truncate = false } = {}) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (out.length >= MAX_CUSTOM_RULES) break;
    let text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
    if (truncate && text.length > RULE_LABEL_MAX) text = text.slice(0, RULE_LABEL_MAX).trim();
    const label = cleanRuleLabel(text);
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

// `null`, a missing document, or `rules` that is not an array: follow the plan.
// An array, even an empty one, is the trader's own list.
export function normalizeRulesDoc(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.rules)) {
    return { custom: false, rules: [] };
  }
  return { custom: true, rules: cleanList(data.rules) };
}

// What the journal shows: the saved list when there is one, else the plan's.
export function effectiveRules(doc, fromPlan) {
  const plan = fromPlan || { rules: [], source: 'default', planName: '' };
  if (doc?.custom) return { rules: doc.rules, source: 'custom', planName: '' };
  return { rules: plan.rules, source: plan.source, planName: plan.planName };
}

// The list an edit starts from. A plan's rule longer than the limit is cut.
export function seedRules(rules) {
  return cleanList(rules, { truncate: true });
}

const LABEL_ERROR = `צריך ניסוח עד ${RULE_LABEL_MAX} תווים`;
const DUP_ERROR = 'הכלל כבר ברשימה';
const MISSING_ERROR = 'הכלל לא נמצא';

export function addRule(rules, label) {
  const list = seedRules(rules);
  if (list.length >= MAX_CUSTOM_RULES) return { ok: false, error: `אפשר עד ${MAX_CUSTOM_RULES} כללים` };
  const text = cleanRuleLabel(label);
  if (!text) return { ok: false, error: LABEL_ERROR };
  if (list.includes(text)) return { ok: false, error: DUP_ERROR };
  return { ok: true, changed: true, rules: [...list, text] };
}

export function updateRule(rules, index, label) {
  const list = seedRules(rules);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ok: false, error: MISSING_ERROR };
  const text = cleanRuleLabel(label);
  if (!text) return { ok: false, error: LABEL_ERROR };
  if (list.some((r, i) => i !== index && r === text)) return { ok: false, error: DUP_ERROR };
  if (list[index] === text) return { ok: true, changed: false, rules: list };
  const next = list.slice();
  const from = next[index];
  next[index] = text;
  return { ok: true, changed: true, rules: next, renamed: { from, to: text } };
}

export function removeRule(rules, index) {
  const list = seedRules(rules);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ok: false, error: MISSING_ERROR };
  return { ok: true, changed: true, rules: list.filter((_, i) => i !== index) };
}

// direction -1 moves the rule up (earlier), +1 moves it down.
export function moveRule(rules, index, direction) {
  const list = seedRules(rules);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ok: false, error: MISSING_ERROR };
  const target = index + (direction < 0 ? -1 : 1);
  if (target < 0 || target >= list.length) return { ok: true, changed: false, rules: list };
  const next = list.slice();
  const [row] = next.splice(index, 1);
  next.splice(target, 0, row);
  return { ok: true, changed: true, rules: next };
}

// Today's checks after the list changed: a renamed rule keeps its check, a
// removed one loses it.
export function remapCheckedRules(checked, rules, renamed) {
  const keep = new Set(Array.isArray(rules) ? rules : []);
  const out = [];
  for (const raw of Array.isArray(checked) ? checked : []) {
    const r = renamed && raw === renamed.from ? renamed.to : raw;
    if (typeof r === 'string' && keep.has(r) && !out.includes(r)) out.push(r);
  }
  return out;
}
