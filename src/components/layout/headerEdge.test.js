import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const header = readFileSync(new URL('./Header.jsx', import.meta.url), 'utf8');
const tag = header.slice(header.indexOf('<header'), header.indexOf('>', header.indexOf('<header')) + 1);
const glassAt = header.lastIndexOf('<div', header.indexOf('data-testid="header-glass"'));
const glass = header.slice(glassAt, header.indexOf('/>', glassAt) + 2);

describe('top header edge', () => {
  it('has no bottom border line under the header', () => {
    for (const part of [tag, glass]) {
      expect(part).not.toMatch(/border-b\b/);
      expect(part).not.toMatch(/border-border-primary/);
    }
  });

  it('drops the glass edge ring, which drew a faint line at the bottom', () => {
    expect(tag + glass).not.toContain('--lg-highlight');
  });

  it('keeps the glass fill and blur, on a layer behind the content', () => {
    expect(glass).toContain("background: 'var(--lg-fill-strong)'");
    expect(glass).toContain("backdropFilter: 'var(--lg-blur)'");
    // Around the content, the blur made the moving prices flicker on an iPhone.
    expect(tag).not.toContain('backdropFilter');
  });
});
