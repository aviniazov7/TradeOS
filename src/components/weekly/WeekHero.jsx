import { formatCurrency } from '../../utils/formatters';
import DayBars from './DayBars';
import { card, moneyTone } from './weeklyStyles';

function Stat({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary sm:text-base">{children}</dd>
    </div>
  );
}

/** The week in numbers: the net, how it was made, and every day of it. */
export default function WeekHero({ summary, today, className = '' }) {
  const { net, trades, wins, losses, winRate, previous, finished, days } = summary;
  return (
    <section aria-label="השבוע במספרים" className={`${card} flex flex-col gap-4 ${className}`} data-testid="weekly-hero">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <p className="text-xs text-text-muted">{finished ? 'רווח נקי בשבוע' : 'רווח נקי בשבוע, עד היום'}</p>
          <p className={`mt-0.5 text-3xl font-bold tabular-nums sm:text-4xl ${moneyTone(net)}`} data-testid="weekly-net">{formatCurrency(net)}</p>
        </div>
        <dl className="grid w-full grid-cols-3 gap-3 sm:w-auto sm:gap-8">
          <Stat label="עסקאות">{trades}</Stat>
          <Stat label="הצלחה">
            {wins + losses > 0 ? `${Math.round(winRate)}%` : 'אין'}
          </Stat>
          <Stat label="בשבוע שלפני">
            {previous ? <span className={moneyTone(previous.net)}>{formatCurrency(previous.net)}</span> : 'לא סחרת'}
          </Stat>
        </dl>
      </div>
      <DayBars days={days} today={today} />
    </section>
  );
}
