import { auth } from './firebase';
import { subscribeToUserCollection } from './firestoreService';
import { mt5Connections } from '../utils/mt5Connection';

// The automatic MetaTrader 5 connection. The Worker makes a key that can only
// add trades to one journal (worker/mt5Sync.js), and the program the user
// installs in MetaTrader holds it. The key is shown to the browser once, so a
// file can be made again only with a new key. The screen follows a connection
// through its row in Firestore, which only the Worker writes.

/** What the user allows in MetaTrader, and where the program sends to. */
export const MT5_ADDRESS = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
export const MT5_FILE = 'TradeOS.mq5';

const FALLBACK = 'לא הצלחנו להגיע לשרת. נסה שוב בעוד רגע.';
const BY_TEXT = {
  'journal not found': 'היומן הזה כבר לא קיים. בחר יומן אחר.',
  'connection not found': 'החיבור הזה כבר לא פעיל. סגור את החלון ופתח חיבור חדש.',
};
const BY_STATUS = {
  401: 'צריך להתחבר מחדש לאתר.',
  405: 'החיבור ייפתח כשהשרת יתעדכן לגרסה הזאת.',
  409: 'אפשר לחבר עד 5 חשבונות.',
  429: 'נוצרו הרבה קבצים בשעה האחרונה. נסה שוב בעוד שעה.',
};

async function call(method, path, body) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error(BY_STATUS[401]);
  let res;
  try {
    res = await fetch(`${MT5_ADDRESS}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error(FALLBACK);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(BY_TEXT[data.error] || BY_STATUS[res.status] || FALLBACK);
  return data;
}

const item = (id) => `/mt5/connections/${encodeURIComponent(id)}`;

/** A new connection. `from`: 'now', '30d' or '365d'. The key is only in this answer. */
export function connectMt5({ journalId, from }) {
  // An HTML report is imported with the broker's times read in this zone, so
  // the Worker needs it to recognise a trade that already came from a report.
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return call('POST', '/mt5/connections', { journalId, from, timeZone });
}

/** A new key for the same connection. The file with the old one stops working. */
export const renewMt5File = (id) => call('POST', `${item(id)}/key`);

export const moveMt5 = (id, journalId) => call('PATCH', item(id), { journalId });

export const disconnectMt5 = (id) => call('DELETE', `/keys/${encodeURIComponent(id)}`);

/** Calls back with the active connections, newest first, now and on every change. */
export function subscribeToMt5(uid, onRows, onError) {
  return subscribeToUserCollection(
    uid, 'apiKeys', { orderField: 'createdAt', orderDir: 'desc' }, (rows) => onRows(mt5Connections(rows)), onError,
  );
}

let source = null;

/** Loads the program ahead of the click that needs it. */
export async function loadMt5Program() {
  try {
    if (!source) source = (await import('../assets/mt5/TradeOS.mq5?raw')).default;
  } catch {
    throw new Error(FALLBACK);
  }
  return source;
}

/** The program with this connection's address and key in it. */
export async function mt5Program(key) {
  const text = await loadMt5Program();
  return text
    .replace('__TRADEOS_ADDRESS__', () => MT5_ADDRESS)
    .replace('__TRADEOS_KEY__', () => key)
    // MetaEditor writes Windows line ends.
    .replace(/\r?\n/g, '\r\n');
}

export function saveMt5File(program) {
  // Not text/plain: Safari would add ".txt" to the name.
  const url = URL.createObjectURL(new Blob([program], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = MT5_FILE;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Copies a text that is still on its way. Safari allows a copy only inside the
 * click, so the promise is handed over instead of waiting for it first.
 */
export async function copyText(text) {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const blob = Promise.resolve(text).then((value) => new Blob([value], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    return;
  }
  await navigator.clipboard.writeText(await text);
}
