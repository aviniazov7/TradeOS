import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import ExchangeLogo from '../shared/ExchangeLogo';
import CoachDemo from './CoachDemo';
import { BrowserFrame, LaptopFrame, PhoneFrame, PublicFooter, PublicNav } from './landingParts';
import { themedShot, usePublicTheme } from './publicTheme';
import {
  LANDING_CONNECTIONS, LANDING_FAQ, LANDING_FEATURES, LANDING_SHOWCASE, LANDING_STEPS,
} from './landingContent';

// Public landing page (/welcome). Logged-out visitors to "/" land here.
// The real app in a laptop, a phone and a browser window (screenshots of
// real screens with the demo book), what connects, FAQ. Dark by default; the
// nav button switches to day mode and the screenshots switch with it.

const glassCard = {
  background: 'var(--lg-fill)',
  backdropFilter: 'var(--lg-blur)',
  WebkitBackdropFilter: 'var(--lg-blur)',
  boxShadow: 'var(--lg-shadow), var(--lg-highlight)',
};

const ctaPrimary = 'px-7 py-3 rounded-full bg-accent-muted text-white text-base font-medium hover:opacity-90 transition-opacity text-center';
const ctaSecondary = 'px-7 py-3 rounded-full border border-border-hover text-text-primary text-base font-medium hover:bg-bg-tertiary transition-colors text-center';

// Soft colour light behind the hero and the closing card.
function Glow({ className, color }) {
  return (
    <div
      className={`absolute rounded-full pointer-events-none blur-3xl ${className}`}
      style={{ background: color }}
      aria-hidden="true"
    />
  );
}

function SectionTitle({ id, title, accent, sub }) {
  return (
    <div className="text-center max-w-2xl mx-auto">
      <h2 id={id} className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
        {title}
        {accent && <span className="text-accent-primary"> {accent}</span>}
      </h2>
      {sub && <p className="mt-4 text-lg text-text-secondary">{sub}</p>}
    </div>
  );
}

export default function LandingPage() {
  const { user, loading } = useAuth();
  const [shot, setShot] = useState(LANDING_SHOWCASE[0].id);
  // One FAQ answer open at a time; null when all are closed.
  const [openFaq, setOpenFaq] = useState(0);
  const [theme, toggleTheme] = usePublicTheme();
  const shotSrc = (src) => themedShot(src, theme);
  const current = LANDING_SHOWCASE.find((s) => s.id === shot) || LANDING_SHOWCASE[0];

  useEffect(() => {
    const prev = document.title;
    document.title = 'TradeOS - יומן מסחר חכם';
    return () => { document.title = prev; };
  }, []);

  // Signed-in users go straight to the app.
  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div
      className="min-h-screen bg-bg-primary text-text-primary overflow-x-clip"
      dir="rtl"
      data-theme={theme}
      style={{ colorScheme: theme }}
      data-testid="landing-root"
    >
      <PublicNav sections theme={theme} onToggleTheme={toggleTheme} />

      <main>
        {/* Hero with the app on a laptop and a phone */}
        <section className="relative pt-14 sm:pt-20">
          <Glow className="w-[620px] h-[620px] -top-40 -right-40 opacity-40" color="radial-gradient(circle, rgba(0,113,227,0.55), transparent 65%)" />
          <Glow className="w-[520px] h-[520px] top-40 -left-48 opacity-30" color="radial-gradient(circle, rgba(94,92,230,0.55), transparent 65%)" />

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 text-center">
            <h1 className="text-4xl sm:text-6xl lg:text-7xl font-semibold tracking-tight leading-[1.05]">
              כל עסקה. כל החלטה.
              <br />
              <span className="text-accent-primary">במקום אחד.</span>
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-text-secondary max-w-2xl mx-auto leading-relaxed">
              יומן מסחר בעברית שמחבר בין העסקאות שלך לבין מה שאפשר ללמוד מהן.
              קריפטו, פורקס, זהב ומדדים.
            </p>
            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link to="/login?mode=register" className={`w-full sm:w-auto ${ctaPrimary}`}>התחל בחינם</Link>
              <Link to="/demo" className={`w-full sm:w-auto ${ctaSecondary}`}>נסה את הדמו</Link>
            </div>
          </div>

          <div className="relative max-w-5xl mx-auto px-6 sm:px-10 mt-14 sm:mt-16" aria-label="TradeOS במחשב ובטלפון">
            <LaptopFrame src={shotSrc('/landing/stats-desktop.webp')} alt="מסך הסטטיסטיקה של TradeOS במחשב, עם נתוני דוגמה" />
            {/* Overlaps the laptop's lower-left corner (the frame itself is position:relative). */}
            <div className="absolute bottom-[3%] left-2 sm:left-4 w-[19%] min-w-[84px] max-w-[190px]" data-testid="hero-phone">
              <PhoneFrame src={shotSrc('/landing/login-phone.webp')} alt="מסך הכניסה של TradeOS בטלפון" />
            </div>
          </div>
          <p className="mt-10 text-center text-xs text-text-muted">מסכים אמיתיים מתוך TradeOS, עם נתוני דוגמה.</p>
        </section>

        {/* Inside the journal: tabs over a browser window */}
        <section id="inside" className="max-w-6xl mx-auto px-4 sm:px-6 mt-28 scroll-mt-24" aria-labelledby="inside-title">
          <SectionTitle id="inside-title" title="אותן עסקאות." accent="מבט עמוק יותר." sub="מגלים דפוסים, חוזרים להחלטות ולומדים מהמספרים." />

          <div className="mt-10 flex justify-center">
            <div className="inline-flex p-1 rounded-full border border-border-primary bg-bg-secondary" role="tablist" aria-label="מסכים">
              {LANDING_SHOWCASE.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={shot === s.id}
                  onClick={() => setShot(s.id)}
                  className={`px-4 sm:px-5 py-2 rounded-full text-sm transition-colors ${shot === s.id ? 'bg-bg-solid text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                >
                  {s.tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid lg:grid-cols-[1fr_2.2fr] gap-8 lg:gap-12 items-center">
            <div className="text-center lg:text-right" role="tabpanel" aria-live="polite">
              <h3 className="text-2xl sm:text-3xl font-semibold tracking-tight">{current.title}</h3>
              <p className="mt-3 text-text-secondary leading-relaxed">{current.text}</p>
            </div>
            <BrowserFrame key={current.id} src={shotSrc(current.src)} alt={`${current.tab} ב-TradeOS, עם נתוני דוגמה`} />
          </div>
        </section>

        {/* Phone */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28" aria-labelledby="phone-title">
          <div className="rounded-[32px] border border-border-primary p-8 sm:p-14 grid md:grid-cols-2 gap-10 items-center overflow-hidden relative" style={glassCard}>
            <div className="text-center md:text-right relative">
              <h2 id="phone-title" className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
                גם בטלפון.
                <br />
                <span className="text-text-secondary">בלי להתקין כלום.</span>
              </h2>
              <p className="mt-4 text-lg text-text-secondary">
                אותו יומן, אותם מספרים. עובד בדפדפן, ואפשר להוסיף אותו למסך הבית כמו אפליקציה.
              </p>
            </div>
            {/* Two phones of the same size, two different screens. */}
            <div className="flex justify-center items-start gap-4 sm:gap-6" data-testid="phone-pair">
              <PhoneFrame src={shotSrc('/landing/stats-phone.webp')} alt="מסך הסטטיסטיקה בטלפון, עם נתוני דוגמה" className="w-[44%] max-w-[220px]" />
              <PhoneFrame src={shotSrc('/landing/journal-phone.webp')} alt="יומן העסקאות בטלפון, עם נתוני דוגמה" className="w-[44%] max-w-[220px]" />
            </div>
          </div>
        </section>

        {/* Connections */}
        <section id="connect" className="max-w-6xl mx-auto px-4 sm:px-6 mt-28 scroll-mt-24" aria-labelledby="connect-title">
          <SectionTitle id="connect-title" title="העסקאות שלך כבר שם." accent="מביאים אותן לכאן." sub="חיבור לקריאה בלבד או ייבוא מקובץ. העסקאות שנסגרו נכנסות ליומן." />
          <ul className="mt-12 flex flex-wrap justify-center gap-3">
            {LANDING_CONNECTIONS.map((c) => (
              <li key={c.name} className="flex items-center gap-2.5 h-12 px-4 rounded-2xl border border-border-primary bg-bg-secondary" data-testid="connection-chip">
                {c.id && <ExchangeLogo exchange={c.id} size="w-6 h-6" theme={theme} />}
                <span className="font-medium" dir="ltr">{c.name}</span>
                <span className="text-[11px] text-text-muted px-2 py-0.5 rounded-full border border-border-primary">{c.how}</span>
              </li>
            ))}
            <li className="flex items-center gap-2.5 h-12 px-4 rounded-2xl border border-dashed border-border-hover text-text-secondary" data-testid="connection-chip">
              <span className="font-medium">כל ברוקר אחר</span>
              <span className="text-[11px] text-text-muted" dir="ltr">CSV</span>
            </li>
          </ul>
        </section>

        {/* Features */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28" aria-labelledby="features-title">
          <SectionTitle id="features-title" title="כל מה שסוחר צריך." accent="בלי הרעש." />
          {/* Feature cards on the right, the TradeAI preview beside them. */}
          <div className="mt-12 grid lg:grid-cols-[1.35fr_1fr] gap-4 items-stretch">
            <div className="grid sm:grid-cols-2 gap-4">
              {LANDING_FEATURES.map((f) => (
                <article key={f.title} className="rounded-[20px] border border-border-primary bg-bg-secondary p-6">
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                  <p className="mt-2 text-sm text-text-secondary leading-relaxed">{f.text}</p>
                </article>
              ))}
            </div>
            <CoachDemo />
          </div>
        </section>

        {/* How it works */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28" aria-labelledby="steps-title">
          <SectionTitle id="steps-title" title="שלושה צעדים." />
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

        {/* FAQ */}
        <section id="faq" className="max-w-6xl mx-auto px-4 sm:px-6 mt-28 scroll-mt-24 grid lg:grid-cols-[1fr_1.6fr] gap-10" aria-labelledby="faq-title">
          <div className="text-center lg:text-right">
            <h2 id="faq-title" className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
              שאלות טובות.
              <br />
              <span className="text-accent-primary">תשובות ישרות.</span>
            </h2>
          </div>
          <div className="rounded-[24px] border border-border-primary bg-bg-secondary px-5 sm:px-7">
            {LANDING_FAQ.map((f, i) => (
              <details key={f.q} className="group border-t border-border-primary first:border-t-0" open={openFaq === i}>
                <summary
                  className="flex items-center justify-between gap-4 py-5 cursor-pointer list-none text-base font-medium [&::-webkit-details-marker]:hidden"
                  onClick={(e) => {
                    // Controlled: opening one answer closes the one that was open.
                    e.preventDefault();
                    setOpenFaq((cur) => (cur === i ? null : i));
                  }}
                >
                  {f.q}
                  <span className="text-accent-primary text-xl leading-none transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="pb-5 -mt-1 text-sm text-text-secondary leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final call to action */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-28">
          <div className="relative rounded-[32px] border border-border-primary p-8 sm:p-14 overflow-hidden grid md:grid-cols-2 gap-10 items-center" style={glassCard}>
            <Glow className="w-[460px] h-[460px] -bottom-48 -left-24 opacity-40" color="radial-gradient(circle, rgba(0,113,227,0.6), transparent 65%)" />
            <div className="relative text-center md:text-right">
              <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
                המסחר שלך.
                <br />
                <span className="text-accent-primary">ברור יותר.</span>
              </h2>
              <p className="mt-4 text-text-secondary text-lg">העסקה הבאה היא עוד הזדמנות ללמוד. מתחילים בחינם.</p>
              <div className="mt-8 flex flex-col sm:flex-row items-center md:items-start justify-center md:justify-start gap-3">
                <Link to="/login?mode=register" className={`w-full sm:w-auto ${ctaPrimary}`}>פתח חשבון</Link>
                <Link to="/login" className="w-full sm:w-auto px-5 py-3 text-text-secondary hover:text-text-primary text-center">כבר יש לך חשבון? התחברות</Link>
              </div>
            </div>
            <div className="relative hidden md:block h-[300px]" aria-hidden="true">
              <div className="absolute top-0 left-0 w-[88%] rounded-2xl overflow-hidden border border-border-hover shadow-[0_30px_60px_-20px_var(--frame-shadow)] -rotate-2">
                <img src={shotSrc('/landing/stats-desktop.webp')} alt="" className="w-full aspect-[16/7] object-cover object-top" loading="lazy" />
              </div>
              <div className="absolute bottom-0 right-0 w-[62%] rounded-2xl overflow-hidden border border-border-hover shadow-[0_30px_60px_-20px_var(--frame-shadow)] rotate-2">
                <img src={shotSrc('/landing/journal-desktop.webp')} alt="" className="w-full aspect-[16/8] object-cover object-top" loading="lazy" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
