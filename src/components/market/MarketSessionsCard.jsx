import { useState, useEffect, useMemo } from 'react';
import { m } from 'framer-motion';
import { Clock } from 'lucide-react';
import { activeSession, marketState, SESSION_LABELS_HE } from '../../utils/marketSessions';

const SESSIONS = [
  { key: 'sydney',    label: 'Sydney',    flag: '🇦🇺', color: '#14b8a6', bg: 'rgba(20,184,166,' },
  { key: 'tokyo',     label: 'Tokyo',     flag: '🇯🇵', color: '#eab308', bg: 'rgba(234,179,8,' },
  { key: 'frankfurt', label: 'Frankfurt', flag: '🇩🇪', color: '#f59e0b', bg: 'rgba(245,158,11,' },
  { key: 'london',    label: 'London',    flag: '🇬🇧', color: '#3b82f6', bg: 'rgba(59,130,246,' },
  { key: 'newyork',   label: 'New York',  flag: '🇺🇸', color: '#a855f7', bg: 'rgba(168,85,247,' },
];

const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;
const israel = (options) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', ...options });
const DAY = israel({ weekday: 'long' });
const TIME = israel({ hour: '2-digit', minute: '2-digit' });

function duration(ms) {
  const minutes = Math.ceil(ms / MIN_MS);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}:${String(minutes % 60).padStart(2, '0')}` : `${minutes} דק׳`;
}

/** How long until a moment, or its day and hour in Israel when it is more than a day away. */
const until = (at, now) => (at - now < DAY_MS ? `בעוד ${duration(at - now)}` : `ב${DAY.format(at)}, ${TIME.format(at)}`);

/** Why there is no trading today, when that is what most of the markets say. */
function dayOff(markets) {
  const reasons = markets.map((s) => s.reason).filter(Boolean);
  const count = (reason) => reasons.filter((r) => r === reason).length;
  return reasons.sort((a, b) => count(b) - count(a))[0] || null;
}

export default function MarketSessionsCard() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const { markets, active } = useMemo(() => {
    const all = SESSIONS.map((s) => ({ ...s, ...marketState(s.key, now) }));
    const session = activeSession((key) => all.find((s) => s.key === key).open);
    // The markets of the live session first, then other open ones, then closed ones.
    const rank = (s) => (session.markets.includes(s.key) ? 0 : s.open ? 1 : 2);
    return { markets: all.sort((a, b) => rank(a) - rank(b)), active: session };
  }, [now]);

  const closed = markets.filter((s) => !s.open);
  const next = closed.length ? closed.reduce((a, b) => (b.from < a.from ? b : a)) : null;
  const nothing = closed.length === markets.length;
  const off = nothing ? dayOff(markets) : null;

  return (
    <m.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bento-card p-3 mb-4"
    >
      {/* Header row */}
      <div className="flex flex-col items-center gap-1 mb-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-accent-primary" />
          <h3 className="text-sm font-semibold text-text-primary">שעות מסחר</h3>
          {off && (
            <span data-testid="day-off" className="px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-loss/15 text-loss border border-loss/20">
              {off}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-xs text-text-muted tabular-nums">
          <span data-testid="active-session">
            {active.session
              ? <>סשן פעיל: <span className="font-semibold text-text-primary">{SESSION_LABELS_HE[active.session]}</span></>
              : <span className="font-semibold text-text-primary">הכול סגור עכשיו</span>}
          </span>
          <span aria-hidden>•</span>
          <span>{DAY.format(now)}, {TIME.format(now)}</span>
          {next && (
            <>
              {/* On a phone this is a line of its own. */}
              <span aria-hidden className="hidden sm:inline">•</span>
              <span data-testid="next-market" className="basis-full sm:basis-auto flex items-center justify-center gap-1.5">
                <span>הבא:</span>
                <span>{next.flag}</span>
                <span className="font-semibold text-text-primary whitespace-nowrap">{next.label}</span>
                <span className="font-semibold whitespace-nowrap" style={{ color: next.color }}>{until(next.from, now)}</span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Sessions — side by side */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {markets.map((s) => {
          const highlighted = active.markets.includes(s.key);

          return (
            <div
              key={s.key}
              data-session={s.key}
              data-active={highlighted ? 'true' : 'false'}
              className="rounded-lg px-3 py-2.5 transition-all duration-300"
              style={highlighted
                ? { background: `${s.bg}0.1)`, border: `1px solid ${s.bg}0.3)` }
                : { background: 'var(--color-bg-tertiary)', border: '1px solid var(--color-border-primary)' }
              }
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-base leading-none">{s.flag}</span>
                <span className={`text-xs font-bold ${highlighted ? 'text-text-primary' : 'text-text-secondary'}`}>
                  {s.label}
                </span>
                {highlighted && (
                  <span className="relative flex h-2 w-2 mr-auto">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: s.color }} />
                    <span className="relative inline-flex rounded-full h-2 w-2" style={{ backgroundColor: s.color }} />
                  </span>
                )}
              </div>

              {highlighted && (
                <div className="mb-1.5 h-1 rounded-full bg-bg-tertiary overflow-hidden">
                  <m.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: s.color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${((now - s.from) / (s.until - s.from)) * 100}%` }}
                    transition={{ duration: 1, ease: 'easeOut' }}
                  />
                </div>
              )}

              {!s.open && s.reason && <div className="text-[11px] font-semibold text-text-primary">סגור · {s.reason}</div>}
              <div
                className={`text-[11px] tabular-nums ${highlighted ? '' : 'text-text-secondary'}`}
                style={highlighted ? { color: s.color } : undefined}
              >
                {s.open ? `נסגר ${until(s.until, now)}${s.short ? ' · יום קצר' : ''}` : `נפתח ${until(s.from, now)}`}
              </div>
            </div>
          );
        })}
      </div>
    </m.div>
  );
}
