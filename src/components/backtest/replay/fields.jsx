import { useState } from 'react';
import { X } from 'lucide-react';
import { clockText, readClock } from '../../../utils/clockTime';

// Small inputs shared by the replay's panels.

export const fieldBox = 'w-full h-9 bg-bg-tertiary border border-border-primary rounded-lg px-2.5 text-sm text-text-primary outline-none focus:border-accent-primary transition-colors';
export const panelTitle = 'text-xs font-semibold text-text-secondary';

/** Text that is only handed over on Enter or when the user leaves the field. */
function CommitField({ value, onCommit, parse, label, className = '', ...input }) {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft === null) return;
    const next = parse(draft);
    if (next !== null && next !== value) onCommit(next);
    setDraft(null);
  };
  return (
    <input
      type="text"
      dir="ltr"
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { commit(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { setDraft(null); e.stopPropagation(); }
      }}
      className={`${fieldBox} num-mono text-center ${className}`}
      {...input}
    />
  );
}

/** A number. `empty` is what a cleared field means; without it, it goes back. */
export function NumberField({ min = 0, max = Infinity, empty, value, ...rest }) {
  const parse = (text) => {
    if (!text.trim() && empty !== undefined) return empty;
    const n = Number(text.replace(/,/g, '').trim());
    return text.trim() && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
  };
  return <CommitField {...rest} value={value ?? ''} parse={parse} inputMode="decimal" />;
}

/** An hour of the day, kept as minutes after midnight. */
export function ClockField({ value, onCommit, ...rest }) {
  return <CommitField {...rest} value={clockText(value)} parse={readClock} onCommit={onCommit} inputMode="numeric" maxLength={5} />;
}

/** The line above a panel or a window of the simulator: its name, and the way to close it. */
export const PanelBar = ({ title, onClose, className = '', ...bar }) => (
  <div className={`shrink-0 h-11 pr-4 pl-1.5 flex items-center justify-between border-b border-border-primary ${className}`} {...bar}>
    <h3 className="text-sm font-bold text-text-primary">{title}</h3>
    <button type="button" onClick={onClose} title="סגירה" aria-label={`סגירת ${title}`} className="w-8 h-8 grid place-items-center rounded-md text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer">
      <X className="w-4 h-4" />
    </button>
  </div>
);

const row = 'w-full min-h-11 py-1.5 flex items-center justify-between gap-3 text-sm text-text-primary';

/** Settings that belong together: a name, and a card with one line for each. */
export function Group({ title, hint, children }) {
  return (
    <section>
      <h4 className={`${panelTitle} mb-1.5`}>{title}</h4>
      <div className="rounded-xl border border-border-primary bg-bg-tertiary/50 px-3 divide-y divide-border-primary">{children}</div>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">{hint}</p>}
    </section>
  );
}

/** One line of a group: what it is on the right, and what changes it on the left. */
export const Row = ({ label, children }) => <div className={row}><span className="min-w-0">{label}</span><div className="flex items-center gap-2 shrink-0">{children}</div></div>;

/** An on and off switch with its words, a whole line that can be pressed. */
export function Toggle({ checked, onChange, children }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`${row} text-right cursor-pointer`}>
      <span className="min-w-0">{children}</span>
      <span aria-hidden className={`relative w-10 h-6 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent-primary' : 'bg-border-hover'}`}>
        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm ${checked ? 'right-1' : 'left-1'}`} />
      </span>
    </button>
  );
}

/** One choice out of a few, as buttons in a row. `name` says what an option is when its label is not enough, and `guide` is its step in ReplayGuide. */
export function Segments({ value, options, onChange, label, className = '' }) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 p-1 rounded-lg bg-bg-tertiary border border-border-primary ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-label={o.name}
          data-guide={o.guide}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-w-0 h-7 px-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${o.value === value ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-muted hover:text-text-primary'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ColorField({ value, onChange, label }) {
  return (
    <label className="relative w-6 h-6 shrink-0 rounded-full border-2 border-border-hover hover:border-text-muted overflow-hidden cursor-pointer" title={label} style={{ background: value }}>
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
    </label>
  );
}
