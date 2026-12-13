// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from './LoginPage';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'u1@example.com' },
    loginWithGoogle: vi.fn(),
    registerWithEmail: vi.fn(),
    loginWithEmail: vi.fn(),
    resetPassword: vi.fn(),
  }),
}));

vi.mock('../../services/authService', () => ({
  preloadPopupResolver: vi.fn(),
}));

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{`${loc.pathname}${loc.search}`}</div>;
}

let cleanup = null;

async function landAfterLogin(redirect) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const entry = `/login?redirect=${encodeURIComponent(redirect)}`;
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  cleanup = async () => { await act(async () => { root.unmount(); }); el.remove(); };
  return document.querySelector('[data-testid="where"]')?.textContent;
}

describe('LoginPage ?redirect= after sign-in', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });
  afterEach(async () => {
    if (cleanup) await cleanup();
    cleanup = null;
  });

  it('returns a signed-in user to the in-app path', async () => {
    expect(await landAfterLogin('/redeem/ABC123?x=1')).toBe('/redeem/ABC123?x=1');
  });

  it('sends a backslash path home instead of trying to navigate to it', async () => {
    expect(await landAfterLogin('/\\evil.example')).toBe('/');
  });

  it('sends a path with a tab home', async () => {
    expect(await landAfterLogin('/\t/evil.example')).toBe('/');
  });

  it('sends a protocol-relative URL home', async () => {
    expect(await landAfterLogin('//evil.example')).toBe('/');
  });
});
