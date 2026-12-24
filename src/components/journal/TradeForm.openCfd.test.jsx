// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import TradeForm from './TradeForm';

vi.mock('../../hooks/useUserStrategies', () => ({
  useUserStrategies: () => ({ allStrategies: [], addStrategy: () => {}, removeStrategy: () => {} }),
}));
vi.mock('../../hooks/useUserTimeframes', () => ({
  useUserTimeframes: () => ({ allTimeframes: [], addTimeframe: () => {}, removeTimeframe: () => {} }),
}));
vi.mock('../../hooks/useUserTriggers', () => ({
  useUserTriggers: () => ({ allTriggers: [], addTrigger: () => {}, removeTrigger: () => {} }),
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
    activeJournal: { id: 'j-vantage', exchange: 'vantage', assetClass: 'futures_cme' },
    activeJournalId: 'j-vantage',
  }),
}));

async function typeInput(input, value) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    document.getElementById('trade-ticket-form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => { await Promise.resolve(); });
}

describe('Vantage / CFD journal: open trades', () => {
  let view;
  let onSave;

  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0));
    localStorage.clear();
    onSave = vi.fn(async () => true);
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(
        <TradeForm isOpen onClose={() => {}} onSave={onSave} journalAssetClass="futures_cme" />,
      );
    });
    view = {
      async unmount() {
        await act(async () => { root.unmount(); });
        el.remove();
      },
    };
  });

  afterEach(async () => {
    await view?.unmount();
    vi.useRealTimers();
  });

  it('tells the trader an empty exit keeps the trade open', () => {
    const exit = document.getElementById('tt-exit');
    expect(exit).toBeTruthy();
    expect(exit.closest('[id="tt-field-exitPrice"]')?.textContent || document.body.textContent)
      .toContain('ריק = עסקה פתוחה');
    expect(document.body.textContent).not.toContain('סוגר את כל הגודל');
  });

  it('saves a running XAUUSD trade with no exit price and no close date', async () => {
    await typeInput(document.getElementById('tt-entry'), '2650.5');
    await submit();

    expect(document.body.textContent).not.toContain('נא להזין מחיר יציאה');
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.pair).toBe('XAUUSD');
    expect(saved.status).toBe('open');
    expect(saved.exitPrice).toBe(0);
    expect(saved.exits).toBeNull();
    expect(saved.exitDate).toBeNull();
    expect(saved.contract?.kind).toBe('cfd');
  });

  it('drops the auto-filled close date when the exit price is cleared again', async () => {
    await typeInput(document.getElementById('tt-entry'), '2650.5');
    await typeInput(document.getElementById('tt-exit'), '2660');
    expect(document.getElementById('tt-exit-date').value).not.toBe('');

    await typeInput(document.getElementById('tt-exit'), '');
    expect(document.getElementById('tt-exit-date').value).toBe('');

    await submit();
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.status).toBe('open');
    expect(saved.exitDate).toBeNull();
  });

  it('still closes the whole trade when an exit price is typed', async () => {
    await typeInput(document.getElementById('tt-entry'), '2650.5');
    await typeInput(document.getElementById('tt-exit'), '2660');
    await submit();

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.status).toBe('closed');
    expect(saved.exitPrice).toBe(2660);
    expect(saved.exitDate).toBeInstanceOf(Date);
  });
});
