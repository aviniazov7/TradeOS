// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';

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

function buttonNamed(text) {
  return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
}

function radio(label) {
  return [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes(label));
}

describe('new trade defaults', () => {
  let view;

  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  beforeEach(() => { localStorage.clear(); });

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

  it('explains the quantity in words that fit under it, on a phone too', () => {
    render();
    const help = () => [...document.querySelectorAll('p.truncate')].find((p) => p.parentElement.querySelector('#tt-qty'));
    // A column of about 155 pixels has room for some thirty small letters. What is longer ends with "…".
    expect(help().textContent).toBe('ריק = לפי הסיכון');
    const input = document.getElementById('tt-qty');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '0.5');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(help().textContent).toBe('כמות ידנית');
  });

  it('does not reuse the previous direction, strategy, or trigger', () => {
    localStorage.setItem('tradeos_tradeForm_last_j1', JSON.stringify({
      strategy: 'Order Block',
      timeframe: '15m',
      trigger: 'Spring',
      instrument: '',
      direction: 'short',
      broker: '',
    }));
    render();
    expect(radio('Long').getAttribute('aria-checked')).toBe('true');
    expect(radio('Short').getAttribute('aria-checked')).toBe('false');
    expect(buttonNamed('בחר...')).toBeTruthy();
    expect(buttonNamed('Order Block')).toBeFalsy();
    expect(buttonNamed('בחר טריגר...')).toBeTruthy();
    expect(buttonNamed('15m')).toBeTruthy();
  });

  it('clears a Wyckoff trigger when the strategy changes to Order Block', () => {
    render();
    click(buttonNamed('בחר...'));
    click(buttonNamed('Wyckoff'));
    click(buttonNamed('בחר טריגר...'));
    expect(buttonNamed('Spring')).toBeTruthy();
    expect(buttonNamed('LPS')).toBeTruthy();
    expect(buttonNamed('UTAD')).toBeTruthy();
    expect(buttonNamed('פריצה')).toBeTruthy();
    expect(buttonNamed('טריגר מותאם')).toBeTruthy();
    expect(buttonNamed('סטאפ מותאם')).toBeFalsy();
    click(buttonNamed('Spring'));
    expect(buttonNamed('Spring')).toBeTruthy();

    click(buttonNamed('Wyckoff'));
    click(buttonNamed('Order Block'));
    expect(buttonNamed('Spring')).toBeFalsy();
    expect(buttonNamed('בחר טריגר...')).toBeTruthy();

    click(buttonNamed('בחר טריגר...'));
    expect(buttonNamed('Spring')).toBeFalsy();
    expect(buttonNamed('LPS')).toBeFalsy();
    expect(buttonNamed('פריצה')).toBeTruthy();
    expect(buttonNamed('BOS')).toBeTruthy();
    expect(document.body.textContent).not.toContain('סטאפ מותאם');
    expect(document.body.textContent).not.toContain('LPS, Spring, פריצה');
  });

  it('keeps your own fields on the ticket and opens the editor from the header', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const field = { id: 'f1', name: 'סשן', type: 'text' };
    act(() => {
      root.render(
        <TradeForm
          isOpen
          onClose={() => {}}
          onSave={() => {}}
          customFieldsReady
          customFields={[field]}
          customFieldsDoc={{ fields: [field], seq: 1 }}
          onSaveCustomFields={() => {}}
        />,
      );
    });
    view = { unmount() { root.unmount(); el.remove(); } };
    expect(buttonNamed('+ שדה משלך')).toBeTruthy();
    expect(document.getElementById('custom-f1')).toBeNull();
    expect(document.body.textContent).not.toContain('למשל: סטאפ (Breakout / Pullback)');
    click(buttonNamed('+ שדה משלך'));
    expect(document.body.textContent).toContain('למשל: סטאפ (Breakout / Pullback)');
    expect(document.getElementById('custom-f1')).toBeTruthy();
    expect(document.querySelector('[aria-label="עריכת סשן"]')).toBeTruthy();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('opens a trade whose mistakes, tags, and exits are not arrays', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const trade = {
      id: 'gold-1',
      pair: 'XAUUSD',
      assetClass: 'futures_cme',
      direction: 'long',
      status: 'closed',
      entryPrice: 2300,
      exitPrice: 2320,
      quantity: 0.1,
      stopLoss: 2290,
      fees: 0,
      contract: { symbol: 'XAUUSD', contracts: 0.1, pointValue: 100, tickSize: 0.01 },
      mistakes: 'early_exit, moved_sl',
      tags: 'gold',
      exits: 'not-a-list',
      tps: null,
    };
    act(() => {
      root.render(<TradeForm isOpen trade={trade} onClose={() => {}} onSave={() => {}} />);
    });
    view = { unmount() { root.unmount(); el.remove(); } };
    expect(document.body.textContent).toContain('יציאה מוקדמת');
    expect(document.body.textContent).toContain('הזזת סטופ לוס');
    expect(document.body.textContent).toContain('gold');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
