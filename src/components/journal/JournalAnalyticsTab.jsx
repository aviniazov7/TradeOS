import { useMemo, useState, Suspense } from 'react';
import { lazyWithChunkReload as lazy } from '../../utils/chunkReload';
import { m } from 'framer-motion';
import { BarChart3 } from 'lucide-react';
import { isClosedTrade, saneBalance } from '../../utils/calculations';
import { accountPeriodReturn } from '../../utils/accountReturn';
import { filterTradesByPeriod, computeJournalAnalytics } from '../../utils/journalAnalytics';
import { computeSetupStats } from '../../utils/setupStats';
import { journalRiskRows } from '../../utils/riskAnalysis';
import SetupStatsTable from './SetupStatsTable';
import PerformanceBreakdownCard from '../analytics/PerformanceBreakdownCard';
import { journalBreakdown } from '../../utils/performanceBreakdown';
import TagMistakeStatsPanel from './TagMistakeStatsPanel';
import CoinIcon from '../shared/CoinIcon';
import StrategyPerformanceTable from '../dashboard/StrategyPerformanceTable';
import MonthlyPerformanceTable from '../dashboard/MonthlyPerformanceTable';
import TradeHeatmap from '../dashboard/TradeHeatmap';
import EmptyState from '../shared/EmptyState';
import JournalRCard from './JournalRCard';
import RiskAnalysisCard from '../analytics/RiskAnalysisCard';
import { formatCurrency, formatPercent, formatDuration } from '../../utils/formatters';
import { profitFactorText } from '../../utils/homeStats';
import { TAG_LABELS } from '../../utils/constants';
import { staggerContainer, staggerItem } from '../../utils/animations';
import { tradesText } from '../../utils/hebrewCount';
import { formatRatioText } from '../../utils/signedNumbers';

// recharts is ~414 kB — the chart cards load on demand inside this (already
// lazy) tab.
const JournalCharts = lazy(() => import('./JournalCharts'));
const SessionAnalysisChart = lazy(() => import('../analytics/SessionAnalysisChart'));
const DayOfWeekChart = lazy(() => import('../analytics/DayOfWeekChart'));
const WhatIfPanel = lazy(() => import('./WhatIfPanel'));

const tooltipStyle = { background: 'var(--color-bg-overlay)', border: '1px solid var(--color-border-primary)', borderRadius: '12px', fontSize: '12px', color: 'var(--color-text-primary)' };
// Keyed by slice name, not position: pieData drops empty slices, so an index
// lookup painted losses green whenever there were no wins. The palette tokens
// follow the theme (Chrome and Safari resolve var() in SVG fill).
const PIE_COLORS = { 'רווח': 'var(--status-profit)', 'הפסד': 'var(--status-loss)', 'אפס': 'var(--status-warning)' };
const cardClass = 'bg-bg-secondary border border-border-primary rounded-2xl p-4';
const pnlColor = (v) => v >= 0 ? 'text-profit' : 'text-loss';

// One headline number. The value is isolated LTR so "+$1,234" and "-12.0%"
// keep their sign on the left in the RTL page. The hint stays RTL: it mixes
// Hebrew with numbers that the formatters already isolate.
function Tile({ label, value, hint, hintTone = 'text-text-muted', tone = '' }) {
  return (
    <m.div variants={staggerItem} className="bg-bg-secondary border border-border-primary rounded-2xl p-4 min-w-0">
      <div className="text-xs text-text-muted truncate">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums truncate ${tone || 'text-text-primary'}`}><bdi dir="ltr">{value}</bdi></div>
      {hint && <div className={`mt-0.5 text-[11px] truncate ${hintTone}`}>{hint}</div>}
    </m.div>
  );
}

// A titled list of label / value rows.
function MetricList({ title, items }) {
  return (
    <div className="min-w-0">
      <h4 className="text-[11px] font-medium text-text-muted mt-4 mb-1">{title}</h4>
      <dl>
        {items.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-3 py-2 border-t border-border-primary text-sm">
            <dt className="text-text-secondary truncate">{item.label}</dt>
            <dd className={`tabular-nums font-medium whitespace-nowrap ${item.color || 'text-text-primary'}`}><bdi>{item.value}</bdi></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// The two views of this tab, in the same box as the page's own tabs.
const VIEWS = [{ id: 'stats', label: 'סטטיסטיקה' }, { id: 'whatif', label: 'שיפורים' }];

function ViewSwitch({ value, onChange }) {
  return (
    <div role="tablist" aria-label="תצוגת האנליטיקה" className="mb-4 flex w-full gap-1 rounded-xl border border-border-primary bg-bg-tertiary p-1 sm:w-fit">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" role="tab" aria-selected={value === v.id} onClick={() => onChange(v.id)}
          className={`h-9 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors sm:flex-none ${
            value === v.id ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-muted hover:text-text-primary'}`}>
          {v.label}
        </button>
      ))}
    </div>
  );
}

// The journal's "אנליטיקה" tab. Lazy-loaded by TradeJournal so neither this
// code nor the analytics computation runs while the user is on the trades tab.
export default function JournalAnalyticsTab({
  trades, period, onPeriodChange, stats,
  activeJournal, balanceIsLive, displayedCurrentBalance,
  onFilterJump, onAddFirstTrade, customFields = [],
  view: viewFromUrl, onViewChange, onUseRule,
}) {
  const [ownView, setOwnView] = useState('stats');
  const view = viewFromUrl ?? ownView;
  const periodTrades = useMemo(() => filterTradesByPeriod(trades, period), [trades, period]);
  const analytics = useMemo(() => computeJournalAnalytics(periodTrades), [periodTrades]);
  const setupStats = useMemo(() => computeSetupStats(periodTrades), [periodTrades]);
  const riskRows = useMemo(() => journalRiskRows(periodTrades), [periodTrades]);
  // Same percent as the trades-tab header and the home card for this account
  // and period. A saved opening wins over the live wallet. Dust and a wiped
  // balance stay null ("—"), they are not a 0% return.
  const accountReturnPct = useMemo(() => accountPeriodReturn(trades, {
    openingBalance: Number(activeJournal?.initialBalance) || 0,
    fallbackBalance: balanceIsLive ? displayedCurrentBalance : null,
    period,
  }), [trades, activeJournal?.initialBalance, balanceIsLive, displayedCurrentBalance, period]);

  const breakdown = useMemo(() => journalBreakdown(periodTrades), [periodTrades]);

  const streakText = stats.currentStreak.count > 0
    ? `${stats.currentStreak.count} ${stats.currentStreak.type === 'win' ? 'רווחים' : 'הפסדים'}`
    : '0';
  const streakColor = stats.currentStreak.type === 'win' ? 'text-profit' : stats.currentStreak.type === 'loss' ? 'text-loss' : 'text-text-primary';

  return (
    <>
      {/* Empty gate: `analytics` is null when the PERIOD-FILTERED set has no
          closed trades. Two very different situations share that condition:
          a brand-new account (show onboarding copy + first-trade CTA) and a
          veteran whose selected period is simply empty (say so truthfully and
          offer to widen the period — telling them to "close their first
          trade" would be false). */}
      {analytics === null && (
        trades.some(isClosedTrade) ? (
          <EmptyState
            icon={BarChart3}
            title="אין עסקאות סגורות בתקופה שנבחרה"
            description="טווח הזמן שבחרת לא כולל עסקאות סגורות, נסה תקופה רחבה יותר."
            actionLabel="הצג את כל התקופות"
            onAction={() => onPeriodChange('all')}
          />
        ) : (
          <EmptyState
            icon={BarChart3}
            title="אין עדיין נתונים לאנליטיקה"
            description="האנליטיקה נבנית מהעסקאות הסגורות שלך. ברגע שתסגור את העסקה הראשונה, הגרפים והמדדים יתעוררו כאן."
            actionLabel="הוסף עסקה ראשונה"
            onAction={onAddFirstTrade}
          />
        )
      )}

      {analytics !== null && <ViewSwitch value={view} onChange={onViewChange ?? setOwnView} />}

      {analytics !== null && view === 'whatif' && (
        <Suspense fallback={<div className={`${cardClass} mb-4 h-96 animate-pulse`} />}>
          <WhatIfPanel key={activeJournal?.id} trades={periodTrades} journalId={activeJournal?.id} onUseRule={onUseRule} />
        </Suspense>
      )}

      {analytics !== null && view !== 'whatif' && (
        <>
          {/* Headline numbers: one row of six on desktop. */}
          <m.section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4" variants={staggerContainer} initial="initial" animate="animate" aria-label="סיכום" data-testid="stats-headline">
            <Tile
              label={balanceIsLive ? `יתרה נוכחית · ${activeJournal.exchange}` : 'יתרה נוכחית'}
              value={formatCurrency(displayedCurrentBalance).replace('+', '')}
              hint={balanceIsLive ? 'מסונכרן עם הבורסה' : (saneBalance(activeJournal?.initialBalance) != null ? (accountReturnPct == null ? '—' : `${formatPercent(accountReturnPct)} מההתחלה`) : tradesText(stats.totalTrades))}
              hintTone={balanceIsLive ? 'text-accent-primary' : (accountReturnPct == null ? 'text-text-muted' : (accountReturnPct >= 0 ? 'text-profit' : 'text-loss'))}
            />
            {/* Realized legs of still-open partial positions are shown beside
                the closed-trade total, not inside it (see partialRealizedPnl). */}
            <Tile label="רווח נקי" value={formatCurrency(stats.totalPnL)} tone={pnlColor(stats.totalPnL)}
              hint={stats.partialRealizedPnL ? `${tradesText(stats.totalTrades)} · ${formatCurrency(stats.partialRealizedPnL)} ממומש בפוזיציות חלקיות` : tradesText(stats.totalTrades)} />
            <Tile label="אחוז הצלחה" value={`${stats.winRate.toFixed(1)}%`} hint={`${stats.winCount}W ${stats.lossCount}L`} />
            <Tile label="מקדם רווח" value={profitFactorText(stats.profitFactor, stats.winCount, stats.lossCount)}
              tone={(stats.winCount + stats.lossCount) === 0 ? 'text-text-muted' : stats.profitFactor >= 1.5 ? 'text-profit' : stats.profitFactor < 1 ? 'text-loss' : ''}
              hint="רווחים חלקי הפסדים" />
            <Tile label="תוחלת" value={formatCurrency(stats.expectancy)} tone={pnlColor(stats.expectancy)}
              hint={`R נטו ממוצע לרווחים ${stats.avgRR.toFixed(2)}`} />
            {/* Percent only against real capital; otherwise the dollar drawdown. */}
            <Tile label="ירידה מקס׳"
              value={stats.maxDrawdown == null ? (stats.maxDrawdownAbsolute > 0 ? formatCurrency(-stats.maxDrawdownAbsolute) : '$0.00') : formatPercent(-Math.abs(stats.maxDrawdown), 1)}
              tone="text-loss"
              hint={stats.maxDrawdown != null && stats.maxDrawdownAbsolute > 0 ? formatCurrency(-stats.maxDrawdownAbsolute) : 'מהשיא'} />
          </m.section>

          <Suspense fallback={(
            <div className="space-y-4 mb-4">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className={`${cardClass} h-72 animate-pulse lg:col-span-2`} />
                <div className={`${cardClass} h-72 animate-pulse`} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((i) => <div key={i} className={`${cardClass} h-64 animate-pulse`} />)}
              </div>
            </div>
          )}>
            <JournalCharts
              analytics={analytics} stats={stats} periodTrades={periodTrades}
              cardClass={cardClass} tooltipStyle={tooltipStyle} pieColors={PIE_COLORS}
              formatCurrency={formatCurrency} onFilterJump={onFilterJump}
            />
          </Suspense>

          <PerformanceBreakdownCard data={breakdown} />

          {/* By asset beside long vs short, as on the public demo. */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
            <div className={`${cardClass} p-5 lg:col-span-2 min-w-0`}>
              <h3 className="text-sm font-semibold text-text-primary mb-3">ביצועים לפי נכס</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs text-text-muted text-right">
                    <th className="pb-2 font-normal">נכס</th>
                    <th className="pb-2 font-normal">עסקאות</th>
                    <th className="pb-2 font-normal">% הצלחה</th>
                    <th className="pb-2 font-normal text-left">רווח/הפסד</th>
                  </tr></thead>
                  <tbody>
                    {analytics.byPair.map((p) => (
                      <tr key={p.pair} onClick={() => onFilterJump({ search: p.pair })}
                        className="border-t border-border-primary cursor-pointer hover:bg-bg-tertiary transition-colors">
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-2" dir="ltr">
                            <CoinIcon pair={p.pair} className="w-5 h-5" />
                            <span className="font-medium text-text-primary">{p.pair}</span>
                          </span>
                        </td>
                        <td className="py-2.5 tabular-nums text-text-secondary">{p.wins + p.losses}</td>
                        <td className="py-2.5 tabular-nums text-text-secondary">{p.winRate.toFixed(1)}%</td>
                        <td className={`py-2.5 tabular-nums text-left font-medium ${pnlColor(p.pnl)}`}><bdi>{formatCurrency(p.pnl)}</bdi></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-text-muted mt-3">לחץ על שורה לסינון עסקאות לפי נכס</p>
            </div>

            {(analytics.longCount > 0 || analytics.shortCount > 0) ? (
              <div className={`${cardClass} p-5 min-w-0`} data-testid="long-short-card">
                <h3 className="text-sm font-semibold text-text-primary mb-1">לונג מול שורט</h3>
                {[
                  { side: 'long', label: 'לונג', count: analytics.longCount, wins: analytics.longWins, rate: analytics.longWinRate, pnl: analytics.longPnl },
                  { side: 'short', label: 'שורט', count: analytics.shortCount, wins: analytics.shortWins, rate: analytics.shortWinRate, pnl: analytics.shortPnl },
                ].map((d) => (
                  <button key={d.side} type="button" onClick={() => onFilterJump({ direction: d.side })}
                    className="block w-full text-right py-3 border-t border-border-primary first-of-type:border-t-0 hover:opacity-80 transition-opacity">
                    <span className="flex items-center justify-between">
                      <span className={`font-medium ${d.side === 'long' ? 'text-long' : 'text-short'}`}>{d.label}</span>
                      <span className={`tabular-nums ${pnlColor(d.pnl)}`}><bdi>{formatCurrency(d.pnl)}</bdi></span>
                    </span>
                    <span className="block mt-2 h-1.5 rounded-full bg-bg-tertiary overflow-hidden">
                      <span className="block h-full rounded-full bg-accent-primary transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, d.rate || 0))}%` }} />
                    </span>
                    <span className="block mt-1.5 text-xs text-text-muted">{tradesText(d.count)} · {d.wins}W · {(d.rate || 0).toFixed(1)}% הצלחה</span>
                  </button>
                ))}
              </div>
            ) : <div className="hidden lg:block" />}
          </div>

          {/* Everything else, grouped like a settings list. */}
          <section className={`${cardClass} p-5 mb-4`} aria-labelledby="more-metrics-title" data-testid="more-metrics">
            <h3 id="more-metrics-title" className="text-sm font-semibold text-text-primary mb-1">מדדים נוספים</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 md:gap-x-8">
              <MetricList title="תשואה וסיכון" items={[
                { label: 'תשואה/תנודתיות', value: formatRatioText(stats.sharpeRatio) },
                // Calmar needs real capital — without a starting balance it is null.
                { label: 'תשואה/ירידה מקסימלית', value: stats.calmarRatio == null ? '—' : formatRatioText(stats.calmarRatio) },
                { label: 'תשואה/הפסדים', value: stats.sortinoRatio === Infinity ? '∞' : formatRatioText(stats.sortinoRatio) },
                { label: 'התאוששות', value: formatRatioText(stats.recoveryFactor), color: stats.recoveryFactor >= 1 ? 'text-profit' : 'text-loss' },
                { label: 'סיכון/סיכוי נטו', value: `1:${stats.avgRR.toFixed(2)}` },
                { label: 'עמלות וסוואפ', value: formatCurrency(-stats.totalFees), color: stats.totalFees < 0 ? 'text-profit' : 'text-loss' },
              ]} />
              <MetricList title="רווחים והפסדים" items={[
                { label: 'ממוצע רווח', value: formatCurrency(analytics.avgWin), color: 'text-profit' },
                { label: 'ממוצע הפסד', value: formatCurrency(-analytics.avgLoss), color: 'text-loss' },
                { label: 'רווח מקס׳', value: formatCurrency(analytics.largestWin), color: 'text-profit' },
                { label: 'הפסד מקס׳', value: formatCurrency(analytics.largestLoss), color: 'text-loss' },
                { label: 'רצף רווחים', value: analytics.maxWin, color: 'text-profit' },
                { label: 'רצף הפסדים', value: analytics.maxLoss, color: 'text-loss' },
              ]} />
              <MetricList title="פעילות" items={[
                { label: 'רצף נוכחי', value: streakText, color: streakColor },
                { label: 'ימי מסחר', value: stats.tradingDays },
                { label: 'עסקאות/יום', value: stats.tradesPerDay.toFixed(1) },
                { label: 'משך ממוצע', value: formatDuration(stats.avgDurationHours) },
                { label: `לונג (${analytics.longCount})`, value: `${analytics.longWinRate.toFixed(0)}%`, color: 'text-long' },
                { label: `שורט (${analytics.shortCount})`, value: `${analytics.shortWinRate.toFixed(0)}%`, color: 'text-short' },
              ]} />
            </div>
          </section>

          <JournalRCard trades={periodTrades} />

          <RiskAnalysisCard rows={riskRows} noR="R מחושב לפי הסטופ של העסקה." />

          <div className="mb-4">
            <TradeHeatmap trades={periodTrades} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
            <Suspense fallback={<div className={`${cardClass} p-5 h-56 animate-pulse`} />}>
              <SessionAnalysisChart data={stats.sessionPerformance} />
            </Suspense>
            <Suspense fallback={<div className={`${cardClass} p-5 h-56 animate-pulse`} />}>
              <DayOfWeekChart data={stats.dayOfWeekPerformance} />
            </Suspense>
            {analytics?.byTag?.length > 0 && (
              <div className={`${cardClass} p-5`}>
                <h3 className="text-sm font-semibold text-text-primary mb-3">ביצועים לפי תגית</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-xs text-text-muted text-right">
                      <th className="pb-2 font-normal">תגית</th>
                      <th className="pb-2 font-normal">עסקאות</th>
                      <th className="pb-2 font-normal">% הצלחה</th>
                      <th className="pb-2 font-normal">רווח/הפסד</th>
                    </tr></thead>
                    <tbody>
                      {analytics.byTag.map((t) => (
                        <tr key={t.tag} onClick={() => onFilterJump({ tag: t.tag })}
                          className="border-t border-border-primary cursor-pointer hover:bg-bg-tertiary transition-colors">
                          <td className="py-2.5 text-text-primary font-medium">{TAG_LABELS[t.tag] || t.tag} <span className="text-text-muted text-[10px] opacity-50">↗</span></td>
                          <td className="py-2.5 tabular-nums text-text-secondary">{t.count}</td>
                          <td className="py-2.5 tabular-nums text-text-secondary">{t.winRate.toFixed(1)}%</td>
                          <td className={`py-2.5 tabular-nums font-medium ${pnlColor(t.pnl)}`}>{formatCurrency(t.pnl)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <TagMistakeStatsPanel trades={periodTrades} onFilterJump={onFilterJump} customFields={customFields} />

          <SetupStatsTable stats={setupStats} onSetupClick={(name) => onFilterJump({ setup: name })} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <StrategyPerformanceTable
              data={analytics?.byStrategy}
              onStrategyClick={(name) => onFilterJump({ strategy: name })}
            />
            {analytics?.byTimeframe?.length > 0 && (
              <div className={`${cardClass} p-5`}>
                <h3 className="text-sm font-semibold text-text-primary mb-3">ביצועים לפי טווח זמן</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-xs text-text-muted text-right">
                      <th className="pb-2 font-normal">טווח זמן</th>
                      <th className="pb-2 font-normal">עסקאות</th>
                      <th className="pb-2 font-normal">% הצלחה</th>
                      <th className="pb-2 font-normal">רווח/הפסד</th>
                    </tr></thead>
                    <tbody>
                      {analytics.byTimeframe.map((tf) => (
                        <tr key={tf.timeframe} onClick={() => onFilterJump({ timeframe: tf.timeframe })}
                          className="border-t border-border-primary cursor-pointer hover:bg-bg-tertiary transition-colors">
                          <td className="py-2.5 text-text-primary font-medium">{tf.timeframe} <span className="text-text-muted text-[10px] opacity-50">↗</span></td>
                          <td className="py-2.5 tabular-nums text-text-secondary">{tf.total}</td>
                          <td className="py-2.5 tabular-nums text-text-secondary">{tf.winRate.toFixed(1)}%</td>
                          <td className={`py-2.5 tabular-nums font-medium ${pnlColor(tf.pnl)}`}>{formatCurrency(tf.pnl)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-text-muted mt-3">לחץ על שורה לסינון עסקאות לפי טווח זמן</p>
              </div>
            )}
          </div>

          <div className="mb-4">
            <MonthlyPerformanceTable data={stats.monthlyPerformance} />
          </div>
        </>
      )}
    </>
  );
}
