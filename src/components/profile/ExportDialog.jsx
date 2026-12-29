import { useEffect, useState } from 'react';
import { Check, Download, Loader2, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { EXPORT_KINDS, exportToExcel, loadExportData } from '../../services/exportService';
import { chosenRows, journalsWith, yearsIn } from '../../utils/exportChoice';
import { headerPrimaryBtn } from '../shared/headerStyles';
import Modal from '../shared/Modal';
import { countText } from '../../utils/hebrewCount';

function Tick({ on, onChange, label, count, className = '' }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onChange}
      className={`h-9 min-w-0 flex items-center gap-2 rounded-lg px-1.5 text-[13px] text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer ${className}`}
    >
      <span aria-hidden className={`w-[18px] h-[18px] shrink-0 grid place-items-center rounded-[5px] border-2 transition-colors ${on ? 'border-accent-primary bg-accent-primary text-white' : 'border-border-hover'}`}>
        {on && <Check className="w-3 h-3" strokeWidth={3.5} />}
      </span>
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="num-mono text-[11px] text-text-muted">{count.toLocaleString('en-US')}</span>}
    </button>
  );
}

/** One or more out of a few, or all of them. `value` empty is all, and `off` is none. */
function Picks({ name, all, options, value, onChange, single = false, off = false }) {
  const pick = (id) => {
    if (off || (single && !value.includes(id))) return onChange([id]);
    const next = value.includes(id) ? value.filter((x) => x !== id) : [...value, id];
    return onChange(next.length === options.length ? [] : next);
  };
  const chip = (key, label, on, onClick) => (
    <button key={key} type="button" aria-pressed={on} onClick={onClick}
      className={`h-8 sm:h-7 max-w-full px-2.5 rounded-md border text-xs font-medium truncate transition-colors cursor-pointer ${on ? 'border-accent-primary/30 bg-accent-primary/15 text-accent-primary' : 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary'}`}>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-1">
      {chip('all', all, !off && !value.length, () => onChange([]))}
      {options.map(({ id, label }) => chip(id, label, !off && value.includes(id), () => pick(id)))}
    </div>
  );
}

/**
 * What goes into the Excel file: everything, or only what the user picks. It
 * opens with everything picked, and shows only what the user has.
 */
export default function ExportDialog({ user, onClose }) {
  const [loaded, setLoaded] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [without, setWithout] = useState([]);
  const [journals, setJournals] = useState({});
  const [year, setYear] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    loadExportData(user).then((next) => { if (!gone) setLoaded(next); });
    return () => { gone = true; };
  }, [user, attempt]);

  const data = loaded?.data || {};
  const choice = { journals, year: year[0] };
  const lines = EXPORT_KINDS.filter(({ id }) => id === 'account' || data[id]?.length)
    .map((kind) => ({
      ...kind,
      on: !without.includes(kind.id),
      count: kind.id === 'account' ? undefined : chosenRows(data, kind.id, choice).length,
      own: journalsWith(data, kind.id),
    }));
  const inJournals = lines.filter(({ own }) => own.length > 1);
  const years = yearsIn(data);
  const everything = !without.length && !year.length && !Object.values(journals).some((ids) => ids.length);
  const total = lines.reduce((sum, { on, count }) => sum + (on ? count || 0 : 0), 0);

  const pickEverything = () => {
    setWithout(everything ? lines.map(({ id }) => id) : []);
    setJournals({});
    setYear([]);
  };
  const toggle = (id) => setWithout((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  // Picking a journal of a kind that is off also turns that kind on.
  const pickJournals = (id, ids) => {
    setJournals((all) => ({ ...all, [id]: ids }));
    setWithout((list) => list.filter((x) => x !== id));
  };

  const save = async () => {
    setBusy(true);
    try {
      const { filename } = await exportToExcel(user, { data, kinds: lines.filter(({ on }) => on).map(({ id }) => id), ...choice });
      toast.success(`${filename} ירד למכשיר`);
      onClose();
    } catch (err) {
      console.error('Export failed:', err);
      toast.error('שגיאה בייצוא הנתונים');
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="ייצוא לאקסל"
      maxWidth="max-w-2xl"
      footer={(
        <button type="button" onClick={save} disabled={!total || busy} className={`${headerPrimaryBtn} w-full`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {!loaded ? 'טוען...' : total ? `ייצוא ${countText(total, 'שורה אחת', 'שורות')}` : 'בחר מה לייצא'}
        </button>
      )}
    >
      {!loaded ? (
        <div className="space-y-2" role="status" aria-label="טוען את הנתונים">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-9 rounded-lg bg-bg-tertiary animate-pulse" />)}
        </div>
      ) : (
        <div dir="rtl">
          {loaded.failed.length > 0 && (
            <div role="alert" className="mb-3 flex items-center gap-2 rounded-xl border border-breakeven/30 bg-breakeven/10 px-3 py-2 text-xs text-text-primary">
              <span className="flex-1">לא נטענו: {EXPORT_KINDS.filter(({ id }) => loaded.failed.includes(id)).map(({ title }) => title).join(', ')}.</span>
              <button type="button" onClick={() => { setLoaded(null); setAttempt((n) => n + 1); }} className="h-9 shrink-0 inline-flex items-center gap-1.5 px-2 font-semibold text-accent-primary cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" /> נסה שוב
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border-primary pb-2">
            <Tick on={everything} onChange={pickEverything} label="הכל" className="font-bold" />
            {years.length > 1 && (
              <Picks single name="שנה" all="כל השנים" options={years.map((y) => ({ id: y, label: String(y) }))} value={year} onChange={setYear} />
            )}
          </div>
          {inJournals.length > 0 && (
            <div className="border-b border-border-primary py-1">
              {inJournals.map(({ id, title, on, count, own }) => (
                <div key={id} className="sm:flex sm:items-start sm:gap-2">
                  <Tick on={on} onChange={() => toggle(id)} label={title} count={count} className="w-full sm:w-36 sm:shrink-0" />
                  <div className="ps-8 pb-1.5 sm:ps-0 sm:py-1">
                    <Picks name={`יומנים של ${title}`} all="כל היומנים" options={own.map((j) => ({ id: j.id, label: j.name }))}
                      value={journals[id] || []} off={!on} onChange={(ids) => pickJournals(id, ids)} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-x-2 pt-1 sm:grid-cols-3">
            {lines.filter((line) => !inJournals.includes(line)).map(({ id, title, on, count }) => (
              <Tick key={id} on={on} onChange={() => toggle(id)} label={title} count={count} />
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
