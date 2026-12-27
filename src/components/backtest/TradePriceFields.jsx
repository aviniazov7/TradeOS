import { PRICE_FIELDS, pricesProblem } from '../../utils/backtestPrices';

/** The prices of a trade that is typed in by hand. All four may stay empty. */
export default function TradePriceFields({ form, onChange, inputClass, labelClass }) {
  const problem = pricesProblem(form);
  return (
    <fieldset data-testid="trade-prices" className="min-w-0">
      <legend className={labelClass}>מחירים <span className="text-text-muted/60">(לא חובה, מהם מחושבים ה-R והסטופ)</span></legend>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PRICE_FIELDS.map(({ key, label }) => (
          <div key={key} className="min-w-0">
            <label htmlFor={`bt-${key}`} className="block text-[11px] text-text-secondary mb-1">{label}</label>
            <input id={`bt-${key}`} type="number" step="any" min="0" inputMode="decimal" dir="ltr" value={form[key]} onChange={(e) => onChange(key, e.target.value)}
              aria-describedby={problem ? 'bt-prices-problem' : undefined} className={inputClass} />
          </div>
        ))}
      </div>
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
