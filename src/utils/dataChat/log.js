// The log of questions and answers: one document in the trader's own settings, that only
// they can read. { entries: { [id]: { at, q, a, by, why, names, table, basis, caveats } } }

/** How many questions are kept. After that, each new one takes the place of the oldest. */
export const LOG_SIZE = 40;

export const newEntryId = (at) => `q${at.toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const isTexts = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
const texts = (value) => (isTexts(value) ? value : []);

function readTable(raw) {
  try {
    const { head, rows } = JSON.parse(raw);
    return isTexts(head) && Array.isArray(rows) && rows.every((row) => Array.isArray(row) && row.every((cell) => typeof cell?.text === 'string'))
      ? { head, rows } : null;
  } catch {
    return null;
  }
}

/** An answer the way it is stored. A table is text, because Firestore has no list of lists. */
export function storedEntry({ at, q, a, by, why, names, table, basis, caveats }) {
  return { at, q, a, by, why, names, table: table ? JSON.stringify(table) : '', basis, caveats };
}

/** The stored questions, newest first. Anything that is not a question with an answer is left out. */
export function readLog(data) {
  const stored = data?.entries && typeof data.entries === 'object' ? data.entries : {};
  return Object.entries(stored)
    .filter(([, entry]) => Number.isFinite(entry?.at) && typeof entry.q === 'string' && typeof entry.a === 'string')
    .map(([id, entry]) => ({
      id, at: entry.at, q: entry.q, a: entry.a,
      by: entry.by === 'ai' ? 'ai' : 'code',
      why: typeof entry.why === 'string' ? entry.why : '',
      names: texts(entry.names), table: readTable(entry.table), basis: texts(entry.basis), caveats: texts(entry.caveats),
    }))
    .sort((a, b) => b.at - a.at);
}
