// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

const auth = vi.hoisted(() => ({ user: null, loading: true }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../shared/OfflineScreen', () => ({ default: () => <p>offline-screen</p> }));
vi.mock('../shared/LoadingSpinner', () => ({ default: () => <p>spinner</p> }));

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
  auth.user = null;
  auth.loading = true;
});

function setOnline(online) {
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
}

async function render() {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => {
    root.render(<MemoryRouter><ProtectedRoute><p>app</p></ProtectedRoute></MemoryRouter>);
  });
}
const text = () => host.textContent;

describe('ProtectedRoute offline grace period', () => {
  it('shows the offline screen, then falls through after 2.5 s', async () => {
    vi.useFakeTimers();
    setOnline(false);
    await render();
    expect(text()).toBe('offline-screen');
    await act(async () => { vi.advanceTimersByTime(2499); });
    expect(text()).toBe('offline-screen');
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(text()).toBe('spinner');
  });

  it('gives a new offline spell its own grace period', async () => {
    vi.useFakeTimers();
    setOnline(false);
    await render();
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(text()).toBe('spinner');
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(text()).toBe('spinner');
    await act(async () => { window.dispatchEvent(new Event('offline')); });
    expect(text()).toBe('offline-screen');
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(text()).toBe('spinner');
  });

  it('shows the app once signed in', async () => {
    vi.useFakeTimers();
    setOnline(true);
    auth.user = { uid: 'u1' };
    auth.loading = false;
    await render();
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(text()).toBe('app');
  });
});
