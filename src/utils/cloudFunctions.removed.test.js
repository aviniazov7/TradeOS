import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// The project is on the free plan of Firebase, where Cloud Functions do not run.
// The folder is gone, and nothing may wait for a function: it would never answer.
// googleSignIn, one of the old ones, also linked an account by an unverified email.

const root = fileURLToPath(new URL('../..', import.meta.url));
const SELF = 'src/utils/cloudFunctions.removed.test.js';
const SOURCE_DIRS = ['src', 'worker', 'public', 'scripts'];
const SOURCE_EXT = /\.(js|mjs|cjs|jsx|html|json)$/;

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (SOURCE_EXT.test(name)) acc.push(path);
  }
  return acc;
}

describe('Cloud Functions', () => {
  it('are not in the repository, and a deploy does not look for them', () => {
    expect(existsSync(join(root, 'functions/package.json'))).toBe(false);
    expect(JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8')).functions).toBeUndefined();
  });

  it('are not called or imported from the site, the Worker or the scripts', () => {
    const hits = SOURCE_DIRS.flatMap((dir) => walk(join(root, dir)))
      .filter((file) => relative(root, file) !== SELF)
      .filter((file) => /\bgoogleSignIn\b|cloudfunctions\.net|firebase\/functions|['"](?:\.\.\/)+functions\//.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file));
    expect(hits).toEqual([]);
  });

  it('the script that needs the Admin SDK has its own copy of it', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'scripts/admin-sdk/package.json'), 'utf8'));
    expect(pkg.dependencies['firebase-admin']).toBeTruthy();
    expect(readFileSync(join(root, 'scripts/scan-plaintext-exchange-keys.mjs'), 'utf8')).toContain("new URL('./admin-sdk/', import.meta.url)");
    expect(readFileSync(join(root, '.github/workflows/scan-exchange-keys.yml'), 'utf8')).toContain('npm ci --prefix scripts/admin-sdk');
  });
});
