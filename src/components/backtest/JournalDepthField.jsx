const DEPTHS = [
  { advanced: false, label: 'רגיל', about: 'רק הבסיס: תוצאה ב-R, סטופ באחוזים והערות.' },
  { advanced: true, label: 'מתקדם', about: 'גם מחירים: כניסה, סטופ, יעד ויציאות. ה-R מחושב לבד.' },
];

/** How much a backtest journal asks about each trade. */
export default function JournalDepthField({ value, onChange, labelClass }) {
  const chosen = DEPTHS.find((d) => d.advanced === Boolean(value));
  return (
    <div data-testid="journal-depth">
      <div className={labelClass}>סוג היומן</div>
      <div role="group" aria-label="סוג היומן" className="flex rounded-lg border border-border-primary bg-bg-tertiary p-0.5">
        {DEPTHS.map(({ advanced, label }) => (
          <button key={label} type="button" aria-pressed={chosen.advanced === advanced} onClick={() => onChange(advanced)}
            className={`h-8 flex-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${chosen.advanced === advanced ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-muted hover:text-text-primary'}`}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-text-muted">{chosen.about}</p>
    </div>
  );
}
