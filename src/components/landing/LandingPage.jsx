import { useEffect, useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { buildPublicDemoTrades, demoSnapshot } from '../../utils/publicDemo';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import { EquitySpark, PublicFooter, PublicNav } from './landingParts';
import { LANDING_FEATURES, LANDING_STEPS } from './landingContent';

// Public landing page (/welcome). Logged-out visitors to "/" land here.
// Apple-style: big type, lots of air, black glass, no decorative icons.

const glassCard = {
  background: 'var(--lg-fill)',
  backdropFilter: 'var(--lg-blur)',
  WebkitBackdropFilter: 'var(--lg-blur)',
  boxShadow: 'var(--lg-shadow), var(--lg-highlight)',
};

function Stat({ label, value, tone }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-text-muted">{label}</div>
      <div className={`text-base sm:text-lg font-semibold tabular-nums truncate ${tone || 'text-text-primary'}`}>{value}</div>
    </div>
  );
}

export default function LandingPage() {
  const { user, loading } = useAuth();
  const snap = useMemo(() => demoSnapshot(buildPublicDemoTrades(), 'all'), []);

  useEffect(() => {
    const prev = document.title;
    document.title = 'TradeOS - יומן מסחר חכם';
    return () => { document.title = prev; };
  }, []);

  // Signed-in users go straight to the app.
  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary" dir="rtl">
      <PublicNav />

      <main>
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 text-center">
          <p className="text-sm font-medium text-accent-primary">יומן מסחר. ניתוח. משמעת.</p>
          <h1 className="mt-4 text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.08]">
            כל עסקה. כל החלטה.
            <br />
            <span className="text-text-secondary">במקום אחד.</span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-text-secondary max-w-2xl mx-auto leading-relaxed">
            TradeOS מרכז את יומן המסחר, הסטטיסטיקה, הסנכרון עם הבורסה <span className="whitespace-nowrap">והייבוא מ-{'\u200F'}MetaTrader</span>,
            כדי שתראה בדיוק מה עובד לך ומה לא.
          </p>
          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/login?mode=register"
              className="w-full sm:w-auto px-7 py-3 rounded-full bg-accent-muted text-white text-base font-medium hover:opacity-90 transition-opacity"
            >
              התחל בחינם
            </Link>
            <Link
              to="/demo"
              className="w-full sm:w-auto px-7 py-3 rounded-full border border-border-hover text-accent-primary text-base font-medium hover:bg-bg-tertiary transition-colors"
            >
              נסה את הדמו
            </Link>
          </div>
          <p className="mt-4 text-xs text-text-muted">בלי כרטיס אשראי. הדמו פתוח בלי הרשמה.</p>
        </section>

        {/* Product preview built from the demo book */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 mt-16 sm:mt-20" aria-label="תצוגה מקדימה">
          <div className="rounded-[28px] border border-border-primary p-5 sm:p-7" style={glassCard}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-text-muted">תיק לדוגמה · 120 ימים</div>
                <div className="mt-1 text-3xl sm:text-4xl font-semibold tabular-nums" dir="ltr">
                  ${Math.round(snap.balance).toLocaleString('en-US')}
                </div>
              </div>
              <div className="text-left">
                <div className="text-xs text-text-muted">תשואה</div>
                <div className="mt-1 text-xl font-semibold text-profit tabular-nums">{formatPercent(snap.returnPct, 1)}</div>
              </div>
            </div>
            <div className="mt-6">
              <EquitySpark points={snap.equity} height={140} />
            </div>
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-border-primary">
              <Stat label="רווח נטו" value={formatCurrency(snap.net, 0)} tone={snap.net >= 0 ? 'text-profit' : 'text-loss'} />
              <Stat label="אחוז הצלחה" value={`${Math.round(snap.winRate ?? 0)}%`} />
              <Stat label="פקטור רווח" value={Number.isFinite(snap.profitFactor) ? snap.profitFactor.toFixed(2) : '—'} />
              <Stat label="דראודאון מקסימלי" value={`${(snap.maxDrawdown.maxDrawdownPct ?? 0).toFixed(1)}%`} />
            </div>
          </div>
          <div className="mt-4 text-center">
            <Link to="/demo" className="text-sm text-accent-primary hover:underline">לדמו המלא ←</Link>
          </div>
        </section>

        {/* Features */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28" aria-labelledby="features-title">
          <h2 id="features-title" className="text-3xl sm:text-5xl font-semibold tracking-tight text-center">
            כל מה שסוחר צריך.
            <span className="text-text-secondary"> בלי הרעש.</span>
          </h2>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {LANDING_FEATURES.map((f) => (
              <article key={f.title} className="rounded-[20px] border border-border-primary bg-bg-secondary p-6">
                <h3 className="text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-text-secondary leading-relaxed">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28" aria-labelledby="steps-title">
          <h2 id="steps-title" className="text-3xl sm:text-5xl font-semibold tracking-tight text-center">שלושה צעדים.</h2>
          <ol className="mt-12 grid sm:grid-cols-3 gap-8">
            {LANDING_STEPS.map((s, i) => (
              <li key={s.title} className="text-center sm:text-right">
                <div className="text-5xl font-semibold text-accent-primary tabular-nums" dir="ltr">{i + 1}</div>
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-text-secondary leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Final call to action */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 mt-28">
          <div className="rounded-[28px] border border-border-primary p-8 sm:p-14 text-center" style={glassCard}>
            <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight">המסחר שלך, ברור.</h2>
            <p className="mt-4 text-text-secondary text-lg">מתחילים בחינם. משדרגים רק אם זה שווה לך.</p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/login?mode=register"
                className="w-full sm:w-auto px-7 py-3 rounded-full bg-accent-muted text-white font-medium hover:opacity-90 transition-opacity"
              >
                פתח חשבון
              </Link>
              <Link to="/demo" className="w-full sm:w-auto px-7 py-3 rounded-full text-accent-primary font-medium hover:underline">
                קודם הדמו
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
