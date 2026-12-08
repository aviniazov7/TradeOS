import { describe, expect, it } from 'vitest';
import { asList, asStringList } from './tradeLists';

describe('asStringList', () => {
  it('keeps a string array, trimming blanks and dropping duplicates', () => {
    expect(asStringList([' early_exit ', 'moved_sl', 'early_exit', '  ', 1, null])).toEqual([
      'early_exit',
      'moved_sl',
    ]);
  });

  it('splits a string on commas and newlines', () => {
    expect(asStringList('early_exit')).toEqual(['early_exit']);
    expect(asStringList(' early_exit, moved_sl ,early_exit ')).toEqual(['early_exit', 'moved_sl']);
    expect(asStringList('fomo_entry\nmoved_sl')).toEqual(['fomo_entry', 'moved_sl']);
  });

  it('returns an empty list for null, a missing value, and a non-list', () => {
    expect(asStringList(null)).toEqual([]);
    expect(asStringList(undefined)).toEqual([]);
    expect(asStringList()).toEqual([]);
    expect(asStringList('')).toEqual([]);
    expect(asStringList(' , \n ')).toEqual([]);
    expect(asStringList({ key: 'moved_sl' })).toEqual([]);
    expect(asStringList(0)).toEqual([]);
  });
});

describe('asList', () => {
  it('keeps an array and turns every other value into an empty list', () => {
    expect(asList([{ price: 1 }])).toEqual([{ price: 1 }]);
    expect(asList('early_exit')).toEqual([]);
    expect(asList(null)).toEqual([]);
    expect(asList(undefined)).toEqual([]);
    expect(asList()).toEqual([]);
    expect(asList({ length: 2 })).toEqual([]);
  });
});
