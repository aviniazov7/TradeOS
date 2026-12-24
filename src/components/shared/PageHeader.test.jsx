// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { BookOpen } from 'lucide-react';
import PageHeader from './PageHeader';

let el;
let root;
const show = async (props) => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(
      <PageHeader
        icon={BookOpen}
        title="יומן המסחר"
        titleAside={<span data-testid="journal">Main</span>}
        compactMobile
        tabs={{ tabs: [{ id: 'trades', label: 'עסקאות' }, { id: 'calendar', label: 'לוח שנה' }], value: 'trades', onChange: () => {} }}
        actions={<button type="button" data-testid="new">+</button>}
        {...props}
      />,
    );
  });
};
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

// The place of a part between 768 and 1440 pixels: the row that it is in, and its order there.
const place = (node) => Number(/(?:^|\s)md:(?:max-\[90rem\]:)?order-(\d)/.exec(node.className)?.[1] || 0);
const wraps = (node) => {
  const all = [];
  for (let k = node; k && k !== el; k = k.parentElement) all.push(k);
  return all.find((k) => /\bmd:flex-wrap\b/.test(k.className));
};

// The parts lay on top of each other between 768 and about 1,370 pixels: the title on the
// journal, and both on the numbers and on the tabs.
describe('the card of the journal on a tablet', () => {
  it('has the actions beside the title, and the tabs with the numbers under them', async () => {
    await show({ center: <span data-testid="numbers">150</span> });
    const title = el.querySelector('h1').parentElement;
    const journal = el.querySelector('[data-testid="mobile-title-aside"]');
    const actions = el.querySelector('[data-testid="new"]').parentElement;
    const tabs = el.querySelector('.hidden.md\\:block [role="tablist"]').parentElement;
    const numbers = [...el.querySelectorAll('[data-testid="numbers"]')].map((n) => n.parentElement).find((n) => n.classList.contains('md:flex'));
    const end = el.querySelector('span[aria-hidden].basis-full');
    expect([title, journal, actions, end, tabs, numbers].map(place)).toEqual([0, 0, 1, 2, 3, 4]);

    // One flex box holds all of them there, and it can wrap.
    const box = wraps(title);
    for (const part of [journal, actions, end, tabs, numbers]) {
      expect(wraps(part)).toBe(box);
      for (let k = part.parentElement; k !== box; k = k.parentElement) expect(k.className).toMatch(/\bmd:contents\b/);
    }
    // The name of the journal gives up its room first, and never all of it.
    expect(journal.className).toMatch(/\bmd:w-0 md:min-w-24 md:flex-1\b/);
    expect(title.className).toMatch(/\bmd:shrink-0\b/);
  });

  it('does not let a long name of a journal push the title over it', async () => {
    await show({ titleAside: <span>A very long name of a journal</span> });
    expect(el.querySelector('h1').parentElement.className).toMatch(/\bsm:min-w-auto\b/);
  });

  it('puts the period where the numbers are, so the tabs stay in their place', async () => {
    await show({ tabsLead: <button type="button" data-testid="period">הכל</button> });
    const period = [...el.querySelectorAll('[data-testid="period"]')].map((n) => n.parentElement).find((n) => n.classList.contains('md:block'));
    expect(place(period)).toBe(4);
    expect(place(el.querySelector('.hidden.md\\:block [role="tablist"]').parentElement)).toBe(3);
  });

  it('is one row again from 1440 pixels', async () => {
    await show({ center: <span data-testid="numbers">150</span>, tabsLead: <button type="button" data-testid="period">הכל</button> });
    const box = wraps(el.querySelector('h1'));
    expect(box.className).toContain('min-[90rem]:flex-nowrap');
    const moved = [...box.querySelectorAll('*')].filter((n) => /(?:^|\s)md:order-\d/.test(n.getAttribute('class') || ''));
    expect(moved.length).toBeGreaterThanOrEqual(5);
    for (const part of moved) expect(part.className).toMatch(/min-\[90rem\]:(order-none|contents)|md:max-\[90rem\]:block/);
  });
});

it('leaves the other pages as they are', async () => {
  await show({ compactMobile: false, titleAside: null });
  expect(el.innerHTML).not.toContain('90rem');
  expect(el.querySelector('[data-testid="new"]').parentElement.className).toContain('sm:basis-auto');
});
