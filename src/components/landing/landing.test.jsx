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
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import {
  LANDING_CONNECTIONS, LANDING_FAQ, LANDING_FEATURES, LANDING_SHOWCASE, LANDING_STEPS,
} from './landingContent';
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
  });

  it('has no free-to-start badge above the headline', async () => {
    await render(null, '/welcome');
    const hero = el.querySelector('h1').parentElement;
    expect(hero.textContent).not.toContain('חינם להתחלה');
    expect(hero.textContent).not.toContain('כרטיס אשראי');
  });

  it('shows the TradeAI preview next to the features, answering from the demo book', async () => {
    const mm = window.matchMedia;
    // Reduced motion: the answer is shown whole, no timers.
    window.matchMedia = (q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} });
    try {
      await render(null, '/welcome');
      const coach = el.querySelector('[data-testid="coach-demo"]');
      expect(coach.closest('section').querySelector('#features-title')).toBeTruthy();
      expect(coach.querySelector('[data-testid="coach-question"]').textContent).toBe('איפה אני מפסיד הכי הרבה?');
      expect(coach.querySelector('[data-testid="coach-answer"]').textContent).toContain('עסקאות');
      expect(coach.querySelector('[data-testid="coach-chart"]')).toBeTruthy();
      const chips = [...coach.querySelectorAll('button[aria-pressed]')];
      expect(chips).toHaveLength(3);
      await act(async () => { chips[2].click(); });
      expect(chips[2].getAttribute('aria-pressed')).toBe('true');
      expect(coach.querySelector('[data-testid="coach-question"]').textContent).toBe('איזו אסטרטגיה מצליחה?');
    } finally {
      window.matchMedia = mm;
    }
  });

  it('types the answer out and moves to the next prompt on its own', async () => {
    vi.useFakeTimers();
    const io = globalThis.IntersectionObserver;
    delete globalThis.IntersectionObserver;
    try {
      await render(null, '/welcome');
      const coach = el.querySelector('[data-testid="coach-demo"]');
      expect(coach.querySelector('[data-testid="coach-question"]').textContent).toBe('איפה אני מפסיד הכי הרבה?');
      expect(coach.querySelector('[data-testid="coach-answer"]')).toBeNull();
      await act(async () => { vi.advanceTimersByTime(700); });
      expect(coach.querySelector('[data-testid="coach-thinking"]')).toBeTruthy();
      await act(async () => { vi.advanceTimersByTime(1200); });
      const partial = coach.querySelector('[data-testid="coach-answer"]').textContent.length;
      for (let i = 0; i < 200; i++) await act(async () => { vi.advanceTimersByTime(20); });
      expect(coach.querySelector('[data-testid="coach-answer"]').textContent.length).toBeGreaterThan(partial);
      expect(coach.querySelector('[data-testid="coach-chart"]')).toBeTruthy();
      await act(async () => { vi.advanceTimersByTime(4300); });
      expect(coach.querySelector('[data-testid="coach-question"]').textContent).toBe('מה הנכס הכי רווחי שלי?');
    } finally {
      globalThis.IntersectionObserver = io;
      vi.useRealTimers();
    }
  });

  it('is always dark, whatever the app theme is', async () => {
    await render(null, '/welcome');
    expect(el.querySelector('[dir="rtl"]').getAttribute('data-theme')).toBe('dark');
  });

  it('shows the app on a laptop with the login screen on a phone', async () => {
    await render(null, '/welcome');
    const laptop = el.querySelector('[data-testid="laptop-frame"]');
    expect(laptop.querySelector('img').getAttribute('src')).toBe('/landing/stats-desktop.webp');
    const heroPhone = el.querySelector('[data-testid="hero-phone"]');
    // The wrapper, not the frame, is absolute: the frame is position:relative.
    expect(heroPhone.className).toContain('absolute');
    expect(heroPhone.querySelector('[data-testid="phone-frame"] img').getAttribute('src')).toBe('/landing/login-phone.webp');
    for (const img of el.querySelectorAll('img')) expect(img.getAttribute('alt')).not.toBeNull();
  });

  it('shows two same-size phones with different screens', async () => {
    await render(null, '/welcome');
    const phones = [...el.querySelectorAll('[data-testid="phone-pair"] [data-testid="phone-frame"]')];
    expect(phones.map((p) => p.querySelector('img').getAttribute('src'))).toEqual([
      '/landing/stats-phone.webp',
      '/landing/journal-phone.webp',
    ]);
    const size = (p) => p.className.split(' ').filter((c) => /^(w-|max-w-)/.test(c)).join(' ');
    expect(size(phones[0])).toBe(size(phones[1]));
  });

  it('switches the browser-window screenshot from the tabs', async () => {
    await render(null, '/welcome');
    const tabs = [...el.querySelectorAll('#inside [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(LANDING_SHOWCASE.map((s) => s.tab));
    const shot = () => el.querySelector('[data-testid="browser-frame"] img').getAttribute('src');
    expect(shot()).toBe(LANDING_SHOWCASE[0].src);
    await act(async () => { tabs[2].click(); });
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(shot()).toBe(LANDING_SHOWCASE[2].src);
    expect(text()).toContain(LANDING_SHOWCASE[2].title);
  });

  it('lists every way to bring trades in, plus any broker by CSV', async () => {
    await render(null, '/welcome');
    const chips = [...el.querySelectorAll('[data-testid="connection-chip"]')];
    expect(chips).toHaveLength(LANDING_CONNECTIONS.length + 1);
    for (const c of LANDING_CONNECTIONS) expect(text()).toContain(c.name);
    expect(chips.at(-1).textContent).toContain('CSV');
  });

  it('has an FAQ with the first answer open', async () => {
    await render(null, '/welcome');
    const items = [...el.querySelectorAll('#faq details')];
    expect(items).toHaveLength(LANDING_FAQ.length);
    expect(items[0].open).toBe(true);
    expect(items.slice(1).every((d) => !d.open)).toBe(true);
    for (const f of LANDING_FAQ) expect(text()).toContain(f.q);
  });

  it('keeps only one FAQ answer open at a time', async () => {
    await render(null, '/welcome');
    const items = () => [...el.querySelectorAll('#faq details')];
    const openIdx = () => items().map((d, i) => (d.open ? i : -1)).filter((i) => i >= 0);
    await act(async () => { items()[2].querySelector('summary').click(); });
    expect(openIdx()).toEqual([2]);
    await act(async () => { items()[4].querySelector('summary').click(); });
    expect(openIdx()).toEqual([4]);
    // Clicking the open one closes it.
    await act(async () => { items()[4].querySelector('summary').click(); });
    expect(openIdx()).toEqual([]);
  });

  it('links the nav to the page sections', async () => {
    await render(null, '/welcome');
    for (const id of ['inside', 'connect', 'faq']) {
      expect(hrefs()).toContain(`#${id}`);
      expect(el.querySelector(`#${id}`)).toBeTruthy();
    }
  });

  it('ships every screenshot it shows', () => {
    const srcs = new Set([
      ...LANDING_SHOWCASE.map((s) => s.src),
      '/landing/login-phone.webp',
      '/landing/stats-phone.webp',
      '/landing/journal-phone.webp',
    ]);
    for (const src of srcs) expect(existsSync(resolve(cwd(), 'public', src.slice(1)))).toBe(true);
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
