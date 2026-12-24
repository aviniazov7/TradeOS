// @vitest-environment happy-dom
import { act } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { BookOpen } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';
import PageHeader from '../shared/PageHeader';
import { OPEN_ACCESSIBILITY } from '../../utils/accessibilityMenu';

vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ activeJournal: null, journals: [] }),
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'u1', displayName: 'Avi' },
    profile: { displayName: 'Avi', settings: { assetClasses: ['crypto'] } },
    isAdmin: false,
  }),
}));

vi.mock('../../hooks/useWorkerQuotes', () => ({
  useWorkerQuotes: () => ({ prices: {}, loading: false, failed: false, retry: () => {} }),
}));

vi.mock('../../services/coingeckoApi', () => ({
  fetchPrices: vi.fn(async () => ({})),
}));

const JOURNAL_TABS = [
  { id: 'trades', label: 'עסקאות', mobileLabel: 'עסקאות', count: 113 },
  { id: 'exchange', label: 'בורסה', mobileLabel: 'בורסה' },
  { id: 'analytics', label: 'אנליטיקה', mobileLabel: 'אנליטיקה' },
  { id: 'calendar', label: 'לוח שנה', mobileLabel: 'לוח שנה' },
];

function shell(node) {
  return (
    <MemoryRouter initialEntries={['/journal?tab=analytics']}>
      <LazyMotion features={domAnimation} strict>
        {node}
      </LazyMotion>
    </MemoryRouter>
  );
}

async function mount(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(shell(node)); });
  return {
    html: el.innerHTML,
    cleanup: async () => {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('mobile chrome', () => {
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
  });

  it('keeps the side menu to one journal row', async () => {
    const view = await mount(<Sidebar mobileOpen onClose={() => {}} />);
    const nav = document.querySelector('nav[aria-label="תפריט ראשי"]');
    const journal = [...nav.querySelectorAll('a')].filter((a) => a.getAttribute('href') === '/journal');
    expect(journal).toHaveLength(1);
    expect(journal[0].textContent).toContain('יומן מסחר');
    const holdings = nav.querySelector('a[href="/portfolio"]');
    expect(holdings.textContent).toContain('החזקות');
    expect(holdings.textContent).not.toContain('תיק');
    expect(nav.textContent).not.toContain('תיק');
    expect(nav.querySelector('a[href="/journal?tab=analytics"]')).toBeNull();
    expect(nav.querySelector('a[href="/journal?tab=calendar"]')).toBeNull();
    expect(nav.querySelector('a[href="/journal?tab=exchange"]')).toBeNull();
    expect(nav.textContent).not.toContain('חיבור בורסה');
    expect(nav.textContent).not.toContain('חיבור בורסאות');
    expect(nav.textContent).not.toContain('מנוע ויקוף');
    expect(nav.querySelector('a[href="/scanner"]')).toBeNull();
    await view.cleanup();
  });

  it('opens the accessibility menu from the side menu, and closes the side menu', async () => {
    const onClose = vi.fn();
    const opened = vi.fn();
    window.addEventListener(OPEN_ACCESSIBILITY, opened);
    const view = await mount(<Sidebar mobileOpen onClose={onClose} />);
    await act(async () => { [...document.querySelectorAll('aside button')].find((node) => node.textContent.trim() === 'נגישות').click(); });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
    window.removeEventListener(OPEN_ACCESSIBILITY, opened);
    await view.cleanup();
  });

  it('centers the TradeOS mark on the phone header and keeps the ticker row', async () => {
    const view = await mount(<Header onToggleSidebar={() => {}} sidebarOpen={false} />);
    const brand = document.querySelector('[data-testid="header-brand"]');
    expect(brand).toBeTruthy();
    expect(brand.className).toContain('md:hidden');
    expect(brand.className).toContain('left-1/2');
    expect(brand.getAttribute('href')).toBe('/');
    expect(brand.textContent).toContain('TradeOS');
    expect(brand.querySelector('svg')).toBeTruthy();
    // The small mark has no tagline under the name.
    expect(brand.textContent).not.toContain('יומן מסחר');
    const ticker = document.querySelector('[data-testid="mobile-ticker"]');
    expect(ticker.className).toContain('md:hidden');
    expect(ticker.textContent.length).toBeGreaterThan(0);
    expect(brand.compareDocumentPosition(ticker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The glass is drawn again with every scroll, so the moving prices are not inside it.
    const glass = document.querySelector('[data-testid="header-glass"]');
    expect(glass.style.backdropFilter || glass.style.webkitBackdropFilter).toBeTruthy();
    expect(glass.children).toHaveLength(0);
    for (let node = ticker; node; node = node.parentElement) expect(node.style.backdropFilter || '').toBe('');
    const desktopTicker = [...document.querySelectorAll('header div')].find((el) => el.className.includes('hidden') && el.className.includes('md:block'));
    expect(desktopTicker).toBeTruthy();
    expect(desktopTicker.contains(brand)).toBe(false);
    await view.cleanup();
  });

  it('shows every journal tab in a wrapping control on phones', async () => {
    const view = await mount(
      <PageHeader
        icon={BookOpen}
        title="יומן המסחר"
        compactMobile
        tabs={{ tabs: JOURNAL_TABS, value: 'exchange', onChange: () => {} }}
        actions={<button type="button" aria-label="עסקה חדשה">+</button>}
      />,
    );
    const phone = document.querySelector('[data-testid="mobile-tabs"]');
    const title = document.querySelector('h1');
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(phone.getAttribute('dir')).toBe('rtl');
    expect(phone.className).toContain('md:hidden');
    expect(phone.className).toContain('mt-1');
    expect(phone.className).toContain('p-0.5');
    expect(phone.className).toContain('sm:mt-2');
    expect(phone.className).toContain('sm:p-1');
    expect(phone.className).toContain('overflow-x-hidden');
    expect(phone.className).not.toContain('overflow-x-auto');
    expect(title.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const list = phone.querySelector('[role="tablist"]');
    expect(list.className).toContain('grid');
    expect(list.className).toContain('grid-cols-4');
    expect(list.className).not.toContain('flex-nowrap');
    expect(list.className).not.toContain('grid-cols-6');
    const tabs = [...phone.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent.replace(/\s+/g, ''))).toEqual(['עסקאות113', 'בורסה', 'אנליטיקה', 'לוחשנה']);
    tabs.forEach((tab) => {
      expect(tab.className).not.toContain('col-span-');
      expect(tab.className).toContain('h-7');
      expect(tab.className).toContain('sm:min-h-9');
    });
    const titleRow = title.parentElement.parentElement.parentElement;
    expect(titleRow.className).toContain('gap-y-1');
    expect(titleRow.className).toContain('sm:gap-2');
    const active = phone.querySelector('[aria-selected="true"]');
    expect(active.textContent).toBe('בורסה');
    expect(active.className).toContain('text-accent-primary');
    expect(active.className).toContain('bg-accent-primary/15');
    const desktop = document.querySelector('.hidden.md\\:block [role="tablist"]');
    expect(desktop).toBeTruthy();
    expect(phone.contains(desktop)).toBe(false);
    expect([...desktop.querySelectorAll('[role="tab"]')].map((t) => t.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'עסקאות113', 'בורסה', 'אנליטיקה', 'לוח שנה',
    ]);
    await view.cleanup();
  });

  it('keeps a three-tab journal on one phone row', async () => {
    const tabs = [JOURNAL_TABS[0], JOURNAL_TABS[2], JOURNAL_TABS[3]];
    const view = await mount(
      <PageHeader
        icon={BookOpen}
        title="יומן המסחר"
        compactMobile
        tabs={{ tabs, value: 'calendar', onChange: () => {} }}
      />,
    );
    const list = document.querySelector('[data-testid="mobile-tabs"] [role="tablist"]');
    expect(list.className).toContain('grid-cols-3');
    expect(list.className).not.toContain('grid-cols-6');
    const buttons = [...list.querySelectorAll('[role="tab"]')];
    expect(buttons.map((t) => t.textContent.replace(/\s+/g, ''))).toEqual([
      'עסקאות113', 'אנליטיקה', 'לוחשנה',
    ]);
    buttons.forEach((tab) => {
      expect(tab.className).not.toContain('col-span-');
    });
    expect(list.querySelector('[aria-selected="true"]').textContent).toBe('לוח שנה');
    await view.cleanup();
  });

  it('puts header stats in the gap beside the title and under the phone tabs', async () => {
    const tabs = [JOURNAL_TABS[0], JOURNAL_TABS[2], JOURNAL_TABS[3]];
    const view = await mount(
      <PageHeader
        icon={BookOpen}
        title="יומן המסחר"
        titleAside={<span data-testid="switcher">Vantage</span>}
        compactMobile
        center={<div data-testid="stats">עסקאות</div>}
        tabs={{ tabs, value: 'trades', onChange: () => {} }}
      />,
    );
    const copies = [...document.querySelectorAll('[data-testid="stats"]')];
    expect(copies).toHaveLength(2);
    const desktop = copies.map((el) => el.parentElement).find((el) => el.classList.contains('hidden') && el.classList.contains('md:flex'));
    const phone = copies.map((el) => el.parentElement).find((el) => el.classList.contains('md:hidden') && !el.classList.contains('hidden'));
    const title = document.querySelector('h1');
    const switcher = document.querySelector('[data-testid="switcher"]');
    const desktopTabs = document.querySelector('.hidden.md\\:block [role="tablist"]');
    const phoneTabs = document.querySelector('[data-testid="mobile-tabs"]');
    const following = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(desktop).toBeTruthy();
    expect(phone).toBeTruthy();
    expect(title.compareDocumentPosition(switcher) & following).toBeTruthy();
    expect(switcher.compareDocumentPosition(desktop) & following).toBeTruthy();
    const aside = document.querySelector('[data-testid="mobile-title-aside"]');
    expect(aside.className).toContain('col-span-3');
    expect(aside.className).toContain('row-start-2');
    expect(aside.className).toContain('w-full');
    expect(aside.className).toContain('sm:w-auto');
    expect(aside.className).toContain('sm:row-auto');
    const actionRow = document.querySelector('.hidden.md\\:block')?.parentElement;
    expect(actionRow.className).toContain('col-start-3');
    expect(actionRow.className).toContain('row-start-1');
    expect(title.parentElement.className).toContain('row-start-1');
    expect(desktop.compareDocumentPosition(desktopTabs) & following).toBeTruthy();
    expect(desktopTabs.contains(desktop)).toBe(false);
    expect(phoneTabs.compareDocumentPosition(phone) & following).toBeTruthy();
    expect(phoneTabs.contains(phone)).toBe(false);
    await view.cleanup();
  });
});
