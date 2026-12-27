import { PRICE_FIELDS, priceScale, pricesProblem } from '../../utils/backtestPrices';

/** The trade as a line from its stop to its target, with a dot where it was closed. */
function TradeLine({ form }) {
  const scale = priceScale(form);
  if (!scale) return null;
  const { entry, exit, targetR, exitR } = scale;
  const tone = exitR > 0 ? 'bg-profit' : exitR < 0 ? 'bg-loss' : 'bg-yellow-400';
  return (
    <div data-testid="trade-line" role="img" className="mt-2 flex items-center gap-2 text-[11px] font-semibold"
      aria-label={[`סיכון 1R`, targetR && `יעד ${targetR}R`, exitR !== null && `יציאה ${exitR}R`].filter(Boolean).join(', ')}>
      <span className="text-loss">סטופ</span>
      <div className="relative h-2 flex-1 rounded-full overflow-visible">
        <span className="absolute inset-y-0 start-0 rounded-s-full bg-loss/35 motion-safe:transition-all duration-300" style={{ width: `${entry}%` }} />
        <span className="absolute inset-y-0 end-0 rounded-e-full bg-profit/35 motion-safe:transition-all duration-300" style={{ width: `${100 - entry}%` }} />
        <span className="absolute -inset-y-0.5 w-0.5 bg-text-secondary motion-safe:transition-all duration-300" style={{ insetInlineStart: `calc(${entry}% - 1px)` }} />
        {exit !== null && <span className={`absolute top-1/2 w-3.5 h-3.5 -mt-[7px] rounded-full ring-2 ring-bg-secondary motion-safe:transition-all duration-300 ${tone}`} style={{ insetInlineStart: `calc(${exit}% - 7px)` }} />}
      </div>
      <span className="text-profit whitespace-nowrap">{targetR ? <>יעד <span dir="ltr">{targetR}R</span></> : 'רווח'}</span>
    </div>
  );
}

/** The prices of a trade that is typed in by hand. All four may stay empty. */
export default function TradePriceFields({ form, onChange, inputClass, labelClass }) {
  const problem = pricesProblem(form);
  return (
    <fieldset data-testid="trade-prices" className="min-w-0">
      <legend className={labelClass}>מחירים <span className="text-text-muted/60">(ה-R והסטופ מחושבים מהם)</span></legend>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PRICE_FIELDS.map(({ key, label }) => (
          <div key={key} className="min-w-0">
            <label htmlFor={`bt-${key}`} className="block text-[11px] text-text-secondary mb-1">{label}</label>
            <input id={`bt-${key}`} type="number" step="any" min="0" inputMode="decimal" dir="ltr" value={form[key]} onChange={(e) => onChange(key, e.target.value)}
              aria-describedby={problem ? 'bt-prices-problem' : undefined} className={inputClass} />
          </div>
        ))}
      </div>
      <TradeLine form={form} />
      {problem && <p id="bt-prices-problem" role="status" className="mt-1 text-[11px] text-yellow-400">{problem}</p>}
    </fieldset>
  );
}

/** What the prices say, when the user typed something else. Pressing it takes it. */
export function MeasuredHint({ value, current, unit, onUse }) {
  if (value == null || current === '' || Number(current) === value) return null;
  return (
    <button type="button" onClick={() => onUse(value)} title="לקחת את המספר הזה"
      className="mt-1 block max-w-full text-right text-[11px] leading-snug text-accent-primary hover:underline cursor-pointer">
      לפי המחירים: <span dir="ltr">{value}{unit}</span>
    </button>
  );
}
