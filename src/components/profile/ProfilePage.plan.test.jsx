// @vitest-environment happy-dom
import { act } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import ProfilePage from './ProfilePage';

const auth = vi.hoisted(() => ({ profile: {}, isPremium: false }));

vi.mock('../../services/firestoreService', () => ({
  getUserProfile: vi.fn(async () => ({ exists: true, data: { settings: {}, isPublicProfile: false } })),
  setUserProfile: vi.fn(async () => {}),
  patchUserSettings: vi.fn(async () => {}),
  deleteLeaderboardEntry: vi.fn(async () => {}),
  timestamp: () => ({ seconds: 1 }),
  subscribeToUserSetting: () => () => {},
  setUserSetting: vi.fn(async () => {}),
}));

vi.mock('../../services/authService', () => ({ updateDisplayName: vi.fn(async () => {}) }));

vi.mock('../../contexts/AuthContext', () => {
  const user = {
    uid: 'synthetic-user',
    email: 'synthetic@example.com',
    displayName: 'דמו',
    metadata: { creationTime: '2024-01-02T00:00:00.000Z' },
  };
  return {
    useAuth: () => ({
      user,
      profile: auth.profile,
      isAdmin: false,
      isPremium: auth.isPremium,
      logout: vi.fn(async () => {}),
      changePassword: vi.fn(async () => {}),
      resetPassword: vi.fn(async () => {}),
      deleteAccount: vi.fn(async () => {}),
      isEmailUser: true,
    }),
  };
});

vi.mock('../shared/UserAvatar', () => ({ default: () => <span data-testid="avatar" /> }));
vi.mock('../../utils/avatarImage', () => ({ makeAvatarDataUrl: vi.fn() }));
vi.mock('./NotificationSettings', () => ({ default: () => <div>התראות Push</div> }));
vi.mock('./ApiKeysSection', () => ({ default: () => <section><h2>API</h2></section> }));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // The premium card animates in; happy-dom rejects animations cancelled on unmount.
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });

const DAY = 86400000;
let cleanup = null;

afterEach(async () => {
  if (cleanup) await cleanup();
  cleanup = null;
});

async function mountWithPlan(expiresInMs) {
  // Half-day offsets keep the rounded-up day count stable while the test runs.
  auth.isPremium = true;
  auth.profile = { displayName: 'דמו', plan: 'premium', planExpires: new Date(Date.now() + expiresInMs).toISOString() };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/profile']}>
        <LazyMotion features={domAnimation} strict>
          <ProfilePage />
        </LazyMotion>
      </MemoryRouter>,
    );
  });
  await act(async () => { await Promise.resolve(); });
  cleanup = async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  };
  return el;
}

describe('ProfilePage plan card', () => {
  it('rounds the days left up from the current time', async () => {
    const el = await mountWithPlan(19.5 * DAY);
    expect(el.textContent).toContain('Premium פעיל');
    expect(el.textContent).toContain('נשארו לך 20 ימים');
  });

  it('shows the expiry warning inside the last week', async () => {
    const el = await mountWithPlan(2.2 * DAY);
    expect(el.textContent).toContain('המנוי שלך נגמר עוד 3 ימים');
  });

  it('says tomorrow when one day is left', async () => {
    const el = await mountWithPlan(0.5 * DAY);
    expect(el.textContent).toContain('המנוי שלך נגמר מחר');
  });

  it('keeps the leaderboard opt-in row hidden', async () => {
    const el = await mountWithPlan(30 * DAY);
    expect(el.textContent).not.toContain('לוח מובילים');
  });
});
