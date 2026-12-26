import { useEffect, useState } from 'react';
import { Check, Download, Loader2, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { EXPORT_KINDS, exportToExcel, loadExportData } from '../../services/exportService';
import { chosenRows, journalsWith, yearsIn } from '../../utils/exportChoice';
import { headerPrimaryBtn } from '../shared/headerStyles';
import Modal from '../shared/Modal';

function Line({ on, onChange, label, count, strong = false }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onChange}
      className="w-full h-11 flex items-center gap-3 rounded-lg px-2 text-sm text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
    >
      <span aria-hidden className={`w-5 h-5 shrink-0 grid place-items-center rounded-md border-2 transition-colors ${on ? 'border-accent-primary bg-accent-primary text-white' : 'border-border-hover'}`}>
        {on && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
      </span>
      <span className={strong ? 'font-bold' : ''}>{label}</span>
      {count !== undefined && <span className={`ms-auto num-mono text-xs ${on ? 'text-text-secondary' : 'text-text-muted'}`}>{count.toLocaleString('en-US')}</span>}
    </button>
  );
}

/** One or more out of a few, or all of them. `value` empty is all. */
function Picks({ name, all, options, value, onChange, single = false }) {
  const pick = (id) => {
    if (single) return onChange(value.includes(id) ? [] : [id]);
    const next = value.includes(id) ? value.filter((x) => x !== id) : [...value, id];
    return onChange(next.length === options.length ? [] : next);
  };
  const chip = (key, label, on, onClick) => (
    <button key={key} type="button" aria-pressed={on} onClick={onClick}
      className={`h-9 max-w-full px-3 rounded-lg border text-xs font-medium truncate transition-colors cursor-pointer ${on ? 'border-accent-primary/30 bg-accent-primary/15 text-accent-primary' : 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary'}`}>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-1.5">
      {chip('all', all, !value.length, () => onChange([]))}
      {options.map(({ id, label }) => chip(id, label, value.includes(id), () => pick(id)))}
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
    .map((kind) => ({ ...kind, on: !without.includes(kind.id), count: kind.id === 'account' ? undefined : chosenRows(data, kind.id, choice).length }));
  const years = yearsIn(data);
  const everything = !without.length && !year.length && !Object.values(journals).some((ids) => ids.length);
  const total = lines.reduce((sum, { on, count }) => sum + (on ? count || 0 : 0), 0);

  const pickEverything = () => {
    setWithout(everything ? lines.map(({ id }) => id) : []);
    setJournals({});
    setYear([]);
  };
  const toggle = (id) => setWithout((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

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
      maxWidth="max-w-md"
      footer={(
        <button type="button" onClick={save} disabled={!total || busy} className={`${headerPrimaryBtn} w-full`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {!loaded ? 'טוען...' : total ? `ייצוא ${total.toLocaleString('en-US')} שורות` : 'בחר מה לייצא'}
        </button>
      )}
    >
      {!loaded ? (
        <div className="space-y-2" role="status" aria-label="טוען את הנתונים">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-11 rounded-lg bg-bg-tertiary animate-pulse" />)}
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
          <Line strong on={everything} onChange={pickEverything} label="הכל" />
          <div className="my-1 border-t border-border-primary" />
          {lines.map(({ id, title, on, count }) => {
            const own = journalsWith(data, id);
            return (
              <div key={id}>
                <Line on={on} onChange={() => toggle(id)} label={title} count={count} />
                {on && own.length > 1 && (
                  <div className="ps-10 pe-2 pb-2">
                    <Picks name={`יומנים של ${title}`} all="כל היומנים" options={own.map((j) => ({ id: j.id, label: j.name }))}
                      value={journals[id] || []} onChange={(ids) => setJournals((all) => ({ ...all, [id]: ids }))} />
                  </div>
                )}
              </div>
            );
          })}
          {years.length > 1 && (
            <div className="mt-2 pt-3 border-t border-border-primary px-2">
              <p className="mb-1.5 text-[11px] text-text-muted">שנה</p>
              <Picks single name="שנה" all="כל השנים" options={years.map((y) => ({ id: y, label: String(y) }))} value={year} onChange={setYear} />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
