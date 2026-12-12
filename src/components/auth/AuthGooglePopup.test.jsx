// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

vi.mock('../../services/authService', () => ({ loginWithGoogleIdToken: vi.fn() }));

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('AuthGooglePopup without a client id', () => {
  it('shows the missing-id error in its first render and loads no script', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { default: AuthGooglePopup } = await import('./AuthGooglePopup');
    const firstPaint = [];
    function Spy() {
      useEffect(() => { firstPaint.push(host.textContent); }, []);
      return null;
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<><AuthGooglePopup /><Spy /></>); });
    expect(firstPaint[0]).toContain('GOOGLE_CLIENT_ID חסר');
    expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  });
});
