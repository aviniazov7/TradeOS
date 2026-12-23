import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { m } from 'framer-motion';
import { CalendarCheck, CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react';
import EmptyState from '../shared/EmptyState';
import PageHeader from '../shared/PageHeader';
import { useNow } from '../terminal/terminalHooks';
import { useDemoMode } from '../../hooks/useDemoMode';
import { useTrades } from '../../hooks/useTrades';
import { overlayDemo } from '../../utils/demoData';
import { isDayKey, israelClock, shiftDay, weekStartOf } from '../../utils/israelClock';
import { defaultWeek, nearestWeek } from '../../utils/weeklySchedule';
import { buildWeeklySummary, weeklyFollowUp, weeksWithTrades } from '../../utils/weeklySummary';
import { weekName, weekRange } from '../../utils/weeklySummaryText';
import OneThing from './OneThing';
import WeekHero from './WeekHero';
import WeekRows from './WeekRows';
import WeeklyPush from './WeeklyPush';
import { card } from './weeklyStyles';

function WeekSwitch({ week, today, first, onChange }) {
  const arrow = 'grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg text-text-secondary transition-colors hover:text-text-primary disabled:cursor-default disabled:opacity-30';
  return (
    <div className="flex w-full items-center rounded-xl border border-border-primary bg-bg-tertiary p-0.5 sm:w-auto">
      <button type="button" aria-label="לשבוע הקודם" className={arrow} disabled={week <= first} onClick={() => onChange(shiftDay(week, -7))}>
        <ChevronRight aria-hidden className="h-5 w-5" />
      </button>
      <p className="min-w-36 flex-1 text-center leading-tight" aria-live="polite" data-testid="weekly-week">
        <span className="block text-sm font-semibold tabular-nums text-text-primary">{weekRange(week, shiftDay(week, 6), today)}</span>
        <span className="block text-[11px] text-text-muted">{weekName(week, today)}</span>
      </p>
      <button type="button" aria-label="לשבוע הבא" className={arrow} disabled={week >= weekStartOf(today)} onClick={() => onChange(shiftDay(week, 7))}>
        <ChevronLeft aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}

function Loading() {
  return (
    <div aria-hidden className="grid animate-pulse gap-4 lg:grid-cols-3" data-testid="weekly-loading">
      <div className={`${card} h-72 lg:col-span-2`} />
      <div className={`${card} h-72`} />
      <div className={`${card} h-52`} />
      <div className={`${card} h-52`} />
      <div className={`${card} h-52`} />
    </div>
  );
}

// "הסיכום השבועי": one week, Sunday to Saturday in Israel, from every journal.
// The link from the notification opens the week it was about (?w=).
export default function WeeklySummaryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = israelClock(useNow(60000)).day;
  const { trades: real, loading } = useTrades();
  const { active: demo } = useDemoMode();
  const { trades, active: sample } = useMemo(() => overlayDemo({ active: demo && !loading, trades: real }), [demo, loading, real]);

  // A closing date that is still ahead is a typo. It must not open a week nobody has reached.
  const weeks = useMemo(() => weeksWithTrades(trades).filter((w) => w <= today), [trades, today]);
  const asked = params.get('w');
  const week = isDayKey(asked) && asked <= today ? weekStartOf(asked) : defaultWeek(today, weeks);
  const summary = useMemo(() => buildWeeklySummary(trades, { week, today }), [trades, week, today]);
  const followUp = useMemo(() => weeklyFollowUp(trades, { week }), [trades, week]);
  // The arrows replace the page in the browser's history, so "back" leaves it.
  const open = (to) => setParams({ w: to }, { replace: true });
  const other = nearestWeek(week, weeks);

  return (
    <m.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <PageHeader
        icon={CalendarCheck}
        title="הסיכום השבועי"
        subtitle="מה עבד, מה עלה כסף, ודבר אחד לשפר"
        actions={weeks.length > 0 && <WeekSwitch week={week} today={today} first={weeks[0]} onChange={open} />}
      />
      {loading && <Loading />}
      {!loading && !weeks.length && (
        <div className={card}>
          <EmptyState icon={CalendarX2} title="עוד אין עסקאות סגורות"
            description="הסיכום נבנה מהעסקאות ביומן שלך. הוא יופיע כאן אחרי שתסגור את הראשונה."
            actionLabel="ליומן המסחר" onAction={() => navigate('/journal')} />
        </div>
      )}
      {!loading && weeks.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          {summary.trades > 0 ? (
            <>
              <WeekHero className="lg:col-span-2" summary={summary} today={today} />
              <OneThing summary={summary} followUp={followUp} />
              <WeekRows side="worked" rows={summary.worked} trade={summary.best} note={summary.worked.length > 1} />
              <WeekRows side="cost" rows={summary.cost} trade={summary.worst} note={summary.worked.length < 2 && summary.cost.length > 1} />
            </>
          ) : (
            <div className={`${card} lg:col-span-2`} data-testid="weekly-empty">
              <EmptyState icon={CalendarX2} title="לא נסגרו עסקאות בשבוע הזה" description="השבוע הקרוב ביותר שיש בו עסקאות:"
                actionLabel={weekRange(other, shiftDay(other, 6), today)} onAction={() => open(other)} />
            </div>
          )}
          <WeeklyPush summary={summary} sample={sample} />
        </div>
      )}
    </m.div>
  );
}
