import { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import EquityCurveChart from '../analytics/EquityCurveChart';
import TradeDurationChart from '../analytics/TradeDurationChart';
import { chartTick, dayKeyLabel, fitDomain, ltrTick } from '../../utils/chartTicks';

// The journal's analytics charts. Split out so `recharts` (~414 kB) is only
// downloaded when the analytics tab is opened — it used to load eagerly on the
// trades tab, which is the default landing view.
//
// Layout: equity curve beside daily P&L, then the result split beside trade
// duration. Axis text is LTR: in the RTL page it anchored the wrong way and
// ran into the plot.
export default function JournalCharts({
  analytics, stats, periodTrades, cardClass, tooltipStyle, pieColors, formatCurrency, onFilterJump,
}) {
  const daily = useMemo(() => {
    const rows = analytics?.dailyPnL || [];
    const years = new Set(rows.map((d) => String(d.key).slice(0, 4)));
    return rows.map((d) => ({ ...d, label: dayKeyLabel(d.key, years.size > 1) }));
  }, [analytics]);
  const equityDomain = useMemo(
    () => fitDomain((stats.equityChartData || []).map((p) => p.equity)),
    [stats.equityChartData],
  );

  if (!analytics) return null;

  return (
    <div className="space-y-4 mb-4 [&_.recharts-wrapper]:[direction:ltr]" data-testid="journal-charts">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 min-w-0">
          <EquityCurveChart data={stats.equityChartData} yDomain={equityDomain} />
        </div>

        <div className={`${cardClass} p-5 h-full min-h-[280px] flex flex-col min-w-0`}>
          <h3 className="text-sm font-semibold text-text-primary mb-3 shrink-0">רווח/הפסד יומי</h3>
          <div className="flex-1 min-h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily}>
                <XAxis dataKey="label" tick={chartTick} axisLine={false} tickLine={false} minTickGap={16} />
                <YAxis tick={chartTick} axisLine={false} tickLine={false} orientation="right" width={48} tickFormatter={ltrTick} />
                <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: 'var(--color-text-secondary)', fontSize: '12px' }} itemStyle={{ color: 'var(--color-text-primary)' }} cursor={{ fill: 'var(--color-bg-tertiary)' }} formatter={(val) => [formatCurrency(val), 'רווח/הפסד']} />
                <Bar dataKey="pnl" radius={[4, 4, 0, 0]} animationDuration={800}>
                  {daily.map((entry) => (
                    <Cell key={entry.key || entry.date} fill={entry.pnl >= 0 ? 'var(--status-profit)' : 'var(--status-loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <div className={`${cardClass} p-5 h-full min-h-[260px] flex flex-col`}>
          <h3 className="text-sm font-semibold text-text-primary mb-3 shrink-0">התפלגות תוצאות</h3>
          <div className="flex-1 min-h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={analytics.pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={72} paddingAngle={3} stroke="none">
                  {analytics.pieData.map((d) => <Cell key={d.name} fill={pieColors[d.name]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: 'var(--color-text-secondary)', fontSize: '12px' }} itemStyle={{ color: 'var(--color-text-primary)' }} cursor={{ fill: 'var(--color-bg-tertiary)' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-3 text-xs text-text-secondary mt-1 shrink-0 flex-wrap">
            {analytics.pieData.map((d) => {
              let resultKey = 'breakeven';
              if (d.name === 'רווח') resultKey = 'win';
              else if (d.name === 'הפסד') resultKey = 'loss';
              return (
                <button key={d.name} type="button" onClick={() => onFilterJump({ result: resultKey })}
                  className="flex items-center gap-1.5 cursor-pointer hover:opacity-80 transition-opacity">
                  <span className="w-2 h-2 rounded-full" style={{ background: pieColors[d.name] }} />
                  <span className="text-text-muted">{d.name} ({d.value})</span>
                </button>
              );
            })}
          </div>
        </div>

        <TradeDurationChart trades={periodTrades} />
      </div>
    </div>
  );
}
