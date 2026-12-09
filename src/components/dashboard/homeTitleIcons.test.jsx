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
});
