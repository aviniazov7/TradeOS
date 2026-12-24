import { CheckCircle2, RotateCcw, Target } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import { followUpText, improveReason, improveTitle, tradesCount } from '../../utils/weeklySummaryText';
import { TradeLine } from './TradeLine';
import { card, moneyTone } from './weeklyStyles';

function Amount({ label, money, children }) {
  return (
    <div className="min-w-0 rounded-xl bg-bg-tertiary px-3 py-2.5">
      <p className="text-[11px] text-text-muted">{label}</p>
      <p className={`text-base font-bold tabular-nums ${moneyTone(money)}`}>{formatCurrency(money)}</p>
      <p className="text-[11px] leading-snug text-text-muted">{children}</p>
    </div>
  );
}

/** One thing to do differently next week, what it cost, and whether last week's came back. */
export default function OneThing({ summary, followUp }) {
  const { improve, trades, weeks, windowTrades } = summary;
  const { week, window, list, repeats } = improve;
  // Two boxes with the same number would say nothing twice.
  const onlyNow = window?.trades === week.trades;
  return (
    <section aria-label="דבר אחד לשפר" className={`${card} flex flex-col gap-3 border-accent-primary/40`} data-testid="weekly-improve">
      <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-primary">
        <Target aria-hidden className="h-4 w-4" /> דבר אחד לשפר
      </h2>
      <div>
        <p className="text-xl font-bold leading-snug text-text-primary">{improveTitle(improve)}</p>
        <p className="mt-1 text-sm leading-relaxed text-text-secondary">{improveReason({ improve, trades, weeks, windowTrades })}</p>
      </div>
      {window && (
        <div className={`grid gap-2 ${onlyNow ? '' : 'grid-cols-2'}`}>
          <Amount label="בשבוע הזה" money={week.money}>
            {tradesCount(week.trades)}{onlyNow && windowTrades > trades ? `. לא קרה ב-${weeks - 1} השבועות שלפני.` : ''}
          </Amount>
          {!onlyNow && (
            <Amount label={`ב-${weeks} שבועות`} money={window.money}>
              {tradesCount(window.trades)}{repeats ? `, הפסד ב-${window.badWeeks} שבועות` : ''}
            </Amount>
          )}
        </div>
      )}
      {list.length > 0 && (
        <div>
          <p className="text-[11px] text-text-muted">{list.length < week.trades ? 'היקרות ביותר בשבוע הזה' : 'העסקאות בשבוע הזה'}</p>
          <ul>{list.map((trade, i) => <li key={trade.id || i}><TradeLine trade={trade} /></li>)}</ul>
        </div>
      )}
      {followUp && (
        <div className="mt-auto flex items-start gap-2 border-t border-border-primary pt-3 text-xs leading-relaxed text-text-secondary" data-testid="weekly-followup">
          {followUp.trades
            ? <RotateCcw aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-breakeven" />
            : <CheckCircle2 aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-profit" />}
          <p>המטרה מהשבוע שלפני: <span className="font-semibold text-text-primary">{improveTitle(followUp)}</span>. {followUpText(followUp)}</p>
        </div>
      )}
    </section>
  );
}
