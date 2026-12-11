import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const header = readFileSync(new URL('./Header.jsx', import.meta.url), 'utf8');
const tag = header.slice(header.indexOf('<header'), header.indexOf('>', header.indexOf('<header')) + 1);

describe('top header edge', () => {
  it('has no bottom border line under the header', () => {
    expect(tag).not.toMatch(/border-b\b/);
    expect(tag).not.toMatch(/border-border-primary/);
  });

  it('drops the glass edge ring, which drew a faint line at the bottom', () => {
    expect(tag).not.toContain('--lg-highlight');
  });

  it('keeps the glass fill and blur', () => {
    expect(tag).toContain("background: 'var(--lg-fill-strong)'");
    expect(tag).toContain("backdropFilter: 'var(--lg-blur)'");
  });
});
