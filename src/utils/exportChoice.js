// What the user picked for the Excel file from the profile: whole kinds of data,
// for the trades and the backtests also the journals, and one year.

import { toDate } from './period';

// The kinds that have a date, by the date their own page shows.
const dayOrCreated = (row) => row.date || row.createdAt;
const DATE = {
  trades: (row) => row.entryDate,
  backtests: dayOrCreated,
  morningJournals: dayOrCreated,
  eveningJournals: dayOrCreated,
  businessEntries: dayOrCreated,
  notebookEntries: (row) => row.date || row.updatedAt,
};

// The kinds that are kept in journals: where a row says which one, and where
// the journals themselves are. A backtest has journals of its own.
const JOURNAL = {
  trades: { key: 'journalId', list: 'journals' },
  backtests: { key: 'backtestJournalId', list: 'backtestJournals' },
};
/** The lists of journals that have to be loaded with their rows. */
export const JOURNAL_LISTS = Object.fromEntries(Object.entries(JOURNAL).map(([kind, { list }]) => [kind, list]));

const DELETED = 'deleted';

/** The journal of a row: its id, '' for none, or one id for all the journals that are gone. */
export function journalOf(data, kind, row) {
  const { key, list } = JOURNAL[kind] || {};
  const id = row[key] || '';
  return !id || data[list]?.some((journal) => journal.id === id) ? id : DELETED;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isDay = (value) => DAY.test(value);

/** "2026-12-26" is that day here. `new Date` reads it as midnight in London. */
export function localDate(value) {
  const day = DAY.exec(value);
  return day ? new Date(day[1], day[2] - 1, day[3]) : toDate(value);
}

/** When a row is from, or null. */
function dateOf(kind, row) {
  const value = DATE[kind]?.(row);
  const date = value ? localDate(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** The journals that hold rows of this kind, the fullest first, and last the rows of no journal: [{ id, name, count }]. */
export function journalsWith(data, kind) {
  const list = data[JOURNAL[kind]?.list];
  if (!list) return [];
  const names = new Map(list.map((journal) => [journal.id, journal.name]));
  const counts = new Map();
  for (const id of (data[kind] || []).map((row) => journalOf(data, kind, row))) counts.set(id, (counts.get(id) || 0) + 1);
  const none = { '': 'בלי יומן', [DELETED]: 'יומן שנמחק' };
  return [...counts].map(([id, count]) => ({ id, count, name: none[id] || names.get(id) || 'יומן' }))
    .sort((a, b) => (a.id in none) - (b.id in none) || b.count - a.count);
}

/** The years the user has something from, the newest first. */
export function yearsIn(data) {
  const years = new Set(Object.keys(DATE).flatMap((kind) => (data[kind] || []).map((row) => dateOf(kind, row)?.getFullYear())));
  years.delete(undefined);
  return [...years].sort((a, b) => b - a);
}

/**
 * The rows of one kind that go into the file, the newest first.
 * @param journals { trades: [ids], … }. No list, or an empty one, is every journal.
 * @param year one year, or nothing for all of them. What has no date is not left out.
 */
export function chosenRows(data, kind, { journals = {}, year = null } = {}) {
  const rows = data[kind] || [];
  if (!DATE[kind]) return rows;
  const only = journals[kind]?.length ? new Set(journals[kind]) : null;
  return rows
    .filter((row) => !only || only.has(journalOf(data, kind, row)))
    .map((row) => ({ row, date: dateOf(kind, row) }))
    .filter(({ date }) => !year || date?.getFullYear() === year)
    .sort((a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity) || 0)
    .map(({ row }) => row);
}
