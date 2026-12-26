import { describe, expect, it } from 'vitest';
import { chosenRows, isDay, journalsWith, localDate, yearsIn } from './exportChoice';

const at = (iso) => ({ toDate: () => new Date(iso) });
const DATA = {
  journals: [{ id: 'a', name: 'Main' }, { id: 'b', name: 'Gold' }, { id: 'c', name: 'Empty' }],
  trades: [
    { id: 1, journalId: 'a', entryDate: at('2026-03-01T10:00:00Z') }, { id: 2, journalId: 'b', entryDate: at('2026-05-01T10:00:00Z') },
    { id: 3, journalId: 'b', entryDate: at('2025-05-01T10:00:00Z') }, { id: 4, journalId: 'gone', entryDate: at('2025-06-01T10:00:00Z') },
    { id: 5, entryDate: null }, { id: 6, journalId: 'b', entryDate: 'not a date' }, { id: 11, journalId: 'gone too', entryDate: at('2025-01-01T10:00:00Z') },
  ],
  // A backtest has journals of its own, under another name.
  backtestJournals: [{ id: 'a', name: 'Tests' }],
  backtests: [{ id: 7, backtestJournalId: 'a', date: '2024-02-02' }, { id: 8, backtestJournalId: 'a', createdAt: at('2026-02-02T10:00:00Z') }],
  businessEntries: [{ id: 9, date: '2023-01-01' }],
  tradingPlans: [{ id: 10 }],
};
const ids = (kind, choice) => chosenRows(DATA, kind, choice).map((row) => row.id);

describe('what goes into the exported file', () => {
  it('is everything when nothing was picked, the newest first', () => {
    expect(ids('trades')).toEqual([2, 1, 4, 3, 11, 5, 6]);
    expect(ids('trades', { journals: { trades: [] }, year: null })).toEqual([2, 1, 4, 3, 11, 5, 6]);
    expect(ids('backtests')).toEqual([8, 7]);
    expect(ids('tradingPlans')).toEqual([10]);
    expect(ids('dca')).toEqual([]);
  });

  it('is the picked journals, for each kind apart', () => {
    expect(ids('trades', { journals: { trades: ['b'] } })).toEqual([2, 3, 6]);
    expect(ids('trades', { journals: { trades: ['a', ''] } })).toEqual([1, 5]);
    expect(ids('trades', { journals: { trades: ['deleted'] } })).toEqual([4, 11]);
    expect(ids('backtests', { journals: { trades: ['b'] } })).toEqual([8, 7]);
    expect(ids('backtests', { journals: { backtests: ['a'] } })).toEqual([8, 7]);
  });

  it('is the picked year, of everything that has a date', () => {
    expect(ids('trades', { year: 2025 })).toEqual([4, 3, 11]);
    expect(ids('trades', { year: 2026, journals: { trades: ['b'] } })).toEqual([2]);
    expect(ids('backtests', { year: 2024 })).toEqual([7]);
    expect(ids('businessEntries', { year: 2024 })).toEqual([]);
    expect(ids('tradingPlans', { year: 2024 })).toEqual([10]);
    expect(yearsIn(DATA)).toEqual([2026, 2025, 2024, 2023]);
    expect(yearsIn({})).toEqual([]);
  });

  it('reads a day as that day here, wherever here is', () => {
    expect(localDate('2026-01-01')).toEqual(new Date(2026, 0, 1));
    expect([isDay('2026-01-01'), isDay('2026-01-01T10:00:00Z'), isDay(at('2026-01-01')), isDay(undefined)]).toEqual([true, false, false, false]);
  });

  it('names the journals that have something in them, the fullest first, and the deleted ones as one', () => {
    expect(journalsWith(DATA, 'trades')).toEqual([
      { id: 'b', name: 'Gold', count: 3 }, { id: 'a', name: 'Main', count: 1 }, { id: 'deleted', name: 'יומן שנמחק', count: 2 }, { id: '', name: 'בלי יומן', count: 1 },
    ]);
    expect(journalsWith(DATA, 'backtests')).toEqual([{ id: 'a', name: 'Tests', count: 2 }]);
    expect(journalsWith(DATA, 'tradingPlans')).toEqual([]);
    // Without the list of journals there is nothing to say about them.
    expect(journalsWith({ trades: DATA.trades }, 'trades')).toEqual([]);
  });
});
