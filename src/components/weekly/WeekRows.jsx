import { TrendingDown, TrendingUp } from 'lucide-react';
import SectionTitle from '../shared/SectionTitle';
import { formatCurrency } from '../../utils/formatters';
import { directionName, rowLabel, tradeWhen } from '../../utils/weeklySummaryText';
import { TradeLine } from './TradeLine';
import { card, moneyTone } from './weeklyStyles';

const SIDES = {
  worked: { title: 'מה עבד', Icon: TrendingUp, none: 'לא נסגרה עסקה ברווח בשבוע הזה.', single: 'העסקה הטובה ביותר' },
  cost: { title: 'מה עלה כסף', Icon: TrendingDown, none: 'לא נסגרה עסקה בהפסד בשבוע הזה.', single: 'העסקה הגרועה ביותר' },
};

/**
 * What worked, or what cost money: up to three groups of trades, and the one
 * trade that moved most. `note` says why the rows do not add up to the total.
 */
export default function WeekRows({ side, rows, trade, note }) {
  const { title, Icon, none, single } = SIDES[side];
  return (
    <section aria-label={title} className={card} data-testid={`weekly-${side}`}>
      <SectionTitle icon={Icon}>{title}</SectionTitle>
      {!rows.length && <p className="text-sm text-text-secondary">{none}</p>}
      <ul>
        {rows.map((row) => {
          const { name, kind, count } = rowLabel(row);
          // A row that is one trade is the trade that moved most.
          const about = row.by === 'trade' ? [directionName(trade.direction), tradeWhen(trade)] : [count];
          return (
            <li key={`${row.by}:${row.value}`} className="flex items-center justify-between gap-3 border-t border-border-primary py-2.5 first:border-t-0 first:pt-0">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-text-primary"><bdi>{name}</bdi></span>
                <span className="block text-[11px] text-text-muted">{[kind, ...about].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={`shrink-0 text-sm font-semibold tabular-nums ${moneyTone(row.net)}`}>{formatCurrency(row.net)}</span>
            </li>
          );
        })}
      </ul>
      {trade && !rows.some((row) => row.by === 'trade') && (
        <div className="border-t border-border-primary pt-2.5">
          <p className="text-[11px] text-text-muted">{single}</p>
          <TradeLine trade={trade} />
        </div>
      )}
      {note && <p className="mt-2 text-[11px] text-text-muted">אותה עסקה יכולה להיספר ביותר משורה אחת.</p>}
    </section>
  );
}
