// Trade fields the journal treats as lists. API and MCP clients have stored
// some of them as a string (mistakes in particular). Readers must not call
// array methods on that value.

/**
 * A list of strings. An array keeps its string items. A string is one item,
 * or several when it contains commas or newlines. Null, a missing value, and
 * anything else become []. Items are trimmed, empties dropped, duplicates
 * removed. Order is kept.
 */
export function asStringList(value) {
  const source = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[\n,]/) : null);
  if (!source) return [];
  const out = [];
  const seen = new Set();
  for (const item of source) {
    if (typeof item !== 'string') continue;
    const text = item.trim().replace(/\s+/g, ' ');
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

/** An array as-is. A string, null, or any other value becomes []. */
export function asList(value) {
  return Array.isArray(value) ? value : [];
}
