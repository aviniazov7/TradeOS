import { describe, expect, it } from 'vitest';
import { ALL_JOURNALS, accountSize, journalBooks, journalText } from './journalBooks';

const main = { id: 'j1', name: 'Bybit', exchange: 'bybit', initialBalance: 1000 };
const manual = { id: 'j2', name: 'היומן הראשי', exchange: '', initialBalance: 500 };
const trade = (id, journalId) => ({ id, journalId });
const ids = ({ trades }) => trades.map(({ id }) => id);

describe('journalBooks', () => {
  it('starts with all the journals together, and then each one', () => {
    const books = journalBooks([trade('a', 'j1'), trade('b', 'j2'), trade('c', 'j1')], [main, manual]);
    expect(books.map(({ id, name }) => [id, name])).toEqual([[ALL_JOURNALS, 'כל היומנים'], ['j1', 'Bybit'], ['j2', 'היומן הראשי']]);
    expect(books.map(ids)).toEqual([['a', 'b', 'c'], ['a', 'c'], ['b']]);
    expect(books.map(({ journals }) => journals)).toEqual([[main, manual], [main], [manual]]);
  });

  it('leaves out the trades of an archived journal, and counts a trade of no journal as the home page does', () => {
    const [all] = journalBooks([trade('a', 'j1'), trade('old', 'archived'), trade('lost', null), trade('b', 'j2')], [main, manual]);
    expect(ids(all)).toEqual(['a', 'lost', 'b']);
  });

  it('has nothing to choose with one journal', () => {
    const books = journalBooks([trade('a', 'j1'), trade('lost', null)], [main]);
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ id: 'j1', name: 'Bybit' });
    expect(ids(books[0])).toEqual(['a']);
  });

  it('is empty before the journals are here', () => {
    expect(journalBooks([], [])).toEqual([{ id: null, name: '', journals: [], trades: [] }]);
    expect(journalBooks(null, null)).toEqual([{ id: null, name: '', journals: [], trades: [] }]);
  });
});

describe('journalText', () => {
  it.each([['Bybit', 'יומן Bybit'], ['היומן הראשי', 'היומן הראשי'], ['כל היומנים', 'כל היומנים']])('says %s as "%s"', (name, words) => {
    expect(journalText(name)).toBe(words);
  });
});

describe('accountSize', () => {
  const size = (journals, trades, balances) => accountSize(journals, trades, balances);

  it('takes the live balance of one journal before the opening one', () => {
    expect(size([main], [trade('a', 'j1')], { j1: 5000 })).toEqual({ amount: 5000, live: true, exchanges: 1, missing: [] });
    expect(size([main], [trade('a', 'j1')], {})).toEqual({ amount: 1000, live: false, exchanges: 0, missing: [] });
  });

  it('adds up the journals, and counts a shared exchange once', () => {
    const second = { id: 'j3', name: 'Scalping', exchange: 'bybit' };
    const mexc = { id: 'j4', name: 'MEXC', exchange: 'mexc' };
    expect(size([main, second, mexc], [], { j1: 5000, j3: 5000, j4: 300 })).toEqual({ amount: 5300, live: true, exchanges: 2, missing: [] });
    expect(size([main, manual], [], { j1: 5000 })).toEqual({ amount: 5500, live: false, exchanges: 1, missing: [] });
  });

  it('does not measure the losses of a journal against the money of the others', () => {
    const empty = { id: 'j5', name: 'ידני', exchange: '', initialBalance: 0 };
    expect(size([main, empty], [trade('a', 'j5')], { j1: 5000 })).toMatchObject({ amount: 0, missing: ['ידני'] });
    // It has no trades, so it takes nothing from the answer.
    expect(size([main, empty], [trade('a', 'j1')], { j1: 5000 })).toMatchObject({ amount: 5000, live: true, missing: [] });
  });
});
