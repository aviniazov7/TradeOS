import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { MAX_EXITS, PRICE_FIELDS, addExit, measuredExits, priceScale, pricesProblem, readPrices, removeExit } from '../../utils/backtestPrices';

const toneOf = (r) => (r > 0 ? 'profit' : r < 0 ? 'loss' : 'even');
const DOT = { profit: 'bg-profit', loss: 'bg-loss', even: 'bg-yellow-400' };
const INK = { profit: 'text-profit', loss: 'text-loss', even: 'text-yellow-400' };

/** The trade as a line from its stop to its target, with a dot where it was closed. */
function TradeLine({ form }) {
  const scale = priceScale(form);
  if (!scale) return null;
  const { entry, exit, targetR, exitR, parts, target, furthestR } = scale;
  const dots = parts || (exit === null ? [] : [{ at: exit, r: exitR }]);
  return (
    <div data-testid="trade-line" role="img" className="mt-2 flex items-center gap-3 text-[11px] font-semibold"
      aria-label={[`סיכון 1R`, targetR && `יעד ${targetR}R`, ...dots.map(({ r }) => `יציאה ${r}R`)].filter(Boolean).join(', ')}>
      <span className="text-loss">סטופ</span>
      <div className="relative h-2 flex-1 rounded-full overflow-visible">
        <span className="absolute inset-y-0 start-0 rounded-s-full bg-loss/35 motion-safe:transition-all duration-300" style={{ width: `${entry}%` }} />
        <span className="absolute inset-y-0 end-0 rounded-e-full bg-profit/35 motion-safe:transition-all duration-300" style={{ width: `${100 - entry}%` }} />
        <span className="absolute -inset-y-0.5 w-0.5 bg-text-secondary motion-safe:transition-all duration-300" style={{ insetInlineStart: `calc(${entry}% - 1px)` }} />
        {target && <span title={`יעד ${targetR}R`} className="absolute -inset-y-0.5 w-0.5 bg-profit motion-safe:transition-all duration-300" style={{ insetInlineStart: `calc(${target}% - 1px)` }} />}
        {dots.map(({ at, r }, i) => (
          <span key={i} className={`absolute top-1/2 w-3.5 h-3.5 -mt-[7px] rounded-full ring-2 ring-bg-secondary motion-safe:transition-all duration-300 ${DOT[toneOf(r)]}`} style={{ insetInlineStart: `calc(${at}% - 7px)` }} />
        ))}
      </div>
      <span className="text-profit whitespace-nowrap">{target ? <span dir="ltr">{furthestR}R</span> : targetR ? <>יעד <span dir="ltr">{targetR}R</span></> : 'רווח'}</span>
    </div>
  );
}

const PRICE_INPUT = { type: 'number', step: 'any', min: '0', inputMode: 'decimal', dir: 'ltr' };

/** The same button beside one exit and above several: it adds one more. */
function AddExit({ onAdd }) {
  return (
    <button type="button" onClick={onAdd} title="סגרת את העסקה בחלקים? לכל חלק יש אחוז ומחיר משלו."
      className="relative -my-px ms-auto inline-flex h-4.5 after:absolute after:-inset-1.5 shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-md bg-accent-primary/15 px-1.5 text-[11px] font-semibold text-accent-primary transition-colors hover:bg-accent-primary/25">
      <Plus aria-hidden className="h-3 w-3" />עוד יציאה
    </button>
  );
}

/**
 * The exits of a trade that was closed in parts: how much, at what price, and the
 * R of each. The last one takes what is left, so the parts are always the whole.
 */
function Exits({ form, onChange, onAdd }) {
  const exits = measuredExits(form);
  const average = readPrices(form).exitPrice;
  const set = (index, key, value) => onChange({ exits: form.exits.map((x, i) => (i === index ? { ...x, [key]: value } : x)) });
  const bare = 'h-full min-w-0 bg-transparent text-sm text-text-primary outline-none';
  return (
    <div data-testid="trade-exits" role="group" aria-label="יציאות" className="mt-1.5">
      <div className="mb-1 flex items-center gap-2 text-xs text-text-muted">
        <span>יציאות</span>
        {average !== null && <span className="text-[11px]">ממוצע <span dir="ltr" className="font-semibold text-text-secondary">{average}</span></span>}
        {exits.length < MAX_EXITS && <AddExit onAdd={onAdd} />}
      </div>
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-border-primary bg-bg-tertiary transition-colors focus-within:border-accent-primary @md:grid-cols-2">
        {exits.map(({ percent, r }, i) => (
          <div key={i} className="flex h-9 items-center border-border-primary not-first:border-t md:h-8 @md:even:border-s @md:nth-2:border-t-0 @md:last:odd:col-span-2">
            <div className="flex h-full w-14 shrink-0 items-center pr-3" dir="ltr">
              {i === exits.length - 1
                ? <span title="מה שנשאר" className="flex-1 text-right text-sm text-text-muted">{percent ?? '-'}</span>
                : <input {...PRICE_INPUT} max="100" id={`bt-exit-percent-${i}`} aria-label={`אחוז ביציאה ${i + 1}`} value={form.exits[i].percent} onChange={(e) => set(i, 'percent', e.target.value)} className={`${bare} w-full text-right`} />}
              <span aria-hidden className="ps-0.5 text-xs text-text-muted">%</span>
            </div>
            <input {...PRICE_INPUT} id={`bt-exit-price-${i}`} aria-label={`מחיר ביציאה ${i + 1}`} placeholder="מחיר" value={form.exits[i].price} onChange={(e) => set(i, 'price', e.target.value)} className={`${bare} flex-1 px-2 text-right`} />
            <span dir="ltr" className={`shrink-0 text-left text-xs font-bold ${r === null ? 'text-text-muted' : INK[toneOf(r)]}`}>{r === null ? '' : `${r}R`}</span>
            <button type="button" onClick={() => onChange(removeExit(form, i))} aria-label={`להסיר את יציאה ${i + 1}`} className="grid h-full w-8 shrink-0 cursor-pointer place-items-center text-text-muted transition-colors hover:text-loss">
              <X aria-hidden className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The prices of a trade that is typed in by hand. All of them may stay empty.
 * `onChange` takes the fields that changed.
 */
export default function TradePriceFields({ form, onChange, inputClass, labelClass }) {
  const problem = pricesProblem(form);
  const split = form.exits.length > 0;
  const fields = split ? PRICE_FIELDS.filter(({ key }) => key !== 'exitPrice') : PRICE_FIELDS;
  const box = useRef(null);
  const added = useRef(false);
  const add = () => { added.current = true; onChange({ exits: addExit(form) }); };
  // The button may be gone after a press: go on to the first exit that has no price.
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    [...box.current.querySelectorAll('[id^="bt-exit-price-"]')].find((x) => !x.value)?.focus();
  }, [form.exits.length]);
  return (
    <fieldset ref={box} data-testid="trade-prices" className="@container min-w-0">
      <legend className="sr-only">מחירים, לא חובה. ה-R והסטופ מחושבים מהם.</legend>
      <div className={`grid gap-2 ${split ? 'grid-cols-3' : 'grid-cols-2 @md:grid-cols-4'}`}>
        {fields.map(({ key, label }) => (
          <div key={key} className="min-w-0">
            <div className="flex items-start justify-between">
              <label htmlFor={`bt-${key}`} className={labelClass}>{label}</label>
              {key === 'exitPrice' && <AddExit onAdd={add} />}
            </div>
            <input {...PRICE_INPUT} id={`bt-${key}`} value={form[key]} onChange={(e) => onChange({ [key]: e.target.value })}
              aria-describedby={problem ? 'bt-prices-problem' : undefined} className={inputClass} />
          </div>
        ))}
      </div>
      {split && <Exits form={form} onChange={onChange} onAdd={add} />}
      <TradeLine form={form} />
      {problem && <p id="bt-prices-problem" role="status" className="mt-1 text-[11px] text-yellow-400">{problem}</p>}
    </fieldset>
  );
}

/** 0.09 is the same stop as 0.091. A whole number is not a rounded one: 6R is not 6.22R. */
function isRounded(typed, value) {
  const digits = String(typed).split('.')[1]?.length || 0;
  return Number(typed) === (digits >= 2 ? Number(value.toFixed(Math.min(digits, 6))) : value);
}

/** What the prices say, when the user typed something else. Pressing it takes it. */
export function MeasuredHint({ value, current, unit, onUse }) {
  if (value == null || current === '' || isRounded(current, value)) return null;
  return (
    <button type="button" onClick={() => onUse(value)} title="לקחת את המספר הזה"
      className="mt-1 block max-w-full text-right text-[11px] leading-snug text-accent-primary hover:underline cursor-pointer">
      לפי המחירים: <span dir="ltr">{value}{unit}</span>
    </button>
  );
}
