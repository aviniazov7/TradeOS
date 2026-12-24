import { useState } from 'react';
import { formatRText } from '../../utils/signedNumbers';

const MAX_LABELS = 6;

// 5 → "+5R", 2.5 → "+2.5R", 0.25 → "+0.25R": as many digits as the bars need.
const digitsOf = (width) => [0, 1].find((d) => Math.abs(width * 10 ** d - Math.round(width * 10 ** d)) < 1e-6) ?? 2;

/**
 * Where the simulated scenarios ended: one bar per range of the final result,
 * lowest on the left. Plain bars, like the R card of the journal.
 */
export default function ScenarioSpread({ simulation, className = '' }) {
  const { bars, runs, profitable, profitPercent, total } = simulation;
  const [picked, setPicked] = useState(null);
  const width = bars[0].to - bars[0].from;
  const digits = digitsOf(width);
  const label = (v) => formatRText(v, digits);
  const tallest = Math.max(...bars.map((bar) => bar.count));
  // Labels sit on the edges between bars, spaced from zero so zero always has one.
  const every = Math.ceil(bars.length / MAX_LABELS);
  const edges = [...bars.map((bar) => bar.from), bars[bars.length - 1].to]
    .map((value, i) => ({ value, at: (i / bars.length) * 100 }))
    .filter(({ value }) => Math.round(value / width) % every === 0);
  const bar = picked === null ? null : bars[picked];

  return (
    <div className={`min-w-0 ${className}`} data-testid="scenario-spread">
      <p className="text-[11px] text-text-muted mb-2">
        {bar ? (
          <>
            בין <bdi dir="ltr">{label(bar.from)}</bdi> ל-<bdi dir="ltr">{label(bar.to)}</bdi>:
            {' '}<span className="font-semibold text-text-primary">{bar.count.toLocaleString('en-US')} תרחישים</span> ({((bar.count / runs) * 100).toFixed(1)}%)
          </>
        ) : 'התוצאה הסופית של כל התרחישים, ב-R'}
      </p>
      <div dir="ltr" role="img" onPointerLeave={() => setPicked(null)}
        aria-label={`התפלגות התוצאה הסופית: ${profitPercent.toFixed(1)}% מהתרחישים מסתיימים ברווח. ב-90% מהתרחישים התוצאה בין ${formatRText(total.low, 1)} ל-${formatRText(total.high, 1)}.`}
        className="flex h-36 items-end gap-0.5 border-b border-border-primary">
        {bars.map((b, i) => (
          <div key={b.from} className="flex h-full min-w-0 flex-1 items-end" onPointerEnter={() => setPicked(i)} onClick={() => setPicked(i)}>
            <div className={`w-full rounded-t-[4px] transition-opacity ${b.from >= 0 ? 'bg-profit/70' : 'bg-loss/70'} ${picked === null || picked === i ? '' : 'opacity-50'}`}
              style={{ height: b.count ? `max(2px, ${(b.count / tallest) * 100}%)` : 0 }} />
          </div>
        ))}
      </div>
      <div className="relative mt-1 h-4" dir="ltr" aria-hidden="true">
        {edges.map(({ value, at }) => (
          <span key={value} className="absolute whitespace-nowrap text-[10px] tabular-nums text-text-muted"
            style={{ left: `${at}%`, transform: `translateX(${at === 0 ? 0 : at === 100 ? -100 : -50}%)` }}>{label(value)}</span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-secondary">
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-profit/70" />הסתיימו ברווח: {profitable.toLocaleString('en-US')}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-loss/70" />לא הסתיימו ברווח: {(runs - profitable).toLocaleString('en-US')}</span>
      </div>
    </div>
  );
}
