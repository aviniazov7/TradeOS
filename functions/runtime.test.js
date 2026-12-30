import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Google closed Node 20 for functions on 30/10/2026: a deploy that asks for it
// is refused. The version is written in two files and they have to agree.

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const pkg = JSON.parse(read('functions/package.json'));
const lock = JSON.parse(read('functions/package-lock.json'));

describe('functions runtime', () => {
  it('asks for the same Node version in both files, and one that still can be deployed', () => {
    const { runtime } = JSON.parse(read('firebase.json')).functions;
    expect(runtime).toBe(`nodejs${pkg.engines.node}`);
    expect(Number(pkg.engines.node)).toBeGreaterThanOrEqual(24);
    expect(lock.packages[''].engines.node).toBe(pkg.engines.node);
  });

  it('caps the instances and keeps none of them warm, so an idle site costs nothing', () => {
    const src = read('functions/index.js');
    expect(src).toMatch(/setGlobalOptions\(\{[^}]*maxInstances: [12]\b/);
    // Comments may name the option, code may not set it.
    expect(src.replace(/\/\/.*$/gm, '')).not.toMatch(/minInstances/);
  });
});
