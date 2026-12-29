// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QuickLinks } from './HomeSections';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

describe('home shortcuts (Apple style)', () => {
  it('shows each shortcut as a title and a chevron, with no decorative icon', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(
      <MemoryRouter>
        <QuickLinks backtests={[]} backtestStats={null} plans={[]} activePlans={[]} dcaPlans={[]} todayMorning={null} todayEvening={null} />
      </MemoryRouter>,
    ));
    const cards = host.querySelectorAll('.quick-card');
    expect(cards).toHaveLength(5);
    expect(host.querySelector('.quick-card__icon')).toBeNull();
    for (const card of cards) {
      expect(card.querySelectorAll('svg')).toHaveLength(1);
      expect(card.querySelector('svg').getAttribute('class')).toContain('quick-card__arrow');
    }
    expect(host.textContent).toContain('בקטסטים');
  });

  it('says one plan in words', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const show = (plans, active, dca) => {
      act(() => root.render(
        <MemoryRouter>
          <QuickLinks backtests={[]} backtestStats={null} plans={plans} activePlans={active} dcaPlans={dca} todayMorning={null} todayEvening={null} />
        </MemoryRouter>,
      ));
      return host.textContent;
    };
    expect(show([{}], [{}], [{}])).toContain('תוכנית אחת, פעילה');
    expect(host.textContent).not.toMatch(/(^|\D)1 (פעילות|תוכניות)/);
    expect(show([{}], [], [])).toContain('תוכנית אחת, לא פעילה');
    expect(show([{}, {}], [{}], [{}, {}])).toContain('אחת פעילה מתוך 2');
    expect(host.textContent).toContain('2 תוכניות');
    expect(show([{}, {}, {}], [{}, {}], [])).toContain('2 פעילות מתוך 3');
  });
});
