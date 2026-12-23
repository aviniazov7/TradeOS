import { formatCurrency } from '../../utils/formatters';
import { directionName, tradeWhen } from '../../utils/weeklySummaryText';
import { moneyTone } from './weeklyStyles';

/** One trade in one line: the market, the direction, when it was opened, and the money. */
export function TradeLine({ trade }) {
  const { pair, direction, money } = trade;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="flex min-w-0 items-center gap-2 text-text-muted">
        <span className="truncate font-medium text-text-primary"><bdi>{pair || 'ללא שם'}</bdi></span>
        {direction && <span className={direction === 'short' ? 'text-short' : 'text-long'}>{directionName(direction)}</span>}
        <span className="shrink-0">{tradeWhen(trade)}</span>
      </span>
      <span className={`shrink-0 tabular-nums ${moneyTone(money)}`}>{formatCurrency(money)}</span>
    </div>
  );
}
