import { Check, X } from 'lucide-react';
import NumberStepper from '../shared/NumberStepper';
import SelectDropdown from '../shared/SelectDropdown';
import TimeSelect from '../shared/TimeSelect';
import { formatCurrency } from '../../utils/formatters';
import {
  WHAT_IF_MAX_WITHOUT, WHAT_IF_MIN_TRADES, emptyWhatIfRules, hasWhatIfPatch,
  toggleWhatIfPatch, whatIfLabels, withoutLabel,
} from '../../utils/whatIf';

const card = 'bg-bg-secondary border border-border-primary rounded-2xl p-4 min-w-0';
const field = 'h-10 bg-bg-tertiary border border-border-primary rounded-lg text-sm text-text-primary outline-none focus:border-accent-primary transition-colors';
const countTrades = (n) => (n === 1 ? 'עסקה אחת' : `${n} עסקאות`);
// A name of its own direction (FSI...PDI), so "XAUUSD" does not pull the count after it to the other side.
const isolate = (name) => `\u2068${name}\u2069`;

function Switch({ on, label, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className="shrink-0 cursor-pointer py-2.5 -my-2.5">
      <span aria-hidden className={`block w-10 h-5 rounded-full transition-colors relative ${on ? 'bg-accent-primary' : 'bg-border-primary'}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'right-0.5' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

// A rule: its name and switch, and its value once it is on.
function Rule({ title, on, onChange, hint, children }) {
  return (
    <div className="border-t border-border-primary py-3 first:border-t-0">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-text-primary">{title}</span>
        <Switch on={on} label={title} onChange={onChange} />
      </div>
      {on && children && <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-text-secondary">{children}</div>}
      {on && hint && <p className="mt-2 text-[11px] leading-relaxed text-text-muted">{hint}</p>}
    </div>
  );
}

function Amount({ value, label, onChange }) {
  return (
    <span dir="ltr" className={`${field} inline-flex w-32 items-center gap-1 px-3 focus-within:border-accent-primary`}>
      <span aria-hidden className="text-text-muted">$</span>
      <input type="number" inputMode="decimal" min="0" step="any" value={value ?? ''} aria-label={label}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className="w-full min-w-0 bg-transparent text-left outline-none" />
    </span>
  );
}

// A rule the journal can really enforce gets a way into its settings.
function UseRule({ onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="h-8 cursor-pointer rounded-lg px-2.5 text-xs font-medium text-accent-primary hover:bg-accent-primary/10 transition-colors">
      להפעיל את הכלל ביומן
    </button>
  );
}

function Suggestions({ suggestions, rules, onChange, tradeCount }) {
  return (
    <div className={card} data-testid="what-if-suggestions">
      <h3 className="text-sm font-semibold text-text-primary">מה היה עוזר לך הכי הרבה</h3>
      {suggestions.length ? (
        <>
          <p className="mt-1 mb-2 text-[11px] leading-relaxed text-text-muted">כללים שהיו מוסיפים כסף גם בחצי הראשון של העסקאות וגם בשני.</p>
          <div className="space-y-1.5">
            {suggestions.map((s) => {
              const on = hasWhatIfPatch(rules, s.patch);
              const [label] = whatIfLabels({ ...emptyWhatIfRules(), ...s.patch });
              return (
                <button key={label} type="button" aria-pressed={on} onClick={() => onChange(toggleWhatIfPatch(rules, s.patch))}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-right transition-colors ${
                    on ? 'border-accent-primary/50 bg-accent-primary/10' : 'border-border-primary bg-bg-tertiary hover:border-border-hover'}`}>
                  <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${on ? 'border-accent-primary bg-accent-primary text-white' : 'border-border-hover'}`}>
                    {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-text-primary">{label}</span>
                    <span className="block text-[11px] text-text-muted">
                      {s.skipped ? `${countTrades(s.skipped)} פחות` : `התוצאה משתנה ב-${countTrades(s.changed)}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-profit">{formatCurrency(s.delta)}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
          {tradeCount < WHAT_IF_MIN_TRADES
            ? `כדי להציע כללים צריך לפחות ${WHAT_IF_MIN_TRADES} עסקאות סגורות בתקופה. בינתיים אפשר לבחור כלל בעצמך.`
            : 'לא נמצא כלל שהיה עוזר בעקביות לאורך כל התקופה. אפשר לבחור כלל ולבדוק בעצמך.'}
        </p>
      )}
    </div>
  );
}

export default function WhatIfRules({ rules, onChange, amounts, suggestions, options, tradeCount, onUseRule, className = '' }) {
  const set = (key, patch) => onChange({ ...rules, [key]: { ...rules[key], ...patch } });
  // The first time an amount rule goes on it starts from the trader's own average.
  const toggleAmount = (key) => (on) => set(key, { on, amount: rules[key].amount ?? amounts[key] });
  const setCount = (key) => (v) => set(key, { count: v === '' ? '' : Math.min(99, Math.max(1, Math.round(Number(v)) || 1)) });
  const picked = new Set(rules.without.map((w) => `${w.by}|${w.value}`));
  const choices = options.flatMap((group) => {
    const values = group.values.filter((v) => !picked.has(`${v.by}|${v.value}`));
    return values.length ? [{ header: group.title }, ...values.map((v) => ({
      value: `${v.by}|${v.value}`, label: `${isolate(v.label)} · ${formatCurrency(v.pnl)} · ${countTrades(v.trades)}`,
    }))] : [];
  });
  const addWithout = (id) => {
    const at = id.indexOf('|');
    onChange({ ...rules, without: [...rules.without, { by: id.slice(0, at), value: id.slice(at + 1) }] });
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <Suggestions suggestions={suggestions} rules={rules} onChange={onChange} tradeCount={tradeCount} />

      <div className={card} data-testid="what-if-rules">
        <h3 className="text-sm font-semibold text-text-primary">לבחור כלל בעצמך</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-text-muted">אפשר להפעיל כמה כללים יחד. הימים והשעות הם לפי זמן הכניסה, בשעון ישראל.</p>

        <div className="mt-2">
          <Rule title="לעצור אחרי הפסדים ברצף" on={rules.lossStreak.on} onChange={(on) => set('lossStreak', { on })}>
            <NumberStepper value={rules.lossStreak.count} min={1} max={20} onChange={setCount('lossStreak')} className="h-10 w-32" />
            <span>{Number(rules.lossStreak.count) === 1 ? 'הפסד באותו יום' : 'הפסדים ברצף באותו יום'}</span>
          </Rule>
          <Rule title="לעצור אחרי הפסד יומי" on={rules.dayLoss.on} onChange={toggleAmount('dayLoss')}>
            <Amount value={rules.dayLoss.amount} label="סכום ההפסד היומי" onChange={(amount) => set('dayLoss', { amount })} />
            {onUseRule && rules.dayLoss.amount > 0 && <UseRule onClick={() => onUseRule({ dailyLoss: rules.dayLoss.amount })} />}
          </Rule>
          <Rule title="לעצור אחרי רווח יומי" on={rules.dayWin.on} onChange={toggleAmount('dayWin')}>
            <Amount value={rules.dayWin.amount} label="סכום הרווח היומי" onChange={(amount) => set('dayWin', { amount })} />
          </Rule>
          <Rule title="להגביל את מספר העסקאות ביום" on={rules.dayTrades.on} onChange={(on) => set('dayTrades', { on })}>
            <NumberStepper value={rules.dayTrades.count} min={1} max={99} onChange={setCount('dayTrades')} className="h-10 w-32" />
            <span>{Number(rules.dayTrades.count) === 1 ? 'עסקה ביום' : 'עסקאות ביום'}</span>
            {onUseRule && rules.dayTrades.count > 0 && <UseRule onClick={() => onUseRule({ maxTradesPerDay: Number(rules.dayTrades.count) })} />}
          </Rule>
          <Rule title="לסחור רק בשעות מסוימות" on={rules.hours.on} onChange={(on) => set('hours', { on })}>
            <TimeSelect value={rules.hours.start} ariaLabel="מהשעה" compact={false} className="w-28" onChange={(start) => set('hours', { start })} />
            <span>עד</span>
            <TimeSelect value={rules.hours.end} ariaLabel="עד השעה" compact={false} className="w-28" onChange={(end) => set('hours', { end })} />
            {onUseRule && rules.hours.start !== rules.hours.end && (
              <UseRule onClick={() => onUseRule({ tradingHours: { start: rules.hours.start, end: rules.hours.end } })} />
            )}
          </Rule>
          <Rule title="לכבד את הסטופ" on={rules.stop.on} onChange={(on) => set('stop', { on })}
            hint="הפסד שעבר את הסטופ המקורי מחושב כאילו יצאת בסטופ." />
          <Rule title="אותו סיכון בכל עסקה" on={rules.fixedRisk.on} onChange={toggleAmount('fixedRisk')}
            hint="כל עסקה עם סטופ מחושבת מחדש לפי ה-R שלה. ההתחלה היא הסיכון הממוצע שלך.">
            <Amount value={rules.fixedRisk.amount} label="סיכון לעסקה" onChange={(amount) => set('fixedRisk', { amount })} />
          </Rule>

          <div className="border-t border-border-primary pt-3">
            <p className="mb-2 text-sm text-text-primary">בלי נכס, יום, סשן או טעות</p>
            {rules.without.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {rules.without.map((w) => (
                  <button key={`${w.by}|${w.value}`} type="button" aria-label={`להסיר: ${withoutLabel(w)}`}
                    onClick={() => onChange({ ...rules, without: rules.without.filter((x) => x !== w) })}
                    className="inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-accent-primary/40 bg-accent-primary/10 px-2.5 text-xs text-accent-primary">
                    <span className="truncate">{withoutLabel(w)}</span>
                    <X aria-hidden className="h-3 w-3 shrink-0" />
                  </button>
                ))}
              </div>
            )}
            {rules.without.length < WHAT_IF_MAX_WITHOUT && choices.length > 0 && (
              <SelectDropdown value="" options={choices} onChange={addWithout} placeholder="בחר מה להוריד" ariaLabel="בחר מה להוריד" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
