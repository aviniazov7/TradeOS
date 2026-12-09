// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const auth = vi.hoisted(() => ({ value: { user: null, loading: false } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth.value }));
// Bundled coin marks only; keep the test off the network.
vi.mock('../shared/CoinIcon', () => ({ default: ({ pair }) => <span data-testid="coin">{pair}</span> }));

import LandingPage from './LandingPage';
import { LANDING_FEATURES, LANDING_STEPS } from './landingContent';
import DemoPage from './DemoPage';
import ProtectedRoute from '../auth/ProtectedRoute';

let root;
let el;
async function render(ui, path = '/') {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/demo" element={<DemoPage />} />
          <Route path="/login" element={<div data-testid="login-page" />} />
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

const hrefs = () => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
const text = () => el.textContent;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  auth.value = { user: null, loading: false };
});

describe('landing page', () => {
  it('shows the pitch, the features and both calls to action', async () => {
    await render(null, '/welcome');
    expect(el.querySelector('h1').textContent).toContain('כל עסקה');
    for (const f of LANDING_FEATURES) expect(text()).toContain(f.title);
    for (const s of LANDING_STEPS) expect(text()).toContain(s.title);
    expect(hrefs()).toContain('/login?mode=register');
    expect(hrefs()).toContain('/demo');
    expect(hrefs()).toContain('/accessibility');
    expect(el.querySelector('[data-testid="equity-spark"]')).toBeTruthy();
  });

  it('has no decorative icons, only the brand mark', async () => {
    await render(null, '/welcome');
    // BrandMark is the one svg in the nav, plus the preview's equity line.
    const svgs = [...el.querySelectorAll('svg')];
    expect(svgs.length).toBe(2);
    expect(svgs.filter((s) => s.dataset.testid === 'equity-spark')).toHaveLength(1);
  });

  it('sends a signed-in user to the app', async () => {
    auth.value = { user: { uid: 'u1' }, loading: false };
    await render(<div data-testid="app-home" />, '/welcome');
    expect(el.querySelector('[data-testid="app-home"]')).toBeTruthy();
  });
});

describe('public demo', () => {
  it('renders the sample journal with a demo banner and no sign-in', async () => {
    await render(null, '/demo');
    expect(el.querySelector('[data-testid="demo-banner"]').textContent).toContain('נתונים לדוגמה');
    expect(text()).toContain('יומן לדוגמה');
    expect(text()).toContain('פקטור רווח');
    expect(text()).toContain('דראודאון מקסימלי');
    expect(text()).toContain('לונג מול שורט');
    expect(el.querySelectorAll('section[aria-labelledby="recent-title"] li')).toHaveLength(8);
    expect(hrefs()).toContain('/login?mode=register');
  });

  it('switches period from the tabs', async () => {
    await render(null, '/demo');
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['שבוע', 'חודש', 'הכל']);
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(text()).toContain('64 עסקאות');
    await act(async () => { tabs[1].click(); });
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(text()).not.toContain('64 עסקאות');
  });
});

describe('logged-out home', () => {
  it('sends a logged-out visit to "/" to the landing page', async () => {
    await render(<ProtectedRoute><div data-testid="app-home" /></ProtectedRoute>, '/');
    expect(el.querySelector('h1').textContent).toContain('כל עסקה');
    expect(el.querySelector('[data-testid="app-home"]')).toBeNull();
  });

  it('still sends deep links to login', async () => {
    await render(<ProtectedRoute><div data-testid="app-page" /></ProtectedRoute>, '/journal');
    expect(el.querySelector('[data-testid="login-page"]')).toBeTruthy();
  });

  it('keeps a home link with a query on the login path', async () => {
    await render(<ProtectedRoute><div data-testid="app-page" /></ProtectedRoute>, '/?tab=x');
    expect(el.querySelector('[data-testid="login-page"]')).toBeTruthy();
  });
});
