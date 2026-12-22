import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// The vector version of the logo. No page loads it, but it is the only one.
const KEEP = new Set(['logo.svg']);

function read(path) {
  const abs = join(ROOT, path);
  if (!statSync(abs).isDirectory()) return /\.test\./.test(path) ? '' : readFileSync(abs, 'utf8');
  return readdirSync(abs).map((name) => read(join(path, name))).join('\n');
}

describe('images in public/', () => {
  // Everything in public/ is deployed, so a leftover image keeps its own
  // address on the live site and adds to every deploy.
  it('are all used by the site', () => {
    const code = ['src', 'worker', 'index.html', 'public/manifest.json', 'public/sw.js'].map(read).join('\n');
    const unused = readdirSync(join(ROOT, 'public'))
      .filter((name) => /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(name) && !KEEP.has(name))
      // og-image.png must not count as a use of image.png.
      .filter((name) => !new RegExp(`(?<![\\w-])${name.replaceAll('.', '\\.')}`).test(code));
    expect(unused).toEqual([]);
  });
});
