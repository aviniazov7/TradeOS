// What the screen says about a MetaTrader 5 connection. The connection is one
// row of users/{uid}/apiKeys, written by worker/mt5Sync.js.

export const MT5_CONNECTION_LIMIT = 5;

// The program reports every hour, also when nothing closed.
const HEARD_MS = 75 * 60 * 1000;

const toMs = (value) => {
  const date = typeof value?.toDate === 'function' ? value.toDate() : value ? new Date(value) : null;
  const ms = date ? date.getTime() : 0;
  return Number.isFinite(ms) ? ms : 0;
};

/** The active MetaTrader connections, out of every key of the account. */
export function mt5Connections(rows) {
  return (rows || []).filter((row) => row.scope === 'mt5' && !row.revokedAt);
}

/**
 * waiting    the file was not started in MetaTrader yet
 * connected  heard from in the last hour
 * away       installed, but MetaTrader is closed now
 * problem    the owner has to do something (see mt5Problem)
 */
export function mt5State(row, now) {
  if (row.problem === 'account' || row.problem === 'journal') return 'problem';
  const heard = toMs(row.lastSeenAt);
  if (!heard) return 'waiting';
  return now - heard <= HEARD_MS ? 'connected' : 'away';
}

/** Did the program ever answer from MetaTrader? */
export const mt5Started = (row) => toMs(row?.lastSeenAt) > 0;

/** What to tell the owner, or '' when there is nothing. */
export function mt5Problem(row) {
  if (row.problem === 'account') return 'הקובץ הותקן בחשבון מסחר אחר. כל חשבון צריך חיבור משלו.';
  if (row.problem === 'journal') return 'היומן של החיבור הזה נמחק. בחר לאיזה יומן העסקאות ייכנסו.';
  if (row.problem === 'limit') return 'נכנסו היום הרבה עסקאות. השאר ייכנסו מחר לבד.';
  return '';
}

/** "Vantage · 5678 · דמו": the account the trades come from. */
export function mt5Account(row) {
  const { broker, lastDigits, demo } = row?.account || {};
  return { broker: broker || '', digits: lastDigits || '', demo: demo === true };
}

/** Is this a Mac? Copying a file into MetaTrader's folder often fails there. */
export function onMac(nav = typeof navigator === 'undefined' ? null : navigator) {
  if (!nav) return false;
  const platform = nav.userAgentData?.platform || nav.platform || '';
  // An iPad says it is a Mac too, but MetaTrader is not installed on it.
  return /mac/i.test(platform) && !(nav.maxTouchPoints > 1);
}
