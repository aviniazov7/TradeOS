import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from './constants';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

// The newest released heading, skipping "## Unreleased".
function newestChangelogVersion(text) {
  const match = text.match(/^## (\d+\.\d+\.\d+) - \d{4}-\d{2}-\d{2}$/m);
  return match ? match[1] : null;
}

describe('release version', () => {
  it('APP_VERSION is a plain semver number', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('matches the newest CHANGELOG release heading', () => {
    expect(newestChangelogVersion(read('CHANGELOG.md'))).toBe(APP_VERSION);
  });

  it('is the version README and CLAUDE.md call current', () => {
    expect(read('README.md')).toContain(`(currently \`${APP_VERSION}\`)`);
    expect(read('CLAUDE.md')).toContain(`currently \`${APP_VERSION}\``);
  });

  it('reads the heading format the changelog uses', () => {
    expect(newestChangelogVersion('## Unreleased\n\nNone.\n\n## 9.8.7 - 2026-01-02\n')).toBe('9.8.7');
    expect(newestChangelogVersion('## Unreleased\n')).toBeNull();
  });
});
