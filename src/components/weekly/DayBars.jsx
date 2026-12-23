import { useState } from 'react';
import { formatCurrency } from '../../utils/formatters';
import { weekdayOf } from '../../utils/israelClock';
import { WEEKDAY_LETTERS, WEEKDAY_NAMES, dayMonth, tradesCount } from '../../utils/weeklySummaryText';
import { moneyTone } from './weeklyStyles';

// "+$210", "-$1.2K": money that fits above one bar on a phone.
function barMoney(v) {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '+';
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${sign}$${Math.round(a / 1e3)}K`;
  return a >= 1e3 ? `${sign}$${(a / 1e3).toFixed(1)}K` : `${sign}$${Math.round(a)}`;
}

// The days at the two ends open their box towards the middle of the card.
const boxSide = (i) => {
  if (i < 2) return 'right-0';
  return i > 4 ? 'left-0' : 'left-1/2 -translate-x-1/2';
};

/** The net of every day of the week, from a zero line. Sunday is on the right. */
export default function DayBars({ days, today }) {
  const [active, setActive] = useState(null);
  const up = Math.max(0, ...days.map((d) => d.net));
  const down = Math.max(0, ...days.map((d) => -d.net));
  const span = up + down;
  const zero = span ? (up / span) * 100 : 50;

  return (
    <div className="flex min-h-44 flex-1 gap-1" data-testid="weekly-days" onMouseLeave={() => setActive(null)}>
      {days.map(({ day, trades, net }, i) => {
        const size = span ? (Math.abs(net) / span) * 100 : 0;
        const name = `${WEEKDAY_NAMES[weekdayOf(day)]} ${dayMonth(day)}`;
        const text = trades ? `${tradesCount(trades)}, ${formatCurrency(net)}` : 'אין עסקאות';
        return (
          <button key={day} type="button" aria-label={`${name}: ${text}`}
            onMouseEnter={() => setActive(day)} onFocus={() => setActive(day)} onBlur={() => setActive(null)} onClick={() => setActive(day)}
            className={`relative flex min-w-0 flex-1 flex-col rounded-lg ${active === day ? 'bg-bg-tertiary' : ''} ${day > today ? 'opacity-40' : ''}`}>
            {/* Room for the amounts above the highest bar and under the lowest one. */}
            <span aria-hidden className={`relative mt-5 w-full flex-1 ${down ? 'mb-5' : ''}`}>
              <span className="absolute inset-x-[-2px] h-px bg-border-hover" style={{ top: `${zero}%` }} />
              {trades > 0 && (
                <>
                  <span data-bar={net < 0 ? 'loss' : 'profit'}
                    className={`absolute left-1/2 w-6 max-w-[70%] -translate-x-1/2 ${net < 0 ? 'rounded-b-[4px] bg-loss' : 'rounded-t-[4px] bg-profit'}`}
                    style={net < 0 ? { top: `${zero}%`, height: `${size}%`, minHeight: 2 } : { bottom: `${100 - zero}%`, height: `${size}%`, minHeight: 2 }} />
                  <span dir="ltr" className="absolute inset-x-0 text-center text-[10px] leading-5 tabular-nums text-text-secondary sm:text-[11px]"
                    style={net < 0 ? { top: `${zero + size}%` } : { bottom: `${100 - zero + size}%` }}>
                    {barMoney(net)}
                  </span>
                </>
              )}
            </span>
            <span aria-hidden className={`py-1 text-center text-xs ${day === today ? 'font-bold text-text-primary' : 'text-text-muted'}`}>
              {WEEKDAY_LETTERS[weekdayOf(day)]}
            </span>
            {active === day && (
              // Under the day and one line high, so it hides neither the bars nor the numbers.
              <span aria-hidden className={`pointer-events-none absolute top-full z-10 mt-0.5 whitespace-nowrap rounded-lg border border-border-primary px-2.5 py-1 text-xs text-text-secondary shadow-lg ${boxSide(i)}`}
                style={{ background: 'var(--color-bg-overlay)' }}>
                {name}: {trades
                  ? <>{tradesCount(trades)}, <span className={`font-semibold ${moneyTone(net)}`}>{formatCurrency(net)}</span></>
                  : 'אין עסקאות'}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
