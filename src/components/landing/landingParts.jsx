import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import BrandMark from '../shared/BrandMark';

// Shared pieces of the public pages (/welcome and /demo). No auth, no
// Firestore: these render for logged-out visitors.

const glass = {
  background: 'var(--lg-fill)',
  backdropFilter: 'var(--lg-blur)',
  WebkitBackdropFilter: 'var(--lg-blur)',
  boxShadow: 'var(--lg-shadow), var(--lg-highlight)',
};

// Floating glass bar. Section links only on the landing page; the day/night
// button only when the page passes onToggleTheme.
export function PublicNav({ active, sections = false, theme = 'dark', onToggleTheme }) {
  return (
    <header className="sticky top-0 z-30 px-3 sm:px-6 pt-3">
      <nav
        className="max-w-6xl mx-auto h-14 px-3 sm:px-4 flex items-center justify-between gap-3 rounded-2xl border border-border-primary"
        style={glass}
        aria-label="ניווט ראשי"
      >
        <Link to="/welcome" aria-label="TradeOS - דף הבית" className="shrink-0">
          <BrandMark size="sm" />
        </Link>
        {sections && (
          <div className="hidden md:flex items-center gap-6 text-sm text-text-secondary">
            <a href="#inside" className="hover:text-text-primary transition-colors">בתוך היומן</a>
            <a href="#connect" className="hover:text-text-primary transition-colors">חיבורים</a>
            <a href="#faq" className="hover:text-text-primary transition-colors">שאלות</a>
          </div>
        )}
        <div className="flex items-center gap-1 sm:gap-2 text-sm">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'מעבר למצב לילה' : 'מעבר למצב יום'}
              title={theme === 'light' ? 'מצב לילה' : 'מצב יום'}
              className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-bg-tertiary transition-colors"
              data-testid="theme-toggle"
            >
              {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
            </button>
          )}
          <Link
            to="/demo"
            aria-current={active === 'demo' ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-full transition-colors ${active === 'demo' ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}
          >
            דמו
          </Link>
          <Link to="/login" className="hidden sm:inline px-3 py-1.5 rounded-full text-text-secondary hover:text-text-primary transition-colors">
            התחברות
          </Link>
          <Link
            to="/login?mode=register"
            className="px-4 py-1.5 rounded-full bg-accent-muted text-white font-medium hover:opacity-90 transition-opacity"
          >
            התחל בחינם
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  const col = 'flex flex-col gap-2.5 text-sm';
  const head = 'text-xs font-semibold text-text-primary mb-1';
  const link = 'text-text-secondary hover:text-text-primary transition-colors';
  return (
    <footer className="border-t border-border-primary mt-28">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-2 md:grid-cols-4 gap-8">
        <div className="col-span-2 md:col-span-1">
          <BrandMark size="sm" />
          <p className="mt-3 text-sm text-text-muted">יומן מסחר בעברית. ברור, מדויק, שלך.</p>
        </div>
        <div className={col}>
          <div className={head}>המוצר</div>
          <a href="/welcome#inside" className={link}>בתוך היומן</a>
          <a href="/welcome#connect" className={link}>חיבורים</a>
          <Link to="/demo" className={link}>דמו</Link>
        </div>
        <div className={col}>
          <div className={head}>חשבון</div>
          <Link to="/login?mode=register" className={link}>הרשמה</Link>
          <Link to="/login" className={link}>התחברות</Link>
        </div>
        <div className={col}>
          <div className={head}>מידע</div>
          <a href="/welcome#faq" className={link}>שאלות נפוצות</a>
          <Link to="/accessibility" className={link}>הצהרת נגישות</Link>
        </div>
      </div>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 border-t border-border-primary flex flex-col sm:flex-row justify-between gap-2 text-xs text-text-muted">
        <span dir="ltr">© {new Date().getFullYear()} TradeOS</span>
        <span>TradeOS הוא כלי תיעוד וניתוח, לא ייעוץ השקעות.</span>
      </div>
    </footer>
  );
}

// A laptop drawn in CSS around a screenshot: dark bezel with a camera notch,
// then a thin aluminium base.
export function LaptopFrame({ src, alt, className = '' }) {
  return (
    <div className={`relative ${className}`} data-testid="laptop-frame">
      <div className="relative mx-auto rounded-t-[18px] sm:rounded-t-[22px] bg-[#0b0b0d] p-[1.6%] pb-[2.2%] border border-white/10 shadow-[0_40px_80px_-30px_var(--frame-shadow)]">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 h-[2.2%] w-[11%] rounded-b-lg bg-[#0b0b0d] z-10" aria-hidden="true" />
        <div className="overflow-hidden rounded-[6px] bg-black aspect-[16/10]">
          <img src={src} alt={alt} className="w-full h-full object-cover object-top" loading="eager" decoding="async" />
        </div>
      </div>
      <div
        className="relative h-3 sm:h-4 rounded-b-[14px] border-t border-white/20"
        style={{ marginInline: '-6%', background: 'linear-gradient(180deg, #3a3a3e 0%, #1c1c1f 60%, #101012 100%)' }}
        aria-hidden="true"
      >
        <div className="absolute top-0 left-1/2 -translate-x-1/2 h-1.5 w-[14%] rounded-b-md bg-black/40" />
      </div>
    </div>
  );
}

// Corner radii as percentages of the box (horizontal / vertical), so the
// phone keeps an iPhone's corners at any size instead of turning into a pill
// when it is drawn small. Each layer's radius is the outer one minus the
// layers around it.
const PHONE_RADIUS = { rim: '15% / 7.1%', body: '14.4% / 6.75%', screen: '13.3% / 6.15%' };

// Side buttons as [top, height] in % of the phone's height.
const PHONE_LEFT_BUTTONS = [[17, 4.2], [24.5, 7.6], [33.6, 7.6]];
const PHONE_RIGHT_BUTTON = [27, 11.5];

function PhoneButton({ side, at: [top, height] }) {
  return (
    <span
      className={`absolute w-[1.3%] min-w-[2px] bg-[#2c2c30] ${side === 'left' ? 'right-full rounded-l-sm' : 'left-full rounded-r-sm'}`}
      style={{ top: `${top}%`, height: `${height}%` }}
    />
  );
}

// The iPhone status bar: time beside the Dynamic Island, signal and battery
// on the other side. Sized in container units so it scales with the phone.
// Its background is the page's canvas colour, which is the screenshot's.
function PhoneStatusBar() {
  return (
    <div
      className="absolute inset-x-0 top-0 h-[6.3%] grid grid-cols-[1fr_31%_1fr] items-center bg-bg-primary text-text-primary"
      dir="ltr"
      aria-hidden="true"
      data-testid="phone-status-bar"
    >
      <span className="justify-self-center text-[3.9cqw] font-semibold leading-none tracking-tight">9:41</span>
      <span />
      <span className="justify-self-center flex items-end gap-[1.6cqw]">
        <span className="flex items-end gap-[0.5cqw]">
          {[35, 55, 78, 100].map((h) => (
            <span key={h} className="w-[0.9cqw] rounded-[0.3cqw] bg-current" style={{ height: `${h * 0.028}cqw` }} />
          ))}
        </span>
        <span className="relative w-[6.4cqw] h-[3cqw] rounded-[0.9cqw] border border-current/40 p-[0.4cqw]">
          <span className="block h-full w-[80%] rounded-[0.5cqw] bg-current" />
        </span>
      </span>
    </div>
  );
}

// An iPhone: titanium rim, thin black bezel, status bar with the Dynamic
// Island, side buttons. The screenshot sits below the status bar, so the
// island never covers it.
export function PhoneFrame({ src, alt, className = '' }) {
  return (
    <div
      className={`relative p-[0.9%] shadow-[0_30px_60px_-20px_var(--frame-shadow)] ${className}`}
      style={{
        borderRadius: PHONE_RADIUS.rim,
        background: 'linear-gradient(145deg, #5b5b60 0%, #2a2a2e 22%, #1a1a1d 55%, #3b3b40 85%, #6a6a70 100%)',
      }}
      data-testid="phone-frame"
    >
      <span aria-hidden="true">
        {PHONE_LEFT_BUTTONS.map((at) => <PhoneButton key={at[0]} side="left" at={at} />)}
        <PhoneButton side="right" at={PHONE_RIGHT_BUTTON} />
      </span>
      <div className="bg-black p-[1.4%]" style={{ borderRadius: PHONE_RADIUS.body }}>
        <div className="@container relative overflow-hidden bg-bg-primary aspect-[390/844]" style={{ borderRadius: PHONE_RADIUS.screen }}>
          <img src={src} alt={alt} className="absolute inset-x-0 bottom-0 w-full h-[93.7%] object-cover object-top" loading="lazy" decoding="async" />
          <PhoneStatusBar />
          <div className="absolute top-[1.3%] left-1/2 -translate-x-1/2 h-[4.3%] w-[31%] rounded-full bg-black" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

// A browser window: traffic lights and an address pill above the screenshot.
// The window chrome follows the page theme, like a real browser.
export function BrowserFrame({ src, alt, url = 'tradeoslive.web.app', className = '' }) {
  return (
    <div className={`rounded-2xl overflow-hidden border border-border-hover bg-bg-solid shadow-[0_40px_80px_-30px_var(--frame-shadow)] ${className}`} data-testid="browser-frame">
      <div className="h-10 px-4 flex items-center gap-3 border-b border-border-primary" dir="ltr">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="w-3 h-3 rounded-full bg-[#ff5f57]" />
          <span className="w-3 h-3 rounded-full bg-[#febc2e]" />
          <span className="w-3 h-3 rounded-full bg-[#28c840]" />
        </span>
        <span className="mx-auto px-4 py-1 rounded-md bg-bg-tertiary text-[12px] text-text-muted">{url}</span>
        <span className="w-[54px]" aria-hidden="true" />
      </div>
      <div className="aspect-[16/10] bg-bg-primary">
        <img src={src} alt={alt} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
      </div>
    </div>
  );
}
