import { describe, expect, it } from 'vitest';
import { newEntryId, readLog, storedEntry } from './log';

const entry = (over = {}) => ({
  id: 'q1', at: 1000, q: 'איפה אני מפסיד?', a: 'בנכס XAUUSD: נטו -$20.', by: 'ai', why: '', names: ['XAUUSD'],
  table: { head: ['איפה', 'נטו'], rows: [[{ text: 'XAUUSD', note: 'נכס' }, { text: '-$20', tone: 'loss' }]] },
  basis: ['12 עסקאות סגורות'], caveats: ['מדגם קטן'], ...over,
});

// Firestore refuses a list inside a list, at any depth.
const listInList = (value) => (Array.isArray(value)
  ? value.some((item) => Array.isArray(item) || listInList(item))
  : !!value && typeof value === 'object' && Object.values(value).some(listInList));

describe('the question log', () => {
  it('reads back what it stores', () => {
    const stored = storedEntry(entry());
    expect(stored.id).toBeUndefined();
    expect(listInList(stored)).toBe(false);
    expect(listInList({ table: entry().table })).toBe(true);
    expect(Object.values(stored)).not.toContain(undefined);
    expect(readLog({ entries: { q1: stored } })).toEqual([entry()]);
  });

  it('keeps an answer that has no table', () => {
    expect(readLog({ entries: { q1: storedEntry(entry({ table: null })) } })).toEqual([entry({ table: null })]);
  });

  it('gives the newest question first', () => {
    const entries = { a: storedEntry(entry({ at: 1 })), b: storedEntry(entry({ at: 3 })), c: storedEntry(entry({ at: 2 })) };
    expect(readLog({ entries }).map(({ id }) => id)).toEqual(['b', 'c', 'a']);
  });

  it('leaves out what is not a question with an answer', () => {
    const good = storedEntry(entry());
    const entries = {
      good, noTime: { ...good, at: '1000' }, noQuestion: { ...good, q: null }, noAnswer: { ...good, a: undefined }, nothing: null, text: 'q',
    };
    expect(readLog({ entries }).map(({ id }) => id)).toEqual(['good']);
    for (const data of [null, undefined, {}, { entries: null }, { entries: 'x' }]) expect(readLog(data)).toEqual([]);
  });

  it('reads an entry with broken details without its table and lists', () => {
    const broken = { at: 5, q: 'שאלה', a: 'תשובה', by: 'x', why: 7, names: [1], table: '{"head":["a"],"rows":[[{}]]}', basis: 'x', caveats: null };
    expect(readLog({ entries: { b: broken } })).toEqual([
      { id: 'b', at: 5, q: 'שאלה', a: 'תשובה', by: 'code', why: '', names: [], table: null, basis: [], caveats: [] },
    ]);
    expect(readLog({ entries: { b: { ...broken, table: 'not json' } } })[0].table).toBeNull();
  });

  it('gives each question an id of its own', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newEntryId(1_766_500_000_000)));
    expect(ids.size).toBeGreaterThan(195);
    for (const id of ids) expect(id).toMatch(/^q[a-z0-9]+$/);
  });
});
