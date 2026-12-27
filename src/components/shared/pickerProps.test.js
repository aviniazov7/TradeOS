// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PICKER_PROPS, insideScreen } from './pickerProps';

const place = (x, width) => insideScreen.fn({ x, rects: { floating: { width } } }).x;

describe('the window of a date picker', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('stays on the screen of a phone, whichever side its field is on', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    expect(place(-96, 331)).toBe(8);
    expect(place(72, 331)).toBe(51);
    expect(place(181, 77)).toBe(181);
  });

  it('starts at the margin when the screen is narrower than the window', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);
    expect(place(40, 331)).toBe(8);
  });

  it('is as wide as its content, and not stretched over the screen', () => {
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    const rules = [...css.matchAll(/\.react-datepicker-popper \{([^}]*)\}/g)].map((m) => m[1]).join('');
    expect(rules).toContain('width: max-content');
    expect(rules).not.toMatch(/(left|right):/);
  });

  it('is set the same way in every form', () => {
    const files = readdirSync(resolve(cwd(), 'src'), { recursive: true }).map(String)
      .filter((name) => name.endsWith('.jsx') && !name.includes('.test.'));
    let pickers = 0;
    for (const name of files) {
      const tags = readFileSync(resolve(cwd(), 'src', name), 'utf8').match(/<DatePicker\b/g)?.length || 0;
      const shared = readFileSync(resolve(cwd(), 'src', name), 'utf8').match(/\{\.\.\.PICKER_PROPS\}/g)?.length || 0;
      expect(`${name} ${shared}`).toBe(`${name} ${tags}`);
      pickers += tags;
    }
    expect(pickers).toBeGreaterThan(5);
    expect(PICKER_PROPS.portalId).toBe('datepicker-portal');
    // The object, and not its name: a name is known only after some form registers it.
    expect(PICKER_PROPS.locale.code).toBe('he');
  });
});
