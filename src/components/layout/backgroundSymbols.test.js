import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const path = (rel) => fileURLToPath(new URL(rel, import.meta.url));

describe('page background', () => {
  it('has no decorative symbols behind the content', () => {
    expect(readFileSync(path('./Layout.jsx'), 'utf8')).not.toMatch(/BackgroundIcons/);
    expect(existsSync(path('../shared/BackgroundIcons.jsx'))).toBe(false);
  });
});
