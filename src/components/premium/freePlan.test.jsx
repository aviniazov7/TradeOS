// @vitest-environment happy-dom
// The free plan: what the comparison says is what the pages allow, and a user
// who has more than that from before keeps all of it.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter, useLocation } from 'react-router-dom';

const account = vi.hoisted(() => ({ premium: false, known: true, journals: [], wallets: [], saved: [] }));
vi.mock('../../contexts/AuthContext', () => {
  const user = { uid: 'u1' };
  const profile = { settings: { assetClasses: ['crypto'] } };
  return { useAuth: () => ({ user, isPremium: account.premium, profile: account.known ? profile : null }) };
});
vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({
    journals: account.journals, archivedJournals: [], activeJournal: account.journals[0], activeJournalId: 'j1',
    setActiveJournalId: () => {}, addJournal: async () => {}, toggleStarJournal: () => {}, unarchiveJournal: async () => {}, deleteJournal: async () => {},
  }),
}));
vi.mock('../../services/firestoreService', () => ({
  getUserSetting: async () => ({ list: account.wallets }),
  setUserSetting: async (_uid, _name, value) => { account.saved.push(value.list.length); },
}));
vi.mock('../../services/walletService', () => ({ fetchWalletData: async () => ({ totalUsd: 0, chains: [], tokens: [] }) }));
vi.mock('../../services/couponService', () => ({ redeemCoupon: vi.fn() }));
vi.mock('../../hooks/useExchangeConnected', () => ({ useExchangeConnected: () => false }));
vi.mock('../journal/JournalFormModal', () => ({ default: ({ isOpen }) => (isOpen ? <div data-testid="new-journal" /> : null) }));
vi.mock('../shared/BlockchainAnimation', () => ({ default: () => null }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import toast from 'react-hot-toast';
import { FREE_LIMITS, PREMIUM_FEATURES, upTo } from '../../utils/constants';
import { createMemoryBusinessLedgerStore } from '../../services/businessLedgerStore';
import { createMemoryNotebookStore } from '../../services/notebookStore';
import BusinessLedgerPage from '../business/BusinessLedgerPage';
import JournalSwitcher from '../journal/JournalSwitcher';
import NotebookPage from '../notebook/NotebookPage';
import WalletsPage from '../wallets/WalletsPage';
import PremiumPage from './PremiumPage';

let root;
let path;
function Path({ onPath }) { onPath(useLocation().pathname); return null; }
const setPath = (next) => { path = next; };
async function open(node, at = '/') {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(<MemoryRouter initialEntries={[at]}><LazyMotion features={domAnimation}>{node}<Path onPath={setPath} /></LazyMotion></MemoryRouter>); });
}
const button = (text) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === text).at(-1);
const press = (text) => act(async () => { button(text).click(); });
const row = (title) => { const { free, premium } = PREMIUM_FEATURES.find((f) => f.title === title); return [free, premium]; };

describe('the free plan', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const finished = Promise.resolve();
    window.HTMLElement.prototype.animate = () => ({
      cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
      finished, ready: finished, currentTime: 0, playState: 'finished',
    });
  });
  beforeEach(() => { vi.clearAllMocks(); Object.assign(account, { premium: false, known: true, journals: [], wallets: [], saved: [] }); });
  afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

  it('has one of each, and five questions a day (Premium has 50)', () => {
    expect(FREE_LIMITS).toMatchObject({ journals: 1, wallets: 1, exchanges: 1, businessEntries: 1, notebookEntries: 1, aiPerDay: 5, aiPerDayPremium: 50 });
    expect(row('יומני מסחר')).toEqual(['יומן אחד', 'ללא הגבלה']);
    expect(row("ארנקים על הבלוקצ'יין")).toEqual(['ארנק אחד', 'ללא הגבלה']);
    expect(row('חיבורי בורסה')).toEqual(['חיבור אחד', 'ללא הגבלה']);
    expect(row('הכנסות והוצאות')).toEqual(['רשומה אחת', 'ללא הגבלה']);
    expect(row('מחברת')).toEqual(['רשומה אחת', 'ללא הגבלה']);
    expect(row('TradeAI')).toEqual(['5 ליום', '50 ליום']);
  });

  it('says a limit in good Hebrew, for one and for more', () => {
    expect([upTo(1, 'יומן אחד', 'יומנים'), upTo(3, 'יומן אחד', 'יומנים'), upTo(3, 'יומן אחד')]).toEqual(['יומן אחד', 'עד 3 יומנים', 'עד 3']);
  });

  it('keeps the journals a user already has, and sends to Premium for another', async () => {
    account.journals = [{ id: 'j1', name: 'Main', exchange: 'other' }, { id: 'j2', name: 'Gold', exchange: 'other' }];
    await open(<JournalSwitcher compact />);
    await act(async () => { document.querySelector('button').click(); });
    const menu = document.querySelector('[data-testid="journal-switcher-menu"]').textContent;
    expect(menu).toContain('Main');
    expect(menu).toContain('Gold');
    await press('יומן חדש');
    expect(toast.error).toHaveBeenCalledWith('במסלול החינמי אפשר יומן אחד. שדרג ל-Premium ליומנים ללא הגבלה.');
    expect(path).toBe('/premium');
    expect(document.querySelector('[data-testid="new-journal"]')).toBeNull();
  });

  it.each([[[], [1], '/portfolio'], [[{ id: 'w1', address: '0x1', label: 'Main' }], [], '/premium']])('takes the first wallet and not a second one', async (wallets, saved, after) => {
    account.wallets = wallets;
    await open(<WalletsPage embedded />, '/portfolio?tab=wallets&add=1');
    const field = document.querySelector('input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, `0x${'a'.repeat(40)}`);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press('הוסף ארנק');
    expect(account.saved).toEqual(saved);
    expect(path).toBe(after);
    if (!saved.length) expect(toast.error).toHaveBeenCalledWith('במסלול החינמי אפשר ארנק אחד. שדרג ל-Premium לארנקים ללא הגבלה.');
  });

  it('says nothing about limits before the plan is known, so Premium does not see them for a moment', async () => {
    account.known = false;
    account.journals = [{ id: 'j1', name: 'Main', exchange: 'other' }];
    const day = '2026-03-02T08:00:00Z';
    await open(<>
      <JournalSwitcher compact />
      <NotebookPage demo={false} store={createMemoryNotebookStore([{ id: 'n', title: 'Note', body: '', date: '2026-03-02', createdAt: day, updatedAt: day }])} />
      <BusinessLedgerPage demo={false} store={createMemoryBusinessLedgerStore([{ id: 'b', kind: 'expense', category: 'other', amount: 1, currency: 'USD', date: '2026-03-02' }])} />
    </>);
    expect(document.body.textContent).toContain('Note');
    expect(document.body.textContent).not.toMatch(/החינמי|שדרג/);
    expect(document.querySelector('[data-testid="notebook-add"]').disabled).toBe(false);
    expect(document.querySelector('[data-testid="business-add"]').disabled).toBe(false);
    await act(async () => { document.querySelector('button').click(); });
    await press('יומן חדש');
    expect(toast.error).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="new-journal"]')).not.toBeNull();
  });

  it('tells a user with Premium for good what they have, and says it once', async () => {
    account.premium = true;
    await open(<PremiumPage />);
    const text = document.body.textContent;
    expect(text).toContain('מסלול Premium, ללא הגבלת זמן');
    expect(text.split('המנוי שלך פעיל')).toHaveLength(2);
    expect(text).not.toMatch(/תודה על התמיכה|מהיר ועדיף/);
  });
});
