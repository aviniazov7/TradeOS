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

const phone = css.match(/@media \(max-width: 680px\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';

describe('the top of the home page on a phone', () => {
  it('is one short row, without what the bottom bar and the exchange row already have', () => {
    const hidden = phone.match(/([^{}]*)\{ display: none; \}/)[1];
    for (const part of ['.masthead__actions .btn--primary', '.masthead__actions .btn__label', '.masthead__sub', '.eyebrow__sync']) {
      expect(hidden).toContain(`.home-dash ${part}`);
    }
    expect(phone).not.toMatch(/\.masthead \{ flex-direction: column/);
    expect(phone).toMatch(/\.masthead h1 \{ margin: 0; font-size: 20px; \}/);
    // The bar does have a new trade.
    expect(readFileSync('src/components/layout/MobileNav.jsx', 'utf8')).toContain('to="/journal?new=1"');
  });

  it('leaves the eye a full tap area', () => {
    expect(phone).toMatch(/\.masthead__actions \.btn--secondary \{ width: 44px;/);
    expect(css).toMatch(/\.masthead__actions \.btn \{ height: 44px; min-height: 44px; \}/);
  });

  it('takes the same room while the page loads', () => {
    expect(phone).toMatch(/\.masthead-pending \{ height: 44px; \}/);
    expect(readFileSync('src/components/dashboard/DashboardSkeleton.jsx', 'utf8')).toContain('className="masthead-pending"');
  });
});

describe('the space between the parts of the home page', () => {
  it('comes from the page alone, so it is the same everywhere', () => {
    for (const file of ['HomeExchangeRow', 'HomeNextStep']) {
      const cards = readFileSync(`src/components/dashboard/${file}.jsx`, 'utf8').match(/<Card [^>]*>/g);
      expect(cards.length).toBeGreaterThan(0);
      for (const card of cards) expect(card).not.toMatch(/\bm[bty]-/);
    }
  });
});

describe('home hero period tabs on a phone', () => {
  it('keeps the tabs beside the total instead of on their own row', () => {
    expect(phone).not.toBe('');
    expect(phone).toMatch(/\.hero__head \{ flex-wrap: nowrap;/);
    expect(phone).not.toMatch(/\.hero__head \{ flex-direction: column/);
    expect(phone).not.toMatch(/\.tabs \{ width: 100%; \}/);
    expect(phone).toMatch(/\.hero__head \.tabs \{ flex: 0 0 auto; \}/);
  });

  it('stacks them again only on very narrow phones', () => {
    expect(css).toMatch(/@media \(max-width: 340px\)[\s\S]*?\.hero__head \{ flex-direction: column;/);
  });
});
