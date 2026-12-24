import { useLayoutEffect, useRef, useState, useCallback } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { m } from 'framer-motion';
import {
  LayoutDashboard,
  BookOpen,
  Activity,
  Bot,
  Plus,
} from 'lucide-react';

// The bottom bar holds the DAILY quick-access screens (Hebrew labels, matching
// the sidebar), split around a centre "+" that opens the new-trade form.
// Backtest / plans / portfolio stay one tap away in the menu (header burger).
//   match — extra path prefixes that light the tab up (pages living under it)
const mobileItems = [
  { to: '/', label: 'בית', icon: LayoutDashboard, match: ['/weekly'] },
  { to: '/journal', label: 'יומן', icon: BookOpen },
  { to: '/trade-ai', label: 'TradeAI', icon: Bot },
  { to: '/market', label: 'שוק', icon: Activity, match: ['/news', '/polymarket'] },
];
// The "+" sits between these two halves of mobileItems.
const SPLIT_AT = 2;

export default function MobileNav() {
  const { pathname } = useLocation();
  const containerRef = useRef(null);
  const itemRefs = useRef([]);
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  const activeIndex = (() => {
    const match = mobileItems.findIndex(
      (i) => [i.to, ...(i.match || [])].some((p) => p !== '/' && pathname.startsWith(p))
    );
    if (match !== -1) return match;
    return pathname === '/' ? 0 : -1;
  })();

  const measure = useCallback(() => {
    const container = containerRef.current;
    const el = itemRefs.current[activeIndex];
    if (!container || !el) return;
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    setPill({
      left: eRect.left - cRect.left,
      width: eRect.width,
      ready: true,
    });
  }, [activeIndex]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const renderItem = (item, i) => {
    const isActive = activeIndex === i;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        ref={(el) => (itemRefs.current[i] = el)}
        onClick={() => {
          // Tapping the already-active tab scrolls the page back to the top.
          if (isActive) {
            document.getElementById('app-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
        className="relative z-10 flex-1 flex flex-col items-center justify-center gap-1 rounded-full px-2 py-2 text-[11px] font-medium"
      >
        {/* Monochrome, X-style: active = primary text color, no accent
            gradients — the neutral pill carries the state. */}
        <span
          className={`flex flex-col items-center gap-1 transition-colors duration-200 ${
            isActive ? 'text-text-primary' : 'text-text-muted'
          }`}
        >
          <item.icon
            className="w-[22px] h-[22px]"
            strokeWidth={isActive ? 2.2 : 1.8}
          />
          <span className={`leading-none ${isActive ? 'font-semibold' : ''}`}>{item.label}</span>
        </span>
      </NavLink>
    );
  };

  return (
    <nav
      className="lg:hidden fixed left-3 right-3 z-40 pointer-events-none"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
      aria-label="ניווט ראשי"
      data-bottom-bar
    >
      <div
        ref={containerRef}
        className="pointer-events-auto relative mx-auto flex items-center gap-0.5 px-2 py-1.5 rounded-full"
        style={{
          // Liquid Glass tab bar: lighter tint than sheets, so the page shows through.
          background: 'var(--lg-fill)',
          border: '1px solid var(--lg-edge)',
          boxShadow: 'var(--lg-shadow), var(--lg-highlight)',
          WebkitBackdropFilter: 'var(--lg-blur)',
          backdropFilter: 'var(--lg-blur)',
        }}
      >
        {/* Active highlight — a quiet NEUTRAL pill (X-style), not an accent
            tint. text-primary/10 flips with the theme automatically. */}
        <m.div
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 rounded-full bg-text-primary/10 pointer-events-none"
          initial={false}
          animate={
            pill.ready
              ? { x: pill.left, width: pill.width, opacity: activeIndex === -1 ? 0 : 1 }
              : { opacity: 0 }
          }
          transition={{
            type: 'spring',
            stiffness: 380,
            damping: 32,
            mass: 0.6,
          }}
          style={{ left: 0 }}
        />

        {mobileItems.slice(0, SPLIT_AT).map((item, i) => renderItem(item, i))}

        {/* Centre action: new trade. ?new=1 opens the journal's trade form
            (also when the journal is already open). */}
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <Link
            to="/journal?new=1"
            aria-label="עסקה חדשה"
            title="עסקה חדשה"
            data-tour="new-trade"
            className="w-12 h-12 rounded-full grid place-items-center text-white bg-accent-muted hover:bg-accent-primary transition-colors"
            style={{ boxShadow: '0 6px 20px rgba(37,99,235,0.45)' }}
          >
            <Plus className="w-6 h-6" strokeWidth={2.4} />
          </Link>
        </div>

        {mobileItems.slice(SPLIT_AT).map((item, j) => renderItem(item, SPLIT_AT + j))}
      </div>
    </nav>
  );
}
