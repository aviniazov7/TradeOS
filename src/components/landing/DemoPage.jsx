import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import EquityCurveChart from '../analytics/EquityCurveChart';
import CoinIcon from '../shared/CoinIcon';
import { buildPublicDemoTrades, demoSnapshot, DEMO_PERIODS } from '../../utils/publicDemo';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { signedTradeR } from '../../utils/calculations';
import { chartTick } from '../../utils/chartTicks';
import { PublicFooter, PublicNav } from './landingParts';
import { usePublicTheme } from './publicTheme';

// Public demo (/demo): a sample journal computed in the browser. No sign-in,
// no Firestore reads or writes, nothing is saved. Shares the landing page's
// day/night choice.

const tooltipStyle = {
  background: 'var(--color-bg-overlay)',
  border: '1px solid var(--color-border-primary)',
  borderRadius: '12px',
  fontSize: '12px',
  color: 'var(--color-text-primary)',
};

const card = 'bg-bg-secondary border border-border-primary rounded-[20px]';

function Tile({ label, value, hint, tone }) {
  return (
    <div className={`${card} p-4 min-w-0`}>
      <div className="text-xs text-text-muted">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums truncate ${tone || 'text-text-primary'}`}><bdi dir="ltr">{value}</bdi></div>
      {hint && <div className="mt-0.5 text-[11px] text-text-muted truncate"><bdi>{hint}</bdi></div>}
    </div>
  );
}

// Fit the curve to its own range instead of starting the axis at $0.
const EQUITY_DOMAIN = [(min) => Math.floor((min * 0.98) / 500) * 500, (max) => Math.ceil((max * 1.01) / 500) * 500];
// LRM keeps a negative tick reading "-250" in the RTL page.
const tickUsd = (v) => `\u200E${v}`;

const fmtR = (r) => (r == null ? '—' : `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`);
const pnlTone = (v) => (v >= 0 ? 'text-profit' : 'text-loss');
const dayLabel = (key) => {
  const [, m, d] = String(key).split('-');
  return d && m ? `${d}/${m}` : key;
};

export default function DemoPage() {
  const trades = useMemo(() => buildPublicDemoTrades(), []);
  const [period, setPeriod] = useState('all');
  const [theme, toggleTheme] = usePublicTheme();
  const snap = useMemo(() => demoSnapshot(trades, period), [trades, period]);
  const a = snap.analytics;
  const daily = useMemo(() => a.dailyPnL.map((d) => ({ ...d, label: dayLabel(d.key) })), [a]);
  const recent = useMemo(() => [...snap.trades].reverse().slice(0, 8), [snap]);

  useEffect(() => {
    const prev = document.title;
    document.title = 'TradeOS - דמו';
    return () => { document.title = prev; };
  }, []);

  const dd = snap.maxDrawdown;

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary" dir="rtl" data-theme={theme} style={{ colorScheme: theme }}>
      <PublicNav active="demo" theme={theme} onToggleTheme={toggleTheme} />

      <div className="border-b border-border-primary bg-bg-secondary" role="note" data-testid="demo-banner">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-text-secondary">
            <span className="font-semibold text-text-primary">מצב דמו.</span> נתונים לדוגמה בלבד, שום דבר לא נשמר.
          </span>
          <Link to="/login?mode=register" className="text-accent-primary font-medium hover:underline">פתח יומן משלך ←</Link>
        </div>
      </div>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-10">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">יומן לדוגמה</h1>
            <p className="mt-2 text-text-secondary">ככה נראה היומן שלך אחרי כמה חודשי מסחר.</p>
          </div>
          <div className="inline-flex p-1 rounded-full bg-bg-tertiary border border-border-primary self-start" role="tablist" aria-label="תקופה">
            {DEMO_PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={period === p.id}
                onClick={() => setPeriod(p.id)}
                className={`px-4 py-1.5 rounded-full text-sm transition-colors ${period === p.id ? 'bg-bg-solid text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {snap.count === 0 ? (
          <div className={`${card} mt-8 p-10 text-center text-text-muted`}>אין עסקאות בתקופה הזו.</div>
        ) : (
          <>
            <section className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3" aria-label="סיכום">
              <Tile label="רווח נטו" value={formatCurrency(snap.net, 0)} tone={pnlTone(snap.net)} hint={`${snap.count} עסקאות`} />
              <Tile label="אחוז הצלחה" value={snap.winRate == null ? '—' : `${snap.winRate.toFixed(1)}%`} />
              <Tile label="פקטור רווח" value={Number.isFinite(snap.profitFactor) ? snap.profitFactor.toFixed(2) : '∞'} />
              <Tile label="תוחלת לעסקה" value={formatCurrency(snap.expectancy, 0)} tone={pnlTone(snap.expectancy)} />
              <Tile label="R ממוצע" value={fmtR(snap.avgR)} tone={snap.avgR == null ? '' : pnlTone(snap.avgR)} />
              <Tile
                label="דראודאון מקסימלי"
                value={`${(dd.maxDrawdownPct ?? 0).toFixed(1)}%`}
                hint={formatCurrency(-dd.maxDrawdownAbs, 0)}
              />
            </section>

            {/* Axis text in an RTL page anchors the wrong way and runs into the plot. */}
            <section className="mt-4 grid lg:grid-cols-3 gap-4 [&_.recharts-wrapper]:[direction:ltr]">
              <div className="lg:col-span-2 min-w-0">
                <EquityCurveChart data={snap.equityChart} yDomain={EQUITY_DOMAIN} />
              </div>
              <div className={`${card} p-5 min-w-0 flex flex-col`}>
                <h2 className="text-sm font-semibold mb-3">רווח/הפסד יומי</h2>
                <div className="w-full" style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={daily}>
                      <XAxis dataKey="label" tick={chartTick} axisLine={false} tickLine={false} minTickGap={16} />
                      <YAxis tick={chartTick} axisLine={false} tickLine={false} orientation="right" width={44} tickFormatter={tickUsd} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        labelStyle={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}
                        itemStyle={{ color: 'var(--color-text-primary)' }}
                        cursor={{ fill: 'var(--color-bg-tertiary)' }}
                        formatter={(v) => [formatCurrency(v), 'רווח/הפסד']}
                      />
                      <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                        {daily.map((d) => <Cell key={d.key} fill={d.pnl >= 0 ? 'var(--status-profit)' : 'var(--status-loss)'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <section className="mt-4 grid lg:grid-cols-3 gap-4">
              <div className={`${card} p-5 lg:col-span-2 min-w-0`}>
                <h2 className="text-sm font-semibold mb-3">לפי נכס</h2>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-text-muted text-right">
                      <th className="font-normal pb-2">נכס</th>
                      <th className="font-normal pb-2">עסקאות</th>
                      <th className="font-normal pb-2">הצלחה</th>
                      <th className="font-normal pb-2 text-left">רווח נטו</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.byPair.map((p) => (
                      <tr key={p.pair} className="border-t border-border-primary">
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-2" dir="ltr">
                            <CoinIcon pair={p.pair} className="w-5 h-5" />
                            <span className="font-medium">{p.pair}</span>
                          </span>
                        </td>
                        <td className="py-2.5 tabular-nums text-text-secondary">{p.total}</td>
                        <td className="py-2.5 tabular-nums text-text-secondary">{p.total ? `${Math.round(p.winRate)}%` : '—'}</td>
                        <td className={`py-2.5 tabular-nums text-left ${pnlTone(p.pnl)}`}>{formatCurrency(p.pnl, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={`${card} p-5 min-w-0`}>
                <h2 className="text-sm font-semibold mb-3">לונג מול שורט</h2>
                {[
                  { label: 'לונג', count: a.longCount, rate: a.longWinRate, pnl: a.longPnl },
                  { label: 'שורט', count: a.shortCount, rate: a.shortWinRate, pnl: a.shortPnl },
                ].map((s) => (
                  <div key={s.label} className="py-3 border-t border-border-primary first:border-t-0">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{s.label}</span>
                      <span className={`tabular-nums ${pnlTone(s.pnl)}`}>{formatCurrency(s.pnl, 0)}</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-bg-tertiary overflow-hidden">
                      <div className="h-full rounded-full bg-accent-primary" style={{ width: `${Math.max(0, Math.min(100, s.rate || 0))}%` }} />
                    </div>
                    <div className="mt-1.5 text-xs text-text-muted">{s.count} עסקאות · {Math.round(s.rate || 0)}% הצלחה</div>
                  </div>
                ))}
              </div>
            </section>

            <section className={`${card} mt-4 p-5`} aria-labelledby="recent-title">
              <h2 id="recent-title" className="text-sm font-semibold mb-3">עסקאות אחרונות</h2>
              <ul>
                {recent.map((t) => {
                  const r = signedTradeR(t);
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 border-t border-border-primary first:border-t-0 text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        <CoinIcon pair={t.pair} className="w-6 h-6" />
                        <div className="min-w-0">
                          <div className="font-medium truncate" dir="ltr">{t.pair}</div>
                          <div className="text-xs text-text-muted">
                            <span className={t.direction === 'long' ? 'text-long' : 'text-short'}>{t.direction === 'long' ? 'לונג' : 'שורט'}</span>
                            {' · '}{t.strategy}{' · '}{formatDate(t.exitDate)}
                          </div>
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div className={`tabular-nums font-medium ${pnlTone(t.netPnl)}`}>{formatCurrency(t.netPnl)}</div>
                        <div className="text-xs text-text-muted tabular-nums" dir="ltr">{fmtR(r)}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}

        <section className="mt-16 text-center">
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight">עכשיו עם העסקאות שלך.</h2>
          <p className="mt-3 text-text-secondary">פתיחת חשבון בחינם, וייבוא מהבורסה או <span className="whitespace-nowrap">מ-{'\u200F'}MetaTrader</span> בכמה דקות.</p>
          <Link
            to="/login?mode=register"
            className="inline-block mt-7 px-7 py-3 rounded-full bg-accent-muted text-white font-medium hover:opacity-90 transition-opacity"
          >
            התחל בחינם
          </Link>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
