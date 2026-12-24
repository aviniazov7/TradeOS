// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import toast from 'react-hot-toast';
import { handleMt5Api } from '../../../worker/mt5Sync.js';
import { handlePublicApi } from '../../../worker/publicApi.js';
import { decodeFields, encodeFields } from '../../../worker/firestoreValues.js';
import { memoryFirestore } from '../../../worker/memoryFirestore.js';
import Mt5Card from './Mt5Card';

// The screen against the real server code, with the database in memory. Only
// MetaTrader itself is played by the test: it takes the key out of the file the
// user got, and sends what the program sends.

const listeners = vi.hoisted(() => new Set());
vi.mock('../../services/firebase', () => ({
  auth: { currentUser: { uid: 'user1', getIdToken: async () => 'firebase-1' } },
}));
vi.mock('../../services/firestoreService', () => ({
  subscribeToUserCollection: (_uid, _name, _options, onRows) => {
    listeners.add(onRows);
    return () => listeners.delete(onRows);
  },
}));
vi.mock('react-hot-toast', () => {
  const t = vi.fn();
  t.success = vi.fn();
  t.error = vi.fn();
  return { default: t };
});

const JOURNALS = [
  { id: 'gold', name: 'זהב', assetClass: 'futures_cme' },
  { id: 'main', name: 'ראשי', assetClass: 'crypto' },
  { id: 'shares', name: 'מניות', assetClass: 'stocks' },
];

let db;
let oldServer;
let requests;
let files;
let host;
let root;

const rows = () => [...db.docs.entries()]
  .filter(([path]) => path.startsWith('users/user1/apiKeys/'))
  .map(([path, fields]) => ({ id: path.split('/').pop(), ...decodeFields(fields) }));
const trades = () => [...db.docs.keys()].filter((path) => path.startsWith('users/user1/trades/'));
/** Firestore tells the open screen about every change. */
const publish = () => listeners.forEach((onRows) => onRows(rows()));

async function server(url, options) {
  const { pathname } = new URL(url);
  requests.push([options.method, pathname]);
  if (oldServer) return new Response('{"error":"method not allowed"}', { status: 405 });
  const handle = pathname.startsWith('/api/v1/mt5') ? handleMt5Api : handlePublicApi;
  return handle(new Request(url, options), {}, {
    projectId: 'p',
    cors: {},
    fetchFn: db.fetchFn,
    verifyFirebaseToken: async (token) => (token === 'firebase-1' ? 'user1' : null),
    getAdminToken: async () => 'admin',
    rateLimit: async () => ({ count: 1 }),
    now: () => new Date(),
  });
}

/** What the program in this file sends when one gold trade closed a minute ago. */
async function metaTrader(file, { login = '5012345', position = '900' } = {}) {
  const key = /TRADEOS_KEY +"(.+)"/.exec(file)[1];
  const now = Math.floor(Date.now() / 1000);
  const deal = (fields) => ({ volume: 0.1, sl: 2645, tp: 0, commission: 0, fee: 0, swap: 0, profit: 0, reason: 'client', ...fields });
  const res = await server('https://trade-os.example/api/v1/mt5/sync', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      program: '1.0', start: false, done: now - 60, time: { broker: now, utc: now },
      account: { login, server: 'Broker-Live', company: 'Broker Ltd', currency: 'USD', mode: 'real' },
      symbols: [{ name: 'XAUUSD', digits: 2, contract: 100, tick: 0.01, tickValue: 1, profit: 'USD' }],
      positions: [{
        id: position, symbol: 'XAUUSD', stop: 0,
        deals: [
          deal({ deal: `${position}1`, time: now - 3600, type: 'buy', entry: 'in', price: 2650 }),
          deal({ deal: `${position}2`, time: now - 60, type: 'sell', entry: 'out', price: 2655, profit: 50 }),
        ],
      }],
    }),
  });
  await act(async () => { publish(); });
  return res.status;
}

const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); }); };
const buttons = (name) => [...document.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') || b.textContent).trim() === name);
async function press(name) {
  const found = buttons(name);
  if (!found.length) throw new Error(`no button "${name}"`);
  await act(async () => { found[found.length - 1].click(); });
  await settle();
  await act(async () => { publish(); });
  await settle();
}
const dialog = () => document.querySelector('[data-testid="mt5-setup"]');
const page = () => document.body.textContent;
const cards = () => [...document.querySelectorAll('[data-testid="mt5-card"]')].map((card) => card.dataset.state);

async function render(props = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LazyMotion features={domAnimation} strict>
        <Mt5Card uid="user1" journals={JOURNALS} journalId="gold" {...props} />
      </LazyMotion>,
    );
  });
  await act(async () => { publish(); });
}

/** From the tile to a file in the user's hands. */
async function install() {
  await act(async () => { document.querySelector('[data-testid="mt5-connect"], [data-testid="mt5-another"]').click(); });
  await settle();
  await press('הורדת הקובץ');
  return files[files.length - 1];
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });

beforeEach(() => {
  db = memoryFirestore('p');
  for (const { id, ...journal } of JOURNALS) db.put(`users/user1/journals/${id}`, encodeFields(journal));
  oldServer = false;
  requests = [];
  files = [];
  vi.stubGlobal('fetch', vi.fn(server));
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { blob.text().then((text) => files.push(text)); return 'blob:file'; });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  listeners.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('connecting MetaTrader 5', () => {
  it('goes from the tile to a trade in the journal', async () => {
    await render();
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    expect(dialog().querySelectorAll('ol > li')).toHaveLength(5);
    // An empty journal starts with the last month, so there is something to see.
    expect(buttons('30 ימים אחורה')[0].getAttribute('aria-checked')).toBe('true');
    await press('הורדת הקובץ');

    expect(files).toHaveLength(1);
    const [row] = rows();
    expect(row).toMatchObject({ scope: 'mt5', journalId: 'gold', name: 'MetaTrader 5' });
    expect(Math.round((Date.now() - new Date(row.since).getTime()) / 86_400_000)).toBe(30);
    expect(page()).toContain('מחכה ל-MetaTrader');
    expect(cards()).toEqual(['waiting']);

    expect(await metaTrader(files[0])).toBe(200);
    expect(trades()).toHaveLength(1);
    expect(page()).toContain('מחובר: Broker Ltd (2345) · נכנסה עסקה אחת');
    await press('סיום');
    expect(dialog()).toBeNull();
    expect(cards()).toEqual(['connected']);
    const card = document.querySelector('[data-testid="mt5-card"]').textContent;
    expect(card).toContain('Broker Ltd · 2345');
    expect(card).toContain('יומן: זהב');
    expect(card).toContain('נכנסו לבד: עסקה אחת');
    // The file's key is on the screen nowhere.
    expect(document.body.innerHTML).not.toContain(/TRADEOS_KEY +"(.+)"/.exec(files[0])[1]);
  });

  it('gives the same file again while this page is open', async () => {
    await render();
    const first = await install();
    await press('הורדת הקובץ');
    expect(files).toEqual([first, first]);
    expect(requests).toEqual([['POST', '/api/v1/mt5/connections']]);
    expect(rows()).toHaveLength(1);
  });

  it('puts the code on the clipboard on a Mac', async () => {
    const copied = [];
    vi.stubGlobal('ClipboardItem', class { constructor(items) { this.items = items; } });
    vi.stubGlobal('navigator', {
      platform: 'MacIntel', maxTouchPoints: 0,
      clipboard: { write: async ([item]) => { copied.push(await (await item.items['text/plain']).text()); } },
    });
    await render();
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    expect(dialog().textContent).toContain('Expert Advisor (template)');
    expect(dialog().textContent).not.toContain('Open Data Folder');
    await press('העתקת הקוד');
    expect(copied).toHaveLength(1);
    expect(files).toHaveLength(0);
    expect(await metaTrader(copied[0])).toBe(200);
    expect(page()).toContain('מחובר: Broker Ltd');
  });

  it('says so when the browser did not copy, and copies on the next press', async () => {
    let refuse = true;
    vi.stubGlobal('ClipboardItem', class { constructor(items) { this.items = items; } });
    vi.stubGlobal('navigator', {
      platform: 'MacIntel', maxTouchPoints: 0,
      clipboard: { write: async () => { if (refuse) throw new Error('NotAllowedError'); } },
    });
    await render();
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    await press('העתקת הקוד');
    expect(dialog().querySelector('[role="alert"]').textContent).toContain('לא העתיק');
    refuse = false;
    await press('העתקת הקוד');
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('keeps the steps on the screen when the server is not updated yet', async () => {
    oldServer = true;
    await render();
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    await press('הורדת הקובץ');
    expect(dialog().querySelector('[role="alert"]').textContent).toContain('כשהשרת יתעדכן');
    expect(dialog().querySelectorAll('ol > li')).toHaveLength(5);
    expect(files).toHaveLength(0);
    expect(rows()).toHaveLength(0);
  });

  it('starts from now in a journal with trades, and warns before bringing history into it', async () => {
    await render({ journalHasTrades: true });
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    expect(buttons('רק חדשות')[0].getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('[data-testid="mt5-twice"]')).toBeNull();
    await press('שנה אחורה');
    expect(document.querySelector('[data-testid="mt5-twice"]').textContent).toContain('פעמיים');
  });

  it('offers every journal except the stock ones', async () => {
    await render({ journalId: 'shares' });
    await act(async () => { document.querySelector('[data-testid="mt5-connect"]').click(); });
    await settle();
    // The open journal cannot take these trades, so one has to be chosen.
    expect(buttons('הורדת הקובץ')[0].disabled).toBe(true);
    await act(async () => { [...dialog().querySelectorAll('button')].find((b) => b.textContent.includes('בחר יומן')).click(); });
    await settle();
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent.trim())).toEqual(['זהב', 'ראשי']);
  });
});

describe('a connected account', () => {
  /** A working connection, on a page that was opened again since. */
  async function working() {
    await render();
    const file = await install();
    await metaTrader(file);
    await act(async () => { root.unmount(); });
    host.remove();
    listeners.clear();
    requests = [];
    await render();
    expect(cards()).toEqual(['connected']);
    return file;
  }

  it('asks before a new file switches off the one that works', async () => {
    const file = await working();
    await press('שלבי ההתקנה');
    expect(dialog().textContent).toContain('התוכנה כבר מותקנת');
    await press('הורדת קובץ חדש');
    expect(requests).toEqual([]);
    expect(page()).toContain('להכין קובץ חדש?');
    await press('קובץ חדש');
    expect(requests.map(([method]) => method)).toEqual(['POST']);
    expect(files).toHaveLength(2);

    // The new file is not installed yet, and the screen does not pretend it is.
    expect(cards()).toEqual(['waiting']);
    expect(page()).toContain('מחכה ל-MetaTrader');
    expect(await metaTrader(file, { position: '901' })).toBe(401);
    expect(cards()).toEqual(['waiting']);
    expect(await metaTrader(files[1], { position: '901' })).toBe(200);
    expect(cards()).toEqual(['connected']);
    expect(trades()).toHaveLength(2);
    expect(rows()).toHaveLength(1);
  });

  it('says when the file runs in another trading account, and offers a connection for it', async () => {
    const file = await working();
    expect(await metaTrader(file, { login: '7777777', position: '902' })).toBe(409);
    expect(trades()).toHaveLength(1);
    expect(cards()).toEqual(['problem']);
    expect(page()).toContain('הקובץ הותקן בחשבון מסחר אחר');
    await press('חיבור נוסף');
    await press('הורדת הקובץ');
    expect(await metaTrader(files[1], { login: '7777777', position: '902' })).toBe(200);
    expect(trades()).toHaveLength(2);
    expect(cards().sort()).toEqual(['connected', 'problem']);
  });

  it('moves to another journal, also after its own was deleted', async () => {
    const file = await working();
    db.docs.delete('users/user1/journals/gold');
    expect(await metaTrader(file, { position: '903' })).toBe(409);
    expect(page()).toContain('היומן של החיבור הזה נמחק');
    await press('בחירת יומן');
    await act(async () => { [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.getAttribute('aria-haspopup')).click(); });
    await settle();
    await act(async () => { [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('ראשי')).click(); });
    await press('שמירה');
    expect(rows()[0]).toMatchObject({ journalId: 'main', problem: '' });
    expect(await metaTrader(file, { position: '903' })).toBe(200);
    expect(document.querySelector('[data-testid="mt5-card"]').textContent).toContain('יומן: ראשי');
  });

  it('is disconnected only after a yes, and keeps what came in', async () => {
    const file = await working();
    await press('נתק');
    expect(page()).toContain('לנתק את MetaTrader 5?');
    await press('ביטול');
    expect(cards()).toEqual(['connected']);
    await press('נתק');
    await press('נתק');
    expect(cards()).toEqual([]);
    expect(document.querySelector('[data-testid="mt5-connect"]')).not.toBeNull();
    expect(await metaTrader(file, { position: '904' })).toBe(401);
    expect(trades()).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith('MetaTrader 5 נותק');
  });

  it('stops offering another account at five', async () => {
    await render();
    for (let i = 0; i < 4; i++) {
      await install();
      await press('סגור');
    }
    expect(document.querySelector('[data-testid="mt5-another"]')).not.toBeNull();
    await install();
    await press('סגור');
    expect(cards()).toHaveLength(5);
    expect(document.querySelector('[data-testid="mt5-another"]')).toBeNull();
  });
});
