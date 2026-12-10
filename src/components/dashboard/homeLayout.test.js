import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/components/dashboard/home.css', 'utf8');

// The first top-level `.home-dash { ... }` block.
function homeDashBlock(text) {
  const match = text.match(/^\.home-dash\s*\{([^}]*)\}/m);
  return match ? match[1] : '';
}

describe('home layout width', () => {
  it('fills the content area instead of a narrow centred column', () => {
    const block = homeDashBlock(css);
    expect(block).not.toBe('');
    expect(block).not.toMatch(/max-width/);
    expect(block).not.toMatch(/margin-inline:\s*auto/);
    expect(block).toMatch(/width:\s*100%/);
  });

  it('adds a fourth journal column only on very wide screens', () => {
    expect(css).toMatch(/@media \(min-width: 1680px\)\s*\{\s*\.home-dash \.journal-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
    // The narrower breakpoints still step down to 2 and 1 columns.
    expect(css).toMatch(/@media \(max-width: 1080px\)[\s\S]*?\.journal-grid \{ grid-template-columns: repeat\(2/);
    expect(css).toMatch(/@media \(max-width: 680px\)[\s\S]*?\.journal-grid \{ grid-template-columns: minmax\(0, 1fr\)/);
  });
});
