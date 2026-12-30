// @vitest-environment happy-dom
// The admin page: its tabs, and the counts of the overview in words.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import AdminPanel from './AdminPanel';

const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
let users = [];

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: true, profile: { role: 'admin' }, user: { uid: 'boss' } }),
}));
vi.mock('../../services/firestoreService', () => ({
  getAllUsers: vi.fn(async () => users),
  getAllPayments: vi.fn(async () => []),
  getUserSubcollectionCount: vi.fn(async () => 0),
  getAdminMeta: vi.fn(async () => null),
}));
vi.mock('../../hooks/useAiUsage', () => ({
  fetchUserAiUsage: vi.fn(async () => null),
  fetchGlobalAiUsage: vi.fn(async () => null),
  fetchAiStats: vi.fn(async () => null),
  fetchSystemHealth: vi.fn(async () => null),
  testAiProviders: vi.fn(async () => null),
}));
vi.mock('../../services/pushService', () => ({
  adminGetFirebaseUsage: vi.fn(async () => null),
  adminListAuditEvents: vi.fn(async () => []),
}));
vi.mock('../../services/couponService', () => ({ adminListCoupons: vi.fn(async () => []) }));
vi.mock('../../services/adminInboxService', () => ({
  subscribeAdminMailboxUnread: (onCount) => { onCount(2); return () => {}; },
  subscribeAdminInboxItems: (onItems) => { onItems([]); return () => {}; },
}));

let root;
let host;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});
const open = async (address = '/admin') => {
  await act(async () => { root.render(<MemoryRouter initialEntries={[address]}><AdminPanel /></MemoryRouter>); });
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
};
const user = (id, data) => ({ id, displayName: `Demo ${id}`, role: 'user', plan: 'free', onboardingCompleted: true, createdAt: ago(100), lastActive: ago(1), ...data });

describe('AdminPanel', () => {
  it('has five tabs, and no list of notifications and no bell', async () => {
    users = [user('a')];
    await open();
    const text = host.textContent;
    for (const label of ['סקירה', 'משתמשים', 'צמיחה', 'מערכת', 'תיבה', 'שליחת תזכורת']) expect(text).toContain(label);
    expect(text).not.toContain('התראות');
    expect(host.querySelector('[data-testid="admin-notif-bell"]')).toBeNull();
  });

  it('opens the overview for an old link to the tab that is gone', async () => {
    users = [user('a')];
    await open('/admin?tab=notifications');
    expect(host.querySelector('[aria-label="מספרים עיקריים"]')).toBeTruthy();
  });

  it('says one in words', async () => {
    users = [
      user('today', { lastActive: ago(0) }),
      user('quiet', { lastActive: ago(40) }),
      user('paid', { plan: 'premium', planExpires: ago(-90), lastActive: ago(9) }),
      user('new', { createdAt: ago(2), lastActive: ago(2), onboardingCompleted: false }),
    ];
    await open();
    const text = host.textContent;
    expect(text).toContain('אחד פעיל היום');
    expect(text).toContain('משתמש אחד לא נכנס כבר 14+ ימים');
    expect(text).toContain('לקוח Premium אחד לא נכנס כבר שבוע ומעלה');
    expect(text).toContain('משתמש אחד נרשם ועדיין לא השלים את ההגדרה הראשונית');
    expect(text).not.toMatch(/(^|\D)1 (פעילים|משתמשים לא|לקוחות|נרשמו)/);
  });

  it('keeps the number and the plural for more than one', async () => {
    users = [
      user('q1', { lastActive: ago(40) }), user('q2', { lastActive: ago(50) }),
      user('p1', { plan: 'premium', planExpires: ago(-90), lastActive: ago(9) }),
      user('p2', { plan: 'premium', planExpires: ago(-90), lastActive: ago(10) }),
    ];
    await open();
    expect(host.textContent).toContain('2 משתמשים לא נכנסו כבר 14+ ימים');
    expect(host.textContent).toContain('2 לקוחות Premium לא נכנסו כבר שבוע ומעלה');
    expect(host.textContent).toContain('0 פעילים היום');
  });
});
