import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { useUserStrategies } from '../../hooks/useUserStrategies';
import { TAG_LABELS } from '../../utils/constants';
import { mistakeLabel } from '../../utils/tagMistakeStats';
import { effectiveSetups, setupLabel } from '../../utils/setupStats';
import { asStringList } from '../../utils/tradeLists';
import SelectDropdown from '../shared/SelectDropdown';
import DateField from '../shared/DateField';

const btnClass = (active) =>
  `px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
    active
      ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/30'
      : 'bg-bg-tertiary text-text-muted border border-border-primary hover:border-border-hover'
  }`;

const HEBREW_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const EMPTY_FILTERS = {
  search: '', direction: '', result: '', status: '', strategy: '', setup: '', tag: '', mistake: '',
  timeframe: '', month: '', from: '', to: '', customField: '', customValue: '', customLabel: '',
};

// From–to on the trade's entry date. Values stay YYYY-MM-DD (or '') so the
// journal still compares them as strings. The fields use the same padding,
// height and type size as the Long / רווח / פתוחות chips.
function DateRange({ from, to, onChange, className = '' }) {
  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <DateField className="flex-1" label="מתאריך" value={from} max={to} onChange={(v) => onChange('from', v)} />
      <span className="text-[11px] text-text-muted shrink-0">עד</span>
      <DateField className="flex-1" label="עד תאריך" value={to} min={from} onChange={(v) => onChange('to', v)} />
    </div>
  );
}

// A dropdown menu or date picker inside the panel renders in a portal. While
// one is open, a click or Escape belongs to it, not to the popover.
function nestedOverlayOpen() {
  if (typeof document === 'undefined') return false;
  return !!document.querySelector('[data-popover], [role="dialog"][aria-modal="false"]');
}

// The fields, shared by the mobile panel and the desktop popover.
function FilterFields({ filters, set, toggle, clearCustom, strategyOptions, setupOptions, tagOptions, monthOptions, autoFocus = false }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 bg-bg-tertiary border border-border-primary rounded-lg px-2.5 py-2">
        <Search className="w-3.5 h-3.5 text-text-muted" />
        <input
          type="text"
          value={filters.search}
          onChange={(e) => set('search', e.target.value)}
          placeholder="חיפוש: זוג, טריגר, אסטרטגיה, הערה…"
          aria-label="חיפוש עסקאות"
          autoFocus={autoFocus}
          className="bg-transparent text-xs text-text-primary placeholder-text-muted outline-none w-full"
        />
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-text-muted w-12 flex-shrink-0">כיוון</span>
        <button type="button" aria-pressed={filters.direction === 'long'} className={`${btnClass(filters.direction === 'long')} flex-1`} onClick={() => toggle('direction', 'long')}>Long</button>
        <button type="button" aria-pressed={filters.direction === 'short'} className={`${btnClass(filters.direction === 'short')} flex-1`} onClick={() => toggle('direction', 'short')}>Short</button>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-text-muted w-12 flex-shrink-0">תוצאה</span>
        <button type="button" aria-pressed={filters.result === 'win'} className={`${btnClass(filters.result === 'win')} flex-1`} onClick={() => toggle('result', 'win')}>רווח</button>
        <button type="button" aria-pressed={filters.result === 'loss'} className={`${btnClass(filters.result === 'loss')} flex-1`} onClick={() => toggle('result', 'loss')}>הפסד</button>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-text-muted w-12 flex-shrink-0">סטטוס</span>
        <button type="button" aria-pressed={filters.status === 'open'} className={`${btnClass(filters.status === 'open')} flex-1`} onClick={() => toggle('status', 'open')}>פתוחות</button>
        <button type="button" aria-pressed={filters.status === 'closed'} className={`${btnClass(filters.status === 'closed')} flex-1`} onClick={() => toggle('status', 'closed')}>סגורות</button>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-text-muted w-12 flex-shrink-0">תאריכים</span>
        <DateRange from={filters.from} to={filters.to} onChange={set} className="flex-1 min-w-0" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <SelectDropdown
          value={filters.strategy}
          onChange={(val) => set('strategy', val)}
          options={strategyOptions}
          placeholder="כל האסטרטגיות"
          allowClear
          compact
        />
        {setupOptions.length > 0 && (
          <SelectDropdown
            value={filters.setup}
            onChange={(val) => set('setup', val)}
            options={setupOptions}
            placeholder="כל הטריגרים"
            allowClear
            compact
          />
        )}
        {tagOptions.length > 0 && (
          <SelectDropdown
            value={filters.tag}
            onChange={(val) => set('tag', val)}
            options={tagOptions}
            placeholder="כל התגיות"
            allowClear
            compact
          />
        )}
        {monthOptions.length > 0 && (
          <SelectDropdown
            value={filters.month}
            onChange={(val) => set('month', val)}
            options={monthOptions}
            placeholder="כל החודשים"
            allowClear
            compact
          />
        )}
      </div>

      {(filters.timeframe || filters.mistake || filters.customField) && (
        <div className="flex flex-wrap gap-1.5">
          {filters.timeframe && (
            <button type="button" onClick={() => set('timeframe', '')} className={`${btnClass(true)} inline-flex items-center gap-1`}>
              {filters.timeframe} <X className="w-3 h-3" />
            </button>
          )}
          {filters.mistake && (
            <button type="button" onClick={() => set('mistake', '')} className={`${btnClass(true)} inline-flex items-center gap-1`}>
              {mistakeLabel(filters.mistake)} <X className="w-3 h-3" />
            </button>
          )}
          {filters.customField && (
            <button type="button" onClick={clearCustom} className={`${btnClass(true)} inline-flex items-center gap-1`}>
              {filters.customLabel || filters.customValue} <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// The filter toggle: label, active count, and a clear button inside one pill.
// A <button> can't contain another <button> (invalid HTML; taps could hit
// the wrong one), so they sit side by side.
function FilterToggle({ label, open, onToggle, activeCount, hasFilters, onClear, className = '', controls }) {
  return (
    <div
      className={`flex items-center rounded-lg text-xs font-medium transition-colors ${
        open || hasFilters ? 'bg-accent-primary/10 text-accent-primary border border-accent-primary/30' : 'bg-bg-tertiary text-text-muted border border-border-primary'
      } ${className}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={controls}
        className="flex-1 flex items-center gap-2 px-3 py-2 cursor-pointer"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className="bg-accent-primary text-black text-[10px] font-bold px-1.5 py-0.5 rounded-full">{activeCount}</span>
        )}
      </button>
      {hasFilters && (
        <button
          type="button"
          onClick={onClear}
          aria-label="נקה סינון"
          className="p-2 rounded text-text-muted hover:text-loss transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export default function TradeFilters({ filters, onChange, trades = [] }) {
  const { allStrategies } = useUserStrategies('journal');
  const [open, setOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const desktopRef = useRef(null);
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const toggle = (key, value) => set(key, filters[key] === value ? '' : value);
  const hasFilters = Object.values(filters).some(Boolean);
  // A search counts like any other filter: it is inside the panel too.
  // A date range counts once.
  const activeCount = [filters.search, filters.direction, filters.result, filters.status, filters.strategy, filters.setup, filters.tag, filters.mistake, filters.customField, filters.timeframe, filters.month, filters.from || filters.to].filter(Boolean).length;
  const clearCustom = () => onChange({ ...filters, customField: '', customValue: '', customLabel: '' });

  const allSetups = useMemo(() => {
    const names = new Set();
    trades.forEach((t) => effectiveSetups(t).forEach((name) => names.add(name)));
    if (filters.setup) names.add(filters.setup);
    return [...names].sort((a, b) => setupLabel(a).localeCompare(setupLabel(b), 'he'));
  }, [trades, filters.setup]);

  const allTags = useMemo(() => {
    const tagSet = new Set();
    trades.forEach((t) => {
      asStringList(t.tags).forEach((tag) => tagSet.add(tag));
    });
    return [...tagSet].sort();
  }, [trades]);

  // Build month options from actual trade dates (latest first) so the dropdown
  // only shows months the user has trades in.
  const monthOptions = useMemo(() => {
    const seen = new Set();
    trades.forEach((t) => {
      const raw = t.exitDate || t.entryDate;
      if (!raw) return;
      const d = typeof raw.toDate === 'function' ? raw.toDate() : new Date(raw);
      if (isNaN(d.getTime())) return;
      seen.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    });
    return [...seen]
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .map((key) => {
        const [year, month] = key.split('-');
        return { value: key, label: `${HEBREW_MONTHS[parseInt(month, 10) - 1]} ${year}` };
      });
  }, [trades]);

  const strategyOptions = allStrategies.map((s) => ({ value: s, label: s }));
  const setupOptions = allSetups.map((name) => ({ value: name, label: setupLabel(name) }));
  const tagOptions = allTags.map((tag) => ({ value: tag, label: TAG_LABELS[tag] || tag }));

  // Desktop popover: closes on a click outside it and on Escape, unless a
  // dropdown or date picker opened from inside it is still open.
  useEffect(() => {
    if (!desktopOpen) return undefined;
    const onDown = (e) => {
      if (desktopRef.current?.contains(e.target) || nestedOverlayOpen()) return;
      setDesktopOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape' || nestedOverlayOpen()) return;
      setDesktopOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [desktopOpen]);

  const clearAll = () => onChange(EMPTY_FILTERS);
  const fieldProps = { filters, set, toggle, clearCustom, strategyOptions, setupOptions, tagOptions, monthOptions };

  return (
    <div className="mb-4">
      {/* Mobile: collapsible panel under the toggle */}
      <div className="md:hidden">
        <FilterToggle label="סינון" open={open} onToggle={() => setOpen(!open)} activeCount={activeCount}
          hasFilters={hasFilters} onClear={clearAll} className="w-full" />
        {open && (
          <div className="mt-2 bg-bg-secondary border border-border-primary rounded-xl p-3">
            <FilterFields {...fieldProps} />
          </div>
        )}
      </div>

      {/* Desktop: one compact button, the same fields in a popover. The
          popover floats over the trade table, so it uses the overlay surface
          (opaque + frost) like every other dropdown, not the near-transparent
          card surface bg-bg-secondary. */}
      <div ref={desktopRef} data-testid="desktop-filters" className="hidden md:block relative w-fit">
        <FilterToggle label="מסנן" open={desktopOpen} onToggle={() => setDesktopOpen((v) => !v)} activeCount={activeCount}
          hasFilters={hasFilters} onClear={clearAll} controls="trade-filters-popover" />
        {desktopOpen && (
          <div
            id="trade-filters-popover"
            role="dialog"
            aria-label="סינון עסקאות"
            className="absolute top-full mt-2 right-0 z-50 w-[26rem] max-w-[calc(100vw-2rem)] bg-bg-overlay border border-border-primary rounded-xl p-3 shadow-xl"
          >
            <FilterFields {...fieldProps} autoFocus />
          </div>
        )}
      </div>
    </div>
  );
}
