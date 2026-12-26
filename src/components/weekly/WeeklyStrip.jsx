import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, ChevronLeft } from 'lucide-react';
import { useNow } from '../terminal/terminalHooks';
import { formatCurrency } from '../../utils/formatters';
import { israelClock } from '../../utils/israelClock';
import { recentWeek } from '../../utils/weeklySchedule';
import { buildWeeklySummary, weeksWithTrades } from '../../utils/weeklySummary';
import { hasAdvice, improveTitle, weekRange } from '../../utils/weeklySummaryText';

/** The weekly summary in one line on the home page. Nothing when no trade closed in this week or in the last one. */
export default function WeeklyStrip({ trades, hidden }) {
  const today = israelClock(useNow(60000)).day;
  const summary = useMemo(() => {
    const week = recentWeek(today, weeksWithTrades(trades));
    return week && buildWeeklySummary(trades, { week, today });
  }, [trades, today]);
  if (!summary) return null;
  const { net, trades: count, improve } = summary;
  const closed = count === 1 ? 'נסגרה עסקה אחת' : `נסגרו ${count} עסקאות`;
  return (
    <Link to="/weekly" className="panel weekly-strip" data-testid="weekly-strip">
      <CalendarCheck className="weekly-strip__icon" aria-hidden />
      <span className="weekly-strip__text">
        <span className="weekly-strip__title">הסיכום השבועי</span>
        <span className="weekly-strip__one">{hasAdvice(improve) ? `לשפר: ${improveTitle(improve)}` : closed}</span>
      </span>
      <span className="weekly-strip__net">
        <strong className={`num ${net > 0 ? 'profit' : net < 0 ? 'loss' : ''}`}>{hidden ? '••••' : formatCurrency(net)}</strong>
        <span>{weekRange(summary.week, summary.through, today)}</span>
      </span>
      <ChevronLeft className="w-4 h-4 weekly-strip__go" aria-hidden />
    </Link>
  );
}
