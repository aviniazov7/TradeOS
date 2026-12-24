import { describe, expect, it } from 'vitest';
import { connectionTab, journalTabs, resolveJournalTab } from './journalTabs';

describe('journal tabs', () => {
  it('gives each kind of journal the connections it can use', () => {
    expect(journalTabs('crypto')).toEqual(['trades', 'exchange', 'analytics', 'calendar']);
    expect(journalTabs('futures_cme')).toEqual(['trades', 'broker', 'analytics', 'calendar']);
    expect(journalTabs('stocks')).toEqual(['trades', 'analytics', 'calendar']);
    // A journal from before asset classes is a crypto one.
    expect(journalTabs(undefined)).toEqual(journalTabs('crypto'));
    expect([connectionTab('crypto'), connectionTab('futures_cme'), connectionTab('stocks')]).toEqual(['exchange', 'broker', '']);
  });

  it('folds the old positions link into the exchange hub', () => {
    expect(resolveJournalTab('positions')).toBe('exchange');
    expect(resolveJournalTab('exchange')).toBe('exchange');
    expect(resolveJournalTab(null)).toBe('trades');
    expect(resolveJournalTab('nope')).toBe('trades');
    expect(resolveJournalTab('week')).toBe('trades');
  });

  it('opens the connection the journal has when the link names another kind', () => {
    expect(resolveJournalTab('exchange', 'futures_cme')).toBe('broker');
    expect(resolveJournalTab('positions', 'futures_cme')).toBe('broker');
    expect(resolveJournalTab('broker', 'futures_cme')).toBe('broker');
    expect(resolveJournalTab('broker', 'crypto')).toBe('exchange');
  });

  it('hides connections in a stock journal', () => {
    expect(resolveJournalTab('exchange', 'stocks')).toBe('trades');
    expect(resolveJournalTab('broker', 'stocks')).toBe('trades');
    expect(resolveJournalTab('calendar', 'stocks')).toBe('calendar');
    expect(resolveJournalTab('analytics', 'stocks')).toBe('analytics');
    expect(resolveJournalTab('week', 'stocks')).toBe('trades');
  });
});
