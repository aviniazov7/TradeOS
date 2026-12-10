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
import { PUBLIC_THEME_KEY, themedShot } from './publicTheme';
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
const landingRoot = () => el.querySelector('[data-testid="landing-root"]');
const themeButton = () => el.querySelector('[data-testid="theme-toggle"]');
const shotSrcs = () => [...el.querySelectorAll('img[src^="/landing/"]')].map((i) => i.getAttribute('src'));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  auth.value = { user: null, loading: false };
  vi.unstubAllGlobals();
  localStorage.removeItem(PUBLIC_THEME_KEY);
});

describe('landing page', () => {
  it('shows the pitch, the features and both calls to action', async () => {
    await render(null, '/welcome');
    expect(el.querySelector('h1').textContent).toContain('יומן מסחר');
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
      // No ready-made question buttons; the chat box waits with its placeholder.
      expect(coach.querySelectorAll('button')).toHaveLength(0);
      expect(coach.querySelector('[data-testid="coach-draft"]').textContent).toBe('שאל את TradeAI…');
      expect(coach.querySelector('[data-testid="coach-composer"]').closest('[aria-hidden="true"]')).toBeTruthy();
      // The TradeAI avatar replaces the old spinning orb and stays still.
      const avatar = coach.querySelector('[data-testid="coach-avatar"]');
      expect(avatar).toBeTruthy();
      expect(avatar.dataset.still).toBe('true');
      expect(avatar.dataset.thinking).toBe('false');
      expect(avatar.classList.contains('agent-avatar--still')).toBe(true);
      expect(coach.innerHTML).not.toContain('conic-gradient');
    } finally {
      window.matchMedia = mm;
    }
  });

  it('types the question into the chat box, sends it, types the answer, then the next question', async () => {
    vi.useFakeTimers();
    const io = globalThis.IntersectionObserver;
    delete globalThis.IntersectionObserver;
    // Each step is its own timer set after a render, so advance in small steps.
    const tick = async (ms) => { for (let t = 0; t < ms; t += 20) await act(async () => { vi.advanceTimersByTime(20); }); };
    // Advance until a condition holds, at most `max` ms; returns the ms spent.
    const until = async (cond, max) => {
      let t = 0;
      while (!cond() && t < max) { await act(async () => { vi.advanceTimersByTime(20); }); t += 20; }
      expect(cond()).toBe(true);
      return t;
    };
    const q = (sel) => coach.querySelector(`[data-testid="${sel}"]`);
    let coach;
    try {
      await render(null, '/welcome');
      coach = el.querySelector('[data-testid="coach-demo"]');
      // Nothing is sent yet: an empty chat, and the box starts typing.
      expect(q('coach-question')).toBeNull();
      expect(q('coach-empty')).toBeTruthy();
      const thinking = () => q('coach-avatar').dataset.thinking;
      expect(q('coach-avatar').dataset.still).toBe('false');
      expect(thinking()).toBe('false');
      await tick(300);
      expect(thinking()).toBe('false');
      const draft = q('coach-draft').textContent;
      expect(draft.length).toBeGreaterThan(0);
      expect('איפה אני מפסיד הכי הרבה?'.startsWith(draft)).toBe(true);
      expect(q('coach-question')).toBeNull();
      // Typed in full, then sent: the bubble shows it and the box empties.
      await tick(2000);
      expect(q('coach-question').textContent).toBe('איפה אני מפסיד הכי הרבה?');
      expect(q('coach-draft').textContent).toBe('שאל את TradeAI…');
      expect(q('coach-empty')).toBeNull();
      expect(q('coach-thinking')).toBeTruthy();
      // The avatar looks around while it thinks and while it types the answer.
      expect(thinking()).toBe('true');
      await tick(1200);
      const partial = q('coach-answer').textContent.length;
      expect(thinking()).toBe('true');
      await tick(4000);
      // The answer is ready: back to the calm state.
      expect(thinking()).toBe('false');
      expect(q('coach-answer').textContent.length).toBeGreaterThan(partial);
      expect(q('coach-chart')).toBeTruthy();
      // After a pause of about 4 seconds, the next question is typed into the box.
      const paused = await until(() => !q('coach-question'), 8000);
      await tick(200);
      const next = q('coach-draft').textContent;
      expect(next.length).toBeGreaterThan(0);
      expect('מה הנכס הכי רווחי שלי?'.startsWith(next)).toBe(true);
      await until(() => !!q('coach-question'), 3000);
      expect(q('coach-question').textContent).toBe('מה הנכס הכי רווחי שלי?');
      expect(paused).toBeGreaterThan(0);
    } finally {
      globalThis.IntersectionObserver = io;
      vi.useRealTimers();
    }
  });

  it('starts dark, even when the app theme is light', async () => {
    document.documentElement.classList.add('light');
    try {
      await render(null, '/welcome');
      expect(landingRoot().getAttribute('data-theme')).toBe('dark');
      expect(themeButton().getAttribute('aria-label')).toBe('מעבר למצב יום');
      expect(shotSrcs().some((s) => s.includes('-light'))).toBe(false);
    } finally {
      document.documentElement.classList.remove('light');
    }
  });

  it('switches to day mode from the nav, screenshots included, and remembers it', async () => {
    await render(null, '/welcome');
    await act(async () => { themeButton().click(); });
    expect(landingRoot().getAttribute('data-theme')).toBe('light');
    expect(themeButton().getAttribute('aria-label')).toBe('מעבר למצב לילה');
    expect(localStorage.getItem(PUBLIC_THEME_KEY)).toBe('light');
    // Laptop, hero phone, browser window, two phones, two closing cards.
    expect(shotSrcs()).toHaveLength(7);
    expect(shotSrcs().every((s) => s.endsWith('-light.webp'))).toBe(true);

    await act(async () => { themeButton().click(); });
    expect(landingRoot().getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(PUBLIC_THEME_KEY)).toBe('dark');
    expect(shotSrcs().some((s) => s.includes('-light'))).toBe(false);
  });

  it('shows the day-mode exchange logos in day mode', async () => {
    localStorage.setItem(PUBLIC_THEME_KEY, 'light');
    await render(null, '/welcome');
    const logo = (name) => [...el.querySelectorAll('[data-testid="connection-chip"]')]
      .find((c) => c.textContent.includes(name)).querySelector('img').getAttribute('src');
    expect(logo('OKX')).toBe('/logos/exchanges/okx-on-light.svg');
    expect(logo('Bybit')).toBe('/logos/exchanges/bybit-on-light.png');
  });

  it('opens in day mode when the visitor chose it before', async () => {
    localStorage.setItem(PUBLIC_THEME_KEY, 'light');
    await render(null, '/welcome');
    expect(landingRoot().getAttribute('data-theme')).toBe('light');
    expect(el.querySelector('[data-testid="laptop-frame"] img').getAttribute('src')).toBe('/landing/stats-desktop-light.webp');
    // The tabs keep the day-mode screenshot too.
    await act(async () => { el.querySelectorAll('#inside [role="tab"]')[1].click(); });
    expect(el.querySelector('[data-testid="browser-frame"] img').getAttribute('src'))
      .toBe(themedShot(LANDING_SHOWCASE[1].src, 'light'));
  });

  it('still switches when storage is blocked, and starts dark', async () => {
    const blocked = () => { throw new Error('blocked'); };
    const getItem = vi.fn(blocked);
    const setItem = vi.fn(blocked);
    vi.stubGlobal('localStorage', { getItem, setItem, removeItem() {} });
    await render(null, '/welcome');
    expect(getItem).toHaveBeenCalledWith(PUBLIC_THEME_KEY);
    expect(landingRoot().getAttribute('data-theme')).toBe('dark');
    await act(async () => { themeButton().click(); });
    expect(setItem).toHaveBeenCalledWith(PUBLIC_THEME_KEY, 'light');
    expect(landingRoot().getAttribute('data-theme')).toBe('light');
  });

  it('maps each screenshot to its day-mode twin', () => {
    expect(themedShot('/landing/stats-desktop.webp', 'light')).toBe('/landing/stats-desktop-light.webp');
    expect(themedShot('/landing/stats-desktop.webp', 'dark')).toBe('/landing/stats-desktop.webp');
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

  it('draws the laptop with a thin bezel, under 1% of its width at the sides', async () => {
    await render(null, '/welcome');
    const bezel = el.querySelector('[data-testid="laptop-bezel"]').className.split(' ');
    const pct = (prefix) => Number(bezel.find((c) => c.startsWith(prefix))?.match(/\[([\d.]+)%\]/)?.[1]);
    expect(pct('p-[')).toBeLessThan(1);
    expect(pct('pb-[')).toBeLessThan(1.5);
  });

  it('pins the laptop on scroll, starting tilted back and small', async () => {
    await render(null, '/welcome');
    const stage = el.querySelector('[data-testid="hero-stage"]');
    expect(stage.dataset.motion).toBe('scroll');
    expect(stage.firstElementChild.className).toContain('sticky');
    const laptop = stage.querySelector('[aria-label="TradeOS במחשב ובטלפון"]');
    expect(laptop.style.transform).toContain('rotateX(16deg)');
    expect(laptop.style.transform).toContain('scale(0.86)');
  });

  it('straightens and grows the laptop as the page scrolls past it', async () => {
    await render(null, '/welcome');
    const stage = el.querySelector('[data-testid="hero-stage"]');
    const laptop = stage.querySelector('[aria-label="TradeOS במחשב ובטלפון"]');
    // Scrolled 3000px: the stage, 500px down at first, is now far above.
    stage.getBoundingClientRect = () => ({ top: -2500, height: 1000 });
    vi.stubGlobal('scrollY', 3000);
    await act(async () => {
      window.dispatchEvent(new Event('scroll'));
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(laptop.style.transform).toContain('rotateX(0deg)');
    expect(laptop.style.transform).not.toContain('scale(0.86)');
  });

  it('shows a still laptop when the visitor prefers reduced motion', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    await render(null, '/welcome');
    const stage = el.querySelector('[data-testid="hero-stage"]');
    expect(stage.dataset.motion).toBe('static');
    expect(stage.firstElementChild.className).not.toContain('sticky');
    expect(stage.querySelector('[aria-label="TradeOS במחשב ובטלפון"]').style.transform).toBe('');
    window.dispatchEvent(new Event('scroll'));
    expect(stage.querySelector('[aria-label="TradeOS במחשב ובטלפון"]').style.transform).toBe('');
  });

  it('draws iPhones: corners in proportion, a status bar, an island and no side buttons', async () => {
    await render(null, '/welcome');
    const phones = [...el.querySelectorAll('[data-testid="phone-frame"]')];
    expect(phones).toHaveLength(3);
    for (const phone of phones) {
      // Fixed-pixel corners turned a small phone into a pill; the corners are
      // percentages now (happy-dom drops elliptical radii, so check the classes).
      const layers = [phone, ...phone.querySelectorAll('*')];
      expect(layers.some((n) => /rounded-\[\d+px\]/.test(n.getAttribute('class') || ''))).toBe(false);
      expect(phone.querySelector('[data-testid="phone-status-bar"]').textContent).toContain('9:41');
      expect(phone.querySelector('.rounded-full.bg-black')).not.toBeNull();
      // Nothing sticks out of the frame's sides.
      expect(phone.querySelector('.right-full, .left-full')).toBeNull();
    }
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
    expect(LANDING_CONNECTIONS.map((c) => c.name)).toContain('Interactive Brokers');
    const chips = [...el.querySelectorAll('[data-testid="connection-chip"]')];
    expect(chips).toHaveLength(LANDING_CONNECTIONS.length + 1);
    for (const c of LANDING_CONNECTIONS) expect(text()).toContain(c.name);
    expect(chips.at(-1).textContent).toContain('CSV');
  });

  it('shows Interactive Brokers as a connection, not a file import', async () => {
    await render(null, '/welcome');
    const ibkr = [...el.querySelectorAll('[data-testid="connection-chip"]')]
      .find((chip) => chip.textContent.includes('Interactive Brokers'));
    expect(ibkr.textContent).toContain('חיבור Flex');
    expect(ibkr.textContent).not.toContain('XML');
    expect(text()).not.toContain('מקובץ של MetaTrader או Interactive Brokers');
    expect(text()).toContain('הסנכרון מביא את השנה האחרונה');
  });

  it('labels every way in as a connection or a file, the same words everywhere', async () => {
    await render(null, '/welcome');
    const chips = [...el.querySelectorAll('[data-testid="connection-chip"]')];
    for (const chip of chips) expect(chip.textContent).toMatch(/חיבור (API|ארנק|Flex)|קובץ (CSV|HTML)/);
    // Exchanges import up to 90 days on connect, then propose new trades.
    expect(text()).toContain('עד 90 ימים אחורה');
    expect(text()).toContain('מוצעות לייבוא');
    expect(text()).not.toContain('נכנסות ליומן לבד');
    // One word for the traded instrument across the page.
    expect(text()).not.toContain('לפי צמד');
    expect(text()).toContain('לפי נכס');
  });

  it('names the metrics the way the stats screen does, with one breakdown order', () => {
    const metrics = LANDING_FEATURES.find((f) => f.title === 'מדדים ונתונים');
    expect(metrics).toBeTruthy();
    expect(LANDING_FEATURES.some((f) => f.title === 'מדדים ופילוחים')).toBe(false);
    // Same labels as the stats screen shown in the first showcase.
    expect(metrics.text).toContain('מקדם רווח');
    expect(metrics.text).toContain('ירידה מקסימלית');
    expect(LANDING_SHOWCASE[0].text).toContain('מקדם רווח');
    expect(LANDING_SHOWCASE[0].text).toContain('ירידה מקסימלית');
    const all = [...LANDING_FEATURES, ...LANDING_STEPS, ...LANDING_SHOWCASE].map((x) => x.text).join(' ');
    for (const word of ['פקטור רווח', 'דראודאון', 'פילוח']) expect(all).not.toContain(word);
    // Every breakdown list uses the same order.
    const order = 'לפי נכס, אסטרטגיה, סשן וכיוון';
    expect(metrics.text).toContain(order);
    expect(LANDING_STEPS[2].text).toContain(order);
  });

  it('drops the slogan headlines and the motivational closer', async () => {
    await render(null, '/welcome');
    for (const old of [
      'כל עסקה. כל החלטה.', 'מבט עמוק יותר', 'כל המספרים. במבט אחד.', 'כבר שם.', 'בלי הרעש',
      'שאלות טובות', 'ברור יותר', 'הזדמנות ללמוד', 'שאפשר לסמוך עליה', 'שמחבר בין העסקאות', 'ומשדרגים רק אם',
    ]) expect(text()).not.toContain(old);
    expect(el.querySelector('h1').textContent).toContain('לקריפטו, פורקס, זהב ומדדים');
    expect(text()).toContain('שמרכז את העסקאות שלך ומראה מה באמת עובד');
    expect(text()).toContain('לא ייעוץ השקעות');
    expect(document.title).toBe('TradeOS - יומן מסחר בעברית');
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

  it('ships every screenshot it shows, in both themes', () => {
    const srcs = new Set([
      ...LANDING_SHOWCASE.map((s) => s.src),
      '/landing/login-phone.webp',
      '/landing/stats-phone.webp',
      '/landing/journal-phone.webp',
    ]);
    for (const src of srcs) {
      for (const theme of ['dark', 'light']) {
        const file = themedShot(src, theme);
        expect(existsSync(resolve(cwd(), 'public', file.slice(1))), file).toBe(true);
      }
    }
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

  it('has no long dashes and no credit-card line on the public pages', async () => {
    await render(null, '/welcome');
    expect(text()).not.toMatch(/[\u2013\u2014]/);
    expect(LANDING_FAQ.map((f) => f.a).join(' ')).not.toContain('כרטיס אשראי');
    expect(text()).not.toContain('מערכת ההפעלה');
    await act(async () => { root.unmount(); });
    el.remove();
    await render(null, '/demo');
    expect(text()).not.toMatch(/[\u2013\u2014]/);
  });

  it('invites the visitor to open an account, without the import line', async () => {
    await render(null, '/demo');
    const cta = [...el.querySelectorAll('section')].find((s) => s.textContent.includes('עכשיו עם העסקאות שלך.'));
    expect(cta.querySelector('p').textContent).toBe('פתיחת חשבון בחינם.');
    expect(cta.textContent).not.toContain('MetaTrader');
    expect(cta.textContent).not.toContain('בכמה דקות');
  });

  it('shares the day/night choice with the landing page', async () => {
    localStorage.setItem(PUBLIC_THEME_KEY, 'light');
    await render(null, '/demo');
    const page = el.querySelector('[dir="rtl"]');
    expect(page.getAttribute('data-theme')).toBe('light');
    await act(async () => { themeButton().click(); });
    expect(page.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(PUBLIC_THEME_KEY)).toBe('dark');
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
    expect(el.querySelector('h1').textContent).toContain('יומן מסחר');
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
