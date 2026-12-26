import { Check, Plus, X } from 'lucide-react';
import { addRow, changeAt, plannedR, shortR } from '../../../utils/replayDraft';
import { MAX_TARGETS } from '../../../utils/replayPrefs';
import { priceText } from './chartTheme';
import { NumberField, Toggle } from './fields';

// Entry, stop and exits with the words and the order of the journal's trade
// form, so a trade is written the same way in both places.

const GRID = 'grid grid-cols-[1.75rem_minmax(0,1fr)_3.25rem_3.25rem_1.25rem] gap-1.5 items-center';
const readout = 'h-9 rounded-lg border border-dashed border-border-primary px-2 grid place-items-center text-sm num-mono text-text-secondary';

export function Field({ label, aside, hint, children }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-1 mb-1 min-h-[18px]">
        <span className="text-[11px] text-text-muted truncate">{label}</span>
        {aside}
      </div>
      {children}
      {hint && <p className="text-[10px] mt-1 truncate text-text-muted">{hint}</p>}
    </div>
  );
}

/**
 * @param trade    { entry, stop } in prices
 * @param rows     targets still ahead: [{ price, r, percent }]
 * @param done     exits already taken: [{ price, r, percent }]
 * @param left     how much of the trade is open (%)
 * @param now      where the price is, in R
 * @param onEntry  missing once the trade is open: the entry is a fact by then
 * @param onRows   a changed row comes without its other number: { r, percent } or { price, percent }
 * @param onToEntry missing when the stop has nothing left to move to
 */
export default function TradePlan({ trade, risk, decimals, rows, done = [], left = 100, now = 0, toEntry, entryHint, stopAside, onEntry, onStop, onRows, onToEntry }) {
  const change = (i, patch) => {
    // The price follows a typed R, and the other way around.
    const kept = 'r' in patch ? { price: undefined } : 'price' in patch ? { r: undefined } : {};
    onRows(changeAt(rows, i, { ...kept, ...patch }));
  };
  const planned = plannedR([...done, ...rows]);
  const loose = left - rows.reduce((sum, t) => sum + t.percent, 0);
  const closed = done.reduce((sum, t) => sum + t.percent, 0);

  return (
    <div className="space-y-3" data-testid="trade-plan">
      <div className="grid grid-cols-2 gap-2">
        <Field label="מחיר כניסה" hint={entryHint}>
          {onEntry ? <NumberField label="מחיר כניסה" value={trade.entry} onCommit={onEntry} /> : <div dir="ltr" className={readout}>{priceText(trade.entry, decimals)}</div>}
        </Field>
        <Field label="סטופ לוס" aside={stopAside}>
          <NumberField label="סטופ לוס" value={trade.stop} onCommit={onStop} />
        </Field>
        <Field label="מרחק לסטופ"><div dir="ltr" className={readout}>{((risk / trade.entry) * 100).toFixed(2)}%</div></Field>
        <Field label="רווח מתוכנן"><div dir="ltr" className={readout}>{rows.length || done.length ? shortR(planned) : '-'}</div></Field>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1 min-h-[18px]">
          <span className="text-[11px] text-text-muted">יציאות</span>
          {closed > 0 && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-accent-primary/10 text-accent-primary">{closed}% נסגר</span>}
        </div>
        <div className="rounded-xl border border-border-primary">
          {(rows.length > 0 || done.length > 0) && (
            <div className={`${GRID} px-2 h-7 text-[10px] text-text-muted border-b border-border-primary`}>
              <span>#</span><span>מחיר יעד</span><span>%</span><span>R</span><span />
            </div>
          )}
          {done.map((x, i) => (
            <div key={i} className={`${GRID} px-2 h-9 border-b border-border-primary/60 bg-accent-primary/[0.04] text-xs num-mono`} aria-label="יציאה שבוצעה">
              <Check className="w-3.5 h-3.5 text-accent-primary" aria-label="בוצע" />
              <span dir="ltr" className="text-center text-text-primary">{priceText(x.price, decimals)}</span>
              <span dir="ltr" className="text-center text-text-secondary">{x.percent}%</span>
              <span dir="ltr" className={`text-center ${x.r > 0 ? 'text-profit' : x.r < 0 ? 'text-loss' : 'text-text-secondary'}`}>{shortR(x.r)}</span>
              <span />
            </div>
          ))}
          {rows.map((t, i) => (
            <div key={i} className={`${GRID} px-2 py-1.5 border-b border-border-primary/60`}>
              <span className="num-mono text-[11px] font-semibold text-text-muted">TP{i + 1}</span>
              <NumberField label={`מחיר יעד ${i + 1}`} value={t.price} onCommit={(price) => change(i, { price })} className="!h-8 !px-1" />
              <NumberField label={`אחוז ביעד ${i + 1}`} value={t.percent} min={1} max={100} onCommit={(percent) => change(i, { percent: Math.round(percent) })} className="!h-8 !px-1" />
              <NumberField label={`R ביעד ${i + 1}`} value={t.r} min={0.1} max={100} onCommit={(r) => change(i, { r })} className="!h-8 !px-1" />
              <button type="button" onClick={() => onRows(rows.filter((_, j) => j !== i))} aria-label={`הסרת יעד ${i + 1}`} className="h-8 grid place-items-center text-text-muted hover:text-loss transition-colors cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" disabled={rows.length >= MAX_TARGETS} onClick={() => onRows(addRow(rows, { left, now }))}
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs text-text-muted hover:text-accent-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default">
            <Plus className="w-3.5 h-3.5" /> הוסף יעד (TP)
          </button>
        </div>
        {loose >= 1 && <p className="mt-1.5 text-[11px] text-text-muted">{rows.length || done.length ? `היתרה (${loose}%)` : 'העסקה'} נסגרת בסטופ או ידנית.</p>}
        {onToEntry && rows.length > 0 && rows[0].percent < left && <Toggle checked={toEntry} onChange={onToEntry}>אחרי היעד {done.length ? 'הבא' : 'הראשון'} הסטופ עובר לכניסה</Toggle>}
      </div>
    </div>
  );
}
