import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// `npm audit fix` raised these packages to releases with the published
// advisories patched. A later lockfile change must not move them back below
// these versions. Only the top-level copy (node_modules/<name>) is checked.
const FLOORS = {
  vite: '7.3.8',
  postcss: '8.5.35',
  undici: '7.30.2',
  ws: '8.23.1',
  'js-yaml': '4.3.3',
  picomatch: '4.0.7',
  flatted: '3.6.1',
  zod: '4.6.7',
  'cross-spawn': '7.1.2',
  wrangler: '4.171.0',
  // Vitest 5 drops the tinypool and old @vitest/mocker copies that carried
  // the remaining test-tool advisories.
  vitest: '5.1.2',
  '@vitest/mocker': '5.1.2',
};

const lock = JSON.parse(readFileSync(fileURLToPath(new URL('../../package-lock.json', import.meta.url)), 'utf8'));
const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'));

function parse(version) {
  return String(version).split('-')[0].split('.').map((n) => Number(n));
}

function atLeast(version, floor) {
  const a = parse(version);
  const b = parse(floor);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

describe('dependency security floors', () => {
  it('compares versions numerically', () => {
    expect(atLeast('7.3.10', '7.3.8')).toBe(true);
    expect(atLeast('7.3.8', '7.3.8')).toBe(true);
    expect(atLeast('7.3.7', '7.3.8')).toBe(false);
    expect(atLeast('8.0.0', '7.30.2')).toBe(true);
  });

  for (const [name, floor] of Object.entries(FLOORS)) {
    it(`${name} stays at or above ${floor}`, () => {
      const entry = lock.packages[`node_modules/${name}`];
      expect(entry, `${name} missing from package-lock.json`).toBeDefined();
      expect(atLeast(entry.version, floor), `${name} ${entry.version} < ${floor}`).toBe(true);
    });
  }

  it('no longer installs tinypool (dropped with Vitest 5)', () => {
    expect(lock.packages['node_modules/tinypool']).toBeUndefined();
  });

  it('keeps the lockfile in step with the firebase range in package.json', () => {
    // The audit fix must not move the runtime SDK: firebase stays on the
    // version package.json names, so the app bundle does not change.
    const wanted = pkg.dependencies.firebase.replace(/^\^/, '');
    expect(lock.packages['node_modules/firebase'].version).toBe(wanted);
  });
});
