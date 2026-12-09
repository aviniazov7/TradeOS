import { Link } from 'react-router-dom';
import BrandMark from '../shared/BrandMark';

// Shared pieces of the public pages (/welcome and /demo). No auth, no
// Firestore: these render for logged-out visitors.

export function PublicNav({ active }) {
  return (
    <header
      className="sticky top-0 z-30 border-b border-border-primary"
      style={{ background: 'var(--lg-fill)', backdropFilter: 'var(--lg-blur)', WebkitBackdropFilter: 'var(--lg-blur)' }}
    >
      <nav className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-3" aria-label="ניווט ראשי">
        <Link to="/welcome" aria-label="TradeOS - דף הבית" className="shrink-0">
          <BrandMark size="sm" />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2 text-sm">
          <Link
            to="/demo"
            aria-current={active === 'demo' ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-full transition-colors ${active === 'demo' ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}
          >
            דמו
          </Link>
          <Link to="/login" className="px-3 py-1.5 rounded-full text-text-secondary hover:text-text-primary transition-colors">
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
  return (
    <footer className="border-t border-border-primary mt-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
        <span dir="ltr">© {new Date().getFullYear()} TradeOS</span>
        <div className="flex items-center gap-4">
          <Link to="/demo" className="hover:text-text-secondary">דמו</Link>
          <Link to="/accessibility" className="hover:text-text-secondary">הצהרת נגישות</Link>
          <Link to="/login" className="hover:text-text-secondary">התחברות</Link>
        </div>
      </div>
    </footer>
  );
}

/**
 * Small equity line drawn as plain SVG, so the landing page needs no chart
 * library. `points` is [{ balance }] in time order.
 */
export function EquitySpark({ points, height = 120, className = '' }) {
  const values = points.map((p) => p.balance);
  if (values.length < 2) return null;
  const w = 600;
  const h = height;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 6;
  const xy = values.map((v, i) => [
    (i / (values.length - 1)) * w,
    pad + (1 - (v - min) / span) * (h - pad * 2),
  ]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  const up = values[values.length - 1] >= values[0];
  const color = up ? 'var(--status-profit)' : 'var(--status-loss)';
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={`w-full block ${className}`}
      style={{ height }}
      role="img"
      aria-label="עקומת הון של תיק לדוגמה"
      data-testid="equity-spark"
    >
      <path d={area} fill={color} opacity="0.10" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
