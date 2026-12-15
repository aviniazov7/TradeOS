import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sidebar = readFileSync(new URL('./Sidebar.jsx', import.meta.url), 'utf8');
const start = sidebar.indexOf('<m.aside');
const tag = sidebar.slice(start, sidebar.indexOf('\n          >', start) + 1);

describe('menu drawer top edge', () => {
  it('finds the drawer tag', () => {
    expect(start).toBeGreaterThan(-1);
    expect(tag).toContain('fixed right-0');
  });

  it('drops the glass edge ring, whose top line separated it from the header', () => {
    expect(tag).not.toContain('--lg-highlight');
  });

  it('has no top border', () => {
    expect(tag).not.toMatch(/border-t\b/);
  });

  it('keeps the glass fill, blur and drop shadow', () => {
    expect(tag).toContain("background: 'var(--lg-fill-strong)'");
    expect(tag).toContain("backdropFilter: 'var(--lg-blur)'");
    expect(tag).toContain("boxShadow: 'var(--lg-shadow)'");
  });
});
