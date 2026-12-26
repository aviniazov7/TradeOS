import { CONTEXT_LABELS, contextItems } from '../../utils/tradeContext';
import { BIAS_TONES } from './biasTones';

// The market context a trade was saved with, for its details window. One line that
// wraps, so a long answer is never cut. Nothing is shown for a trade without one.
export default function MarketContextLine({ trade }) {
  const items = contextItems(trade);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border-primary/60 bg-bg-tertiary/60 px-3 py-2 text-xs" data-testid="trade-context">
      <span className="text-[11px] font-semibold text-text-muted">הקשר שוק</span>
      {items.map(({ label, value }) => (
        <span key={label} className="text-text-secondary">
          {label} <bdi className={`font-semibold ${(label === CONTEXT_LABELS.directionBias && BIAS_TONES[value]?.word) || 'text-text-primary'}`}>{value}</bdi>
        </span>
      ))}
    </div>
  );
}
