// What the trader can ask TradeAI about: every journal by itself, and all of them together.

export const ALL_JOURNALS = 'all';
const ALL_NAME = 'כל היומנים';

/**
 * The trades of the trader, split into the journals that a question can be about.
 *
 * "All the journals" are the open ones, without the archive. A trade that belongs to no
 * journal is counted there, as on the home page. With one journal there is nothing to choose.
 *
 * @param {object[]} trades every trade of the signed-in user
 * @param {{ id: string, name?: string }[]} journals the journals that are not archived
 * @returns {{ id: string|null, name: string, journals: object[], trades: object[] }[]} the
 *   first one is where a trader who never chose starts
 */
export function journalBooks(trades, journals) {
  const own = new Map((journals || []).map((journal) => [journal.id, []]));
  const all = [];
  for (const trade of trades || []) {
    const book = own.get(trade.journalId);
    book?.push(trade);
    if (book || !trade.journalId) all.push(trade);
  }
  const books = (journals || []).map((journal) => ({ id: journal.id, name: journal.name || 'יומן', journals: [journal], trades: own.get(journal.id) }));
  if (books.length === 1) return books;
  return [{ id: books.length ? ALL_JOURNALS : null, name: books.length ? ALL_NAME : '', journals: journals || [], trades: all }, ...books];
}

/** The name in a sentence: "יומן Bybit", and "היומן הראשי" as it is. */
export const journalText = (name) => (/יומ[ןנ]/.test(name) ? name : `יומן ${name}`);

/**
 * How much money the trader has in these journals. A journal of a connected exchange counts
 * its live balance, and two journals of one exchange share it. Any other counts its opening
 * balance.
 *
 * A journal with trades and no balance leaves the size unknown: its losses would be measured
 * against the money of the others.
 *
 * @param {object[]} journals
 * @param {object[]} trades of these journals
 * @param {{ [journalId: string]: number }} balances live, by journal
 * @returns {{ amount: number, live: boolean, exchanges: number, missing: string[] }}
 */
export function accountSize(journals, trades, balances = {}) {
  const wallets = new Map();
  const missing = [];
  let typed = 0;
  for (const { id, name, exchange, initialBalance } of journals) {
    if (balances[id] != null) wallets.set(exchange, balances[id]);
    else if (Number(initialBalance) > 0) typed += Number(initialBalance);
    else if ((trades || []).some((trade) => trade.journalId === id)) missing.push(name || 'יומן');
  }
  const total = [...wallets.values()].reduce((sum, balance) => sum + balance, typed);
  return { amount: missing.length ? 0 : total, live: wallets.size > 0 && !typed, exchanges: wallets.size, missing };
}
