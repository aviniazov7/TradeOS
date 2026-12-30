// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import BusinessLedgerPage from './BusinessLedgerPage';
import Sidebar from '../layout/Sidebar';
import GlobalSearch from '../layout/GlobalSearch';
import { PREMIUM_FEATURES } from '../../utils/constants';
import { createMemoryBusinessLedgerStore } from '../../services/businessLedgerStore';
import { refreshData } from '../../utils/pageRefresh';

const NOW = new Date('2026-03-20T12:00:00Z');
const JOURNALS = [{ id: 'j-ftmo', name: 'FTMO 100K' }];

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, isPremium: false, isAdmin: false, loading: false }),
}));

vi.mock('../../hooks/useDemoMode', () => ({
  useDemoMode: () => ({ active: false, enter: vi.fn(), exit: vi.fn() }),
}));

vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ journals: [] }),
}));

vi.mock('../../services/adminInboxService', () => ({
  subscribeAdminMailboxUnread: () => () => {},
}));

vi.mock('../../services/firestoreService', () => ({
  getUserCollectionDocs: vi.fn(async () => []),
}));

function shell(node) {
  return (
    <MemoryRouter>
      <LazyMotion features={domAnimation} strict>
        {node}
      </LazyMotion>
    </MemoryRouter>
  );
}

// Roots still mounted when a test ends (it failed before its cleanup).
const mounted = new Set();

async function mount(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const entry = { root, el };
  mounted.add(entry);
  await act(async () => { root.render(shell(node)); });
  // The account store loads Firebase with dynamic imports. On a cold run that
  // takes longer than one tick, so wait until the page has left "טוען…".
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    if (el.textContent.includes('טוען…')) throw new Error('still loading');
  }, { timeout: 10000, interval: 20 });
  return {
    cleanup: async () => {
      mounted.delete(entry);
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

// A failed test must not leave its page in the DOM for the next test to find.
afterEach(async () => {
  for (const { root, el } of mounted) {
    await act(async () => { root.unmount(); });
    el.remove();
  }
  mounted.clear();
});

function text() {
  return document.body.textContent.replace(/\s+/g, ' ');
}

function buttonNamed(name, root = document) {
  return [...root.querySelectorAll('button')].find((btn) => btn.textContent.replace(/\s+/g, ' ').includes(name));
}

function net(currency) {
  return document.querySelector(`[data-testid="business-net"][data-currency="${currency}"]`);
}

const sample = [
  { id: 'a', kind: 'income', category: 'payout', amount: 400, currency: 'USD', date: '2026-03-10', journalId: 'j-ftmo', note: 'תשלום מרץ' },
  { id: 'b', kind: 'expense', category: 'challenge_fee', amount: 155, currency: 'USD', date: '2026-03-04', note: 'אתגר' },
  { id: 'c', kind: 'expense', category: 'subscription', amount: 49, currency: 'ILS', date: '2026-03-06' },
];

describe('הכנסות והוצאות', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const finished = Promise.resolve();
    window.HTMLElement.prototype.animate = () => ({
      cancel() {},
      finish() {},
      play() {},
      pause() {},
      addEventListener() {},
      removeEventListener() {},
      finished,
      ready: finished,
      currentTime: 0,
      playState: 'finished',
    });
    if (!navigator.clipboard) navigator.clipboard = { writeText: async () => {} };
  });

  it('explains an empty book and does not show a sample until the demo flag is on', async () => {
    const previousTitle = document.title;
    const enter = vi.fn();
    const view = await mount(
      <BusinessLedgerPage demo={false} isPremium={false} now={NOW} onEnterDemo={enter} />,
    );
    expect(document.querySelector('h1').textContent).toBe('הכנסות והוצאות');
    expect(document.title).toBe('הכנסות והוצאות · TradeOS');
    expect(text()).not.toContain('ניהול עסק');
    expect(text()).toContain('אין תנועות עדיין');
    expect(document.querySelector('[data-testid="business-add"]').textContent).toContain('תנועה חדשה');
    expect(text()).not.toContain('רשומ');
    expect(text()).toContain('דמי אתגר, איפוסים, מנויים, תשלומים ומשיכות');
    expect(text()).not.toContain('השמירה לחשבון עדיין לא מופעלת');
    expect(document.querySelector('[data-testid="business-storage-note"]')).toBeNull();
    expect(document.querySelector('[data-testid="business-demo-flag"]')).toBeNull();
    expect(net('USD')).toBeNull();
    expect(buttonNamed('צפה בדוגמה')).toBeFalsy();
    expect(enter).not.toHaveBeenCalled();
    await view.cleanup();
    expect(document.title).toBe(previousTitle);
  });

  it('shows the marked demo, monthly nets per currency, and the free lock', async () => {
    const view = await mount(
      <BusinessLedgerPage demo isPremium={false} journals={JOURNALS} now={NOW} />,
    );
    expect(document.querySelector('[data-testid="business-demo-flag"]').textContent).toContain('מצב דמו');
    expect(document.querySelector('[data-testid="business-storage-note"]')).toBeNull();
    expect(text()).toContain('דמי אתגר');
    expect(text()).toContain('FTMO 100K');
    expect(net('USD').getAttribute('data-net')).toBe('245');
    expect(net('ILS').getAttribute('data-net')).toBe('-49');
    expect(net('USDT').getAttribute('data-net')).toBe('25');
    expect(document.querySelector('[data-testid="business-net-total"]')).toBeNull();
    expect(document.querySelector('[data-testid="business-premium-lock"]')).toBeNull();
    expect(document.querySelector('[data-testid="business-report"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="business-chart"]')).toBeTruthy();
    expect(text()).toContain('במסלול החינמי אפשר תנועה אחת.');
    // The examples are not the user's, so they do not use up the one entry.
    expect(document.querySelector('[data-testid="business-add"]').disabled).toBe(false);
    await view.cleanup();
  });

  it('opens the demo summary and chart for a premium account when the global demo flag stays off', async () => {
    const view = await mount(
      <BusinessLedgerPage isPremium journals={JOURNALS} now={NOW} />,
    );
    expect(net('USD')).toBeNull();
    expect(document.querySelector('[data-testid="business-chart"]')).toBeNull();
    expect(document.querySelector('[data-testid="business-storage-note"]')).toBeNull();
    expect(document.querySelector('[data-testid="business-demo-flag"]')).toBeNull();
    expect(buttonNamed('צפה בדוגמה')).toBeFalsy();
    expect(document.querySelector('[data-testid="business-add"]')).toBeTruthy();
    await view.cleanup();
  });

  it.each([[1, 'במסלול החינמי אפשר תנועה אחת.'], [3, 'כל 3 התנועות שלך נשמרות.']])('takes no more on the free plan with %i entries, and hides none of them', async (count, note) => {
    const rows = Array.from({ length: count }, (_, index) => ({
      id: `row-${index}`,
      kind: 'expense',
      category: 'other',
      amount: 1,
      currency: 'USD',
      date: '2026-03-02',
    }));
    const view = await mount(
      <BusinessLedgerPage
        demo={false}
        isPremium={false}
        now={NOW}
        store={createMemoryBusinessLedgerStore(rows)}
      />,
    );
    expect(net('USD').getAttribute('data-net')).toBe(String(-count));
    expect(text()).toContain(note);
    // What is there can still be changed and deleted.
    expect([...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'עריכה' && !b.disabled)).toHaveLength(count);
    expect(document.querySelector('[data-testid="business-add"]').disabled).toBe(true);
    expect(text()).toContain('שדרג ל-Premium');
    await view.cleanup();
  });

  it('shows a row from another device when the page is pulled down, and keeps the rows when that fails', async () => {
    const store = createMemoryBusinessLedgerStore(sample);
    const view = await mount(
      <BusinessLedgerPage demo={false} isPremium journals={JOURNALS} now={NOW} store={store} />,
    );
    await store.save({ ...sample[0], id: 'other', amount: 100 });
    expect(net('USD').getAttribute('data-net')).toBe('245');
    await act(async () => { await refreshData(); });
    expect(net('USD').getAttribute('data-net')).toBe('345');
    store.list = async () => { throw new Error('offline'); };
    await act(async () => { await refreshData(); });
    expect(net('USD').getAttribute('data-net')).toBe('345');
    await view.cleanup();
  });

  it('adds, edits, and deletes on the memory book, and copies the premium report', async () => {
    const store = createMemoryBusinessLedgerStore(sample);
    const writeText = vi.fn(async () => {});
    navigator.clipboard.writeText = writeText;
    const view = await mount(
      <BusinessLedgerPage demo={false} isPremium journals={JOURNALS} now={NOW} store={store} />,
    );
    expect(net('USD').getAttribute('data-net')).toBe('245');
    expect(net('ILS').getAttribute('data-net')).toBe('-49');
    expect(text()).toContain('FTMO 100K');
    expect(document.querySelector('[data-testid="business-chart"]').getAttribute('data-currency')).toBe('USD');
    const report = document.querySelector('[data-testid="business-report"]').textContent;
    expect(report).toContain('הכנסות והוצאות: מרץ 2026');
    expect(report).toContain('דולר (USD)');
    expect(report).toContain('שקל (ILS)');
    expect(report).not.toContain('294');

    await act(async () => { buttonNamed('העתקת הדוח').click(); });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('מרץ 2026'));

    await act(async () => { buttonNamed('שקל').click(); });
    expect(document.querySelector('[data-testid="business-chart"]').getAttribute('data-currency')).toBe('ILS');

    const card = document.querySelector('[data-testid="business-entry-b"]');
    await act(async () => { buttonNamed('עריכה', card).click(); });
    const note = document.getElementById('biz-note');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(note, 'אתגר מעודכן');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { buttonNamed('שמירה').click(); });
    await act(async () => { await Promise.resolve(); });
    expect(text()).toContain('אתגר מעודכן');

    const ils = document.querySelector('[data-testid="business-entry-c"]');
    await act(async () => { buttonNamed('מחיקה', ils).click(); });
    await act(async () => { buttonNamed('אישור מחיקה', ils).click(); });
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector('[data-testid="business-entry-c"]')).toBeNull();
    expect(net('ILS')).toBeNull();

    await act(async () => { document.querySelector('[data-testid="business-add"]').click(); });
    const amount = document.getElementById('biz-amount');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(amount, '10');
      amount.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { buttonNamed('שמירה').click(); });
    await act(async () => { await Promise.resolve(); });
    expect(text()).toContain('$10.00');
    const listed = await store.list();
    expect(listed.some((entry) => entry.amount === 10 && entry.kind === 'expense')).toBe(true);
    expect(listed.some((entry) => entry.netPnl != null)).toBe(false);
    await view.cleanup();
  });

  it('puts הכנסות והוצאות in the menu, search, and premium comparison', async () => {
    const view = await mount(
      <>
        <Sidebar mobileOpen onClose={() => {}} />
        <GlobalSearch />
      </>,
    );
    const link = document.querySelector('nav[aria-label="תפריט ראשי"] a[href="/business"]');
    expect(link.getAttribute('href')).toBe('/business');
    expect(link.textContent).toContain('הכנסות והוצאות');
    expect(link.textContent).not.toContain('ניהול עסק');
    const labels = [...document.querySelectorAll('nav[aria-label="תפריט ראשי"] a')].map((anchor) => anchor.textContent);
    expect(labels.indexOf('תוכניות מסחר')).toBeLessThan(labels.indexOf('הכנסות והוצאות'));

    await act(async () => { document.querySelector('button[aria-label="חיפוש"]').click(); });
    await act(async () => { await Promise.resolve(); });
    const searchLink = [...document.querySelectorAll('button')].find((btn) => btn.textContent.includes('הכנסות והוצאות'));
    expect(searchLink).toBeTruthy();
    expect(document.body.textContent).not.toContain('ניהול עסק');

    const feature = PREMIUM_FEATURES.find((row) => row.icon === 'Briefcase');
    expect(feature.title).toBe('הכנסות והוצאות');
    await view.cleanup();
  });
});
