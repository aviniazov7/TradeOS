import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The bottom bar floats over the page below lg. On a tablet the end of every page
// was under it: the padding of all sides at md took the place of the one at the bottom.
const source = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

describe('the room under a page', () => {
  const main = source('./Layout.jsx').match(/<main className="([^"]+)"/)[1].split(' ');

  it('is there at every width that has the bottom bar', () => {
    expect(source('./MobileNav.jsx')).toContain('className="lg:hidden fixed');
    expect(main).toContain('pb-[calc(env(safe-area-inset-bottom,0px)+10.5rem)]');
    expect(main).toContain('lg:pb-6');
  });

  it('is not taken away by a padding of all sides', () => {
    expect(main.filter((name) => /^([a-z]+:)*(p|py)-/.test(name))).toEqual([]);
    expect(main.filter((name) => /(^|:)pb-/.test(name))).toHaveLength(2);
  });
});
