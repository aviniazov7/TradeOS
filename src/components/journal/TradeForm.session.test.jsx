// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';

// The session auto-detect effect reads the current session inside the state
// update instead of listing form.session as a dependency. It must still fill
// the session from the entry time, and leave a session the user picked alone.

let nextDate = null;
vi.mock('react-datepicker', () => ({
  registerLocale: () => {},
  default: ({ id, onChange }) => (id === 'tt-entry-date'
    ? <button type="button" data-testid="entry-date" onClick={() => onChange(nextDate)}>date</button>
    : null),
}));
vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({
    allStrategies: ['Wyckoff', 'Order Block', 'AMD'],
    addStrategy: () => {},
    removeStrategy: () => {},
  }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: ['15m', '4H'], addTimeframe: () => {}, removeTimeframe: () => {} }),
}));
vi.mock('../../hooks/useUserTriggers', () => ({
  useUserTriggers: () => ({
    allTriggers: ['LPS', 'Spring', 'breakout', 'UTAD', 'LPSY', 'SOS', 'Upthrust', 'BU/LPS', 'UTAD/LPSY short', 'BOS'],
    addTrigger: () => {},
    removeTrigger: () => {},
  }),
}));
vi.mock('../../hooks/useUserTags', () => ({
  useUserTags: () => ({ allTags: [], addTag: () => {}, removeTag: () => {} }),
}));
vi.mock('../../hooks/useUserSetups', () => ({
  useUserSetups: () => ({ allSetups: [], addSetup: () => {}, removeSetup: () => {} }),
}));
vi.mock('../../hooks/useUserSetupTypes', () => ({
  useUserSetupTypes: () => ({ allSetupTypes: [], addSetupType: () => {}, removeSetupType: () => {} }),
}));
vi.mock('../../hooks/useUserMistakes', () => ({
  useUserMistakes: () => ({ allMistakes: [], addMistake: () => {}, removeMistake: () => {} }),
}));
vi.mock('../../hooks/useTradingPlans', () => ({
  useTradingPlans: () => ({ plans: [] }),
}));
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({
    activeJournal: { id: 'j1', assetClass: 'crypto' },
    activeJournalId: 'j1',
  }),
}));
vi.mock('../../services/coingeckoApi', () => ({ searchCoins: vi.fn(async () => []) }));
vi.mock('../../services/coinImageCache', () => ({ cacheImage: vi.fn(), clearCachedImage: vi.fn() }));
vi.mock('../shared/CoinIcon', () => ({ default: () => null }));


function click(el) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function sessionRadio(name) {
  const group = document.querySelector('[role="radiogroup"][aria-label="סשן"]');
  return [...group.querySelectorAll('[role="radio"]')].find((b) => b.textContent === name);
}

function checkedSession() {
  const group = document.querySelector('[role="radiogroup"][aria-label="סשן"]');
  const on = [...group.querySelectorAll('[role="radio"]')].find((b) => b.getAttribute('aria-checked') === 'true');
  return on ? on.textContent : '';
}

function pickEntry(date) {
  nextDate = date;
  click(document.querySelector('[data-testid="entry-date"]'));
}

// Winter: Israel is UTC+2.
const LONDON = new Date(Date.UTC(2026, 0, 15, 8, 0)); // 10:00 Israel
const NEW_YORK = new Date(Date.UTC(2026, 0, 15, 17, 0)); // 19:00 Israel

describe('TradeForm session auto-detect', () => {
  let view;

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { localStorage.clear(); nextDate = null; });
  afterEach(() => {
    if (!view) return;
    act(() => { view.unmount(); });
    view = null;
  });

  function render() {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(<TradeForm isOpen onClose={() => {}} onSave={() => {}} />);
    });
    view = { unmount() { root.unmount(); el.remove(); } };
  }

  it('fills the session from the entry time and follows later changes', () => {
    render();
    expect(checkedSession()).toBe('');
    pickEntry(LONDON);
    expect(checkedSession()).toBe('London');
    pickEntry(NEW_YORK);
    expect(checkedSession()).toBe('New York');
  });

  it('keeps a session the user picked by hand', () => {
    render();
    click(sessionRadio('Asia'));
    pickEntry(LONDON);
    expect(checkedSession()).toBe('Asia');
  });
});
