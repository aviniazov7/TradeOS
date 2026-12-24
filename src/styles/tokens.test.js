import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('design tokens', () => {
  const tokens = read('./tokens.css');
  const index = read('../index.css');
  const app = read('../App.jsx');
  const main = read('../main.jsx');

  it('keeps the old --color-* names pointed at the semantic tokens', () => {
    expect(tokens).toMatch(/--color-bg-primary:\s*var\(--bg-canvas\)/);
    expect(tokens).toMatch(/--color-text-primary:\s*var\(--text-primary\)/);
    expect(tokens).toMatch(/--color-profit:\s*var\(--status-profit\)/);
    expect(tokens).toMatch(/--color-accent-primary:\s*var\(--accent\)/);
    expect(tokens).toMatch(/--accent-gradient:\s*var\(--gradient-accent\)/);
  });

  it('defines a dark default and a .light theme', () => {
    expect(tokens).toMatch(/:root,\s*\[data-theme="dark"\]/);
    expect(tokens).toMatch(/\[data-theme="light"\],\s*\.light/);
    expect(tokens).toMatch(/--bg-canvas:\s*var\(--p-black\)/);
    expect(tokens).toMatch(/--bg-canvas:\s*var\(--p-apple-parchment\)/);
  });

  it('does not pin the light theme back to the old hex palette', () => {
    const light = index.slice(index.indexOf('/* Light Theme */'));
    expect(light).not.toMatch(/--color-bg-primary:\s*#/);
    expect(light).not.toMatch(/--color-profit:\s*#/);
    expect(index).toMatch(/--color-bg-primary:\s*var\(--bg-canvas\)/);
  });

  it('self-hosts Heebo, including the 800 weight the home titles use', () => {
    expect(main).toMatch(/@fontsource\/heebo\/hebrew-800\.css/);
    expect(main).toMatch(/@fontsource\/heebo\/latin-800\.css/);
    expect(main).not.toMatch(/fonts\.googleapis/);
  });

  it('uses the Apple palette and system font, with Heebo kept as the fallback', () => {
    const light = tokens.slice(tokens.indexOf('[data-theme="light"],'));
    expect(tokens).toMatch(/--p-apple-blue:\s*#0066cc/);
    expect(tokens).toMatch(/--p-apple-ink:\s*#1d1d1f/);
    expect(tokens).toMatch(/--p-apple-parchment:\s*#f5f5f7/);
    expect(light).toMatch(/--accent:\s*var\(--p-apple-blue\)/);
    expect(light).toMatch(/--text-primary:\s*var\(--p-apple-ink\)/);
    expect(light).toMatch(/--bg-surface-1:\s*var\(--p-white\)/);
    for (const css of [tokens, index]) {
      const stack = css.match(/--font-sans:\s*([^;]+);/)[1];
      expect(stack.trim().startsWith('-apple-system')).toBe(true);
      expect(stack).toContain('"Heebo"');
    }
    // No decorative gradients: accent fills and gradient text are one solid blue.
    expect(tokens).toMatch(/--gradient-accent:\s*linear-gradient\(var\(--p-apple-blue-focus\), var\(--p-apple-blue-focus\)\)/);
    expect(index).toMatch(/\.text-gradient \{[^}]*background: var\(--gradient-text\)/);
  });

  it('keeps three corner sizes and maps Tailwind rounded-* onto them', () => {
    expect(tokens).toMatch(/--radius-xs:\s*8px/);
    expect(tokens).toMatch(/--radius-control:\s*12px/);
    expect(tokens).toMatch(/--radius-card:\s*20px/);
    const theme = index.slice(index.indexOf('@theme {'), index.indexOf('}', index.indexOf('@theme {')));
    expect(theme).toMatch(/--radius-lg:\s*var\(--radius-control\)/);
    expect(theme).toMatch(/--radius-xl:\s*var\(--radius-control\)/);
    expect(theme).toMatch(/--radius-2xl:\s*var\(--radius-card\)/);
    expect(index).not.toMatch(/border-radius:\s*0\.875rem/);
  });

  it('defines Liquid Glass for both themes and uses it for the floating layer', () => {
    const light = tokens.slice(tokens.indexOf('[data-theme="light"],'));
    for (const block of [tokens, light]) {
      for (const name of ['--lg-fill', '--lg-fill-strong', '--lg-edge', '--lg-blur', '--lg-highlight', '--lg-shadow', '--nav-fill', '--nav-shadow']) {
        expect(block).toContain(`${name}:`);
      }
    }
    expect(index).toMatch(/--glass-bg:\s*var\(--lg-fill-strong\)/);
    expect(index).toMatch(/\[class\*="bg-bg-overlay"\] \{[^}]*backdrop-filter: var\(--lg-blur\)/);
    const header = read('../components/layout/Header.jsx');
    const nav = read('../components/layout/MobileNav.jsx');
    expect(header).toContain("backdropFilter: 'var(--lg-blur)'");
    // The bottom bar is glass with a tint of its own, because it has no edge to show it.
    expect(nav).toContain("background: 'var(--nav-fill)'");
    expect(nav).toContain("backdropFilter: 'var(--lg-blur)'");
  });

  it('keeps menus and dropdowns nearly solid in both themes', () => {
    const dark = tokens.slice(tokens.indexOf(':root,\n[data-theme="dark"]'), tokens.indexOf('[data-theme="light"],'));
    const light = tokens.slice(tokens.indexOf('[data-theme="light"],'));
    for (const block of [dark, light]) {
      const m = block.match(/--bg-overlay:\s*rgba\([^)]*,\s*([\d.]+)\)/);
      expect(m).not.toBeNull();
      expect(Number(m[1])).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('keeps dark cards black glass, not solid gray', () => {
    const dark = tokens.slice(tokens.indexOf(':root,\n[data-theme="dark"]'), tokens.indexOf('[data-theme="light"],'));
    expect(dark).toMatch(/--bg-surface-1:\s*rgba\(255, 255, 255, 0\.03\)/);
    expect(dark).toContain('--card-sheen: linear-gradient(');
    expect(index).toMatch(/background-image: var\(--card-sheen\)/);
  });

  it('keeps dark borders soft', () => {
    const dark = tokens.slice(tokens.indexOf(':root,\n[data-theme="dark"]'), tokens.indexOf('[data-theme="light"],'));
    expect(dark).toMatch(/--border-hairline:\s*rgba\(255, 255, 255, 0\.06\)/);
    expect(dark).not.toMatch(/--elev-1:[^;]*inset 0 0 0 1px/);
    // Off switches use their own gray, not the faint hairline.
    expect(dark).toMatch(/--switch-off:\s*rgba\(120, 120, 128, 0\.36\)/);
    expect(index).toMatch(/\.rounded-full\.bg-border-primary \{\s*background-color: var\(--switch-off\)/);
  });

  it('does not mount the design-system launcher as an app route', () => {
    expect(app).not.toMatch(/design-system/);
    expect(app).not.toMatch(/prototypes\/home/);
  });
});
