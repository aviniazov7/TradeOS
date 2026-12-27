import { lazy, Suspense, useState, useMemo, useRef, useEffect } from 'react';
import { m } from 'framer-motion';
import { Plus, FlaskConical, Trash2, Pencil, ExternalLink, TrendingUp, TrendingDown, Settings, Download, ChevronRight, ChevronLeft, Eye, ArrowUp, ArrowDown, ArrowUpDown, X, BrainCircuit, Crown, Sparkles, Play, Crosshair, Trophy } from 'lucide-react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import toast from 'react-hot-toast';
import { useBacktests } from '../../hooks/useBacktests';
import { useBacktestStats } from '../../hooks/useBacktestStats';
import { useBacktestContext } from '../../contexts/BacktestContext';
import { useAuth } from '../../contexts/AuthContext';
import BacktestSwitcher from './BacktestSwitcher';
import BacktestFilters from './BacktestFilters';
import BacktestAnalytics from './BacktestAnalytics';
import BacktestAICoachPanel from './BacktestAICoachPanel';
import TimePeriodFilter from '../dashboard/TimePeriodFilter';
import BacktestSettingsModal from './BacktestSettingsModal';
import StrategyView from './StrategyView';
import { BiasChips, RegimeChips, SetupClear, SetupSelect } from '../shared/MarketContextFields';
import { EMPTY_CONTEXT, contextToSave, readContext } from '../../utils/tradeContext';
import EmptyState from '../shared/EmptyState';
import BacktestSkeleton from './BacktestSkeleton';
import ConfirmDialog from '../shared/ConfirmDialog';
import LoadingSpinner from '../shared/LoadingSpinner';
import CoinIcon from '../shared/CoinIcon';
import Modal from '../shared/Modal';
import BacktestTradeModal from './BacktestTradeModal';
import TradePriceFields, { MeasuredHint } from './TradePriceFields';
import { NewsChips, NewsPicker } from './TradeNews';
import SimulatorLocked from './SimulatorLocked';
import PairSearch from '../journal/PairSearch';
import TimeframeSelector from '../shared/TimeframeSelector';
import StrategySelector from '../shared/StrategySelector';
import { SESSIONS, getSessionClasses } from '../../utils/constants';
import { resolveTypedSymbol } from '../../utils/pairCatalog';
import { defaultBacktestPair, defaultBacktestTimeframe, backtestTradeSnapshot, sessionForDate } from '../../utils/backtestForm';
import { EMPTY_PRICES, PRICE_FIELDS, followPrices, fromSimulator, measuredByPrices, pricesToForm, pricesToSave, readPrices, resultOfR } from '../../utils/backtestPrices';
import { NEWS, fittingNews, readTradeNews, savedNews } from '../../utils/econNews';
import { formatDate, formatDateShort, formatTime } from '../../utils/formatters';
import { formatRText } from '../../utils/signedNumbers';
import { downloadCsv, stampedName } from '../../utils/csv';
import { safeHttpUrl } from '../../utils/urls';
import { useUserStrategies } from '../../hooks/useUserStrategies';
import { useUserTimeframes } from '../../hooks/useUserTimeframes';
import { useUserTriggers } from '../../hooks/useUserTriggers';
import { pageVariants, pageTransition } from '../../utils/animations';
import PageHeader from '../shared/PageHeader';
import { headerIconBtn, headerPrimaryBtn, headerAiBtn } from '../shared/headerStyles';

// The chart library is only loaded when the simulator is opened.
const ReplayTab = lazy(() => import('./replay/ReplayTab'));

// A function, not a module-level object: the default date must be "now" at the
// moment the form opens, not frozen at app load (a tab left open for two days
// was silently stamping backtests with a stale date + wrong auto-session).
const makeDefaultForm = (pair = 'BTCUSDT', timeframe = '4H') => ({
  pair, direction: 'long', strategy: '', trigger: '',
  timeframe, session: '', date: new Date().toISOString(),
  ...EMPTY_CONTEXT, ...EMPTY_PRICES,
  maxR: '', stopDistancePct: '', rResult: '', result: 'win',
  entryChartUrl: '', managementChartUrl: '', notes: '', news: [], exitDate: '',
});

const defaultFilters = { search: '', direction: '', result: '', strategy: '', session: '' };

// The name of one half of the trade form.
function FormPart({ icon: Icon, title, note }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon aria-hidden className="w-4 h-4 text-accent-primary" />
      <h3 className="text-sm font-bold text-text-primary">{title}</h3>
      {note && <span className="ms-auto text-[11px] text-text-muted">{note}</span>}
    </div>
  );
}

// Sortable table header — click to sort by `col`, toggling asc/desc. Neutral
// arrows when inactive so the affordance is discoverable.
function SortableTh({ label, col, tip, sort, onSort }) {
  const active = sort.key === col;
  return (
    <th className="text-right pb-2.5 font-medium">
      <button
        type="button"
        onClick={() => onSort(col)}
        title={tip}
        className="inline-flex items-center gap-1 hover:text-text-primary transition-colors cursor-pointer"
      >
        {label}
        {active
          ? (sort.dir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)
          : <ArrowUpDown className="w-3 h-3 opacity-30" />}
      </button>
    </th>
  );
}

export default function BacktestTracker() {
  const { profile, isPremium } = useAuth();
  const locked = Boolean(profile) && !isPremium;
  const { activeJournal, activeJournalId, loading: journalLoading } = useBacktestContext();
  const { backtests, loading, addBacktest, saveReplayTrade, updateBacktest, deleteBacktest } = useBacktests(activeJournalId);
  const { allStrategies, addStrategy, removeStrategy } = useUserStrategies('backtest');
  const { allTimeframes, addTimeframe, removeTimeframe } = useUserTimeframes();
  const { allTriggers, addTrigger, removeTrigger } = useUserTriggers();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(makeDefaultForm);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const baselineRef = useRef(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [filters, setFilters] = useState(defaultFilters);
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' });
  const [period, setPeriod] = useState('all');
  const [tab, setTab] = useState('records');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [detailTrade, setDetailTrade] = useState(null);
  const [mobileStep, setMobileStep] = useState(0);
  // Pair saved in this session, per journal, before the trade list refreshes.
  const lastPairRef = useRef({});
  const lastTimeframeRef = useRef({});

  const savedPairs = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const p of activeJournal?.pairs || []) {
      const symbol = resolveTypedSymbol(p);
      if (!symbol || seen.has(symbol)) continue;
      seen.add(symbol);
      out.push(symbol);
    }
    for (const b of backtests) {
      const symbol = resolveTypedSymbol(b?.pair);
      if (!symbol || seen.has(symbol)) continue;
      seen.add(symbol);
      out.push(symbol);
    }
    return out;
  }, [activeJournal?.pairs, backtests]);

  // Capture baseline once per open so we can detect whether the user has
  // changed anything. Reset on close so a re-open gets a fresh baseline.
  useEffect(() => {
    if (!formOpen) { baselineRef.current = null; setDiscardOpen(false); return; }
    baselineRef.current = backtestTradeSnapshot(form);
  // form intentionally omitted: we want only the snapshot at open time
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen]);

  const requestClose = () => {
    if (saving) return;
    const current = backtestTradeSnapshot(form);
    if (baselineRef.current != null && current !== baselineRef.current) {
      setDiscardOpen(true);
    } else {
      setFormOpen(false);
      setEditingId(null);
    }
  };

  const update = (field, value) => setForm((f) => {
    const next = { ...f, [field]: value };
    if (field === 'rResult') {
      const r = parseFloat(value);
      if (!isNaN(r)) next.result = resultOfR(r);
    }
    return field === 'direction' || field in EMPTY_PRICES ? followPrices(f, next) : next;
  });

  const openEdit = (bt) => {
    setEditingId(bt.id);
    setForm({
      pair: bt.pair || 'BTCUSDT',
      direction: bt.direction || 'long',
      strategy: bt.strategy || '',
      trigger: bt.trigger || '',
      timeframe: bt.timeframe || '4H',
      session: bt.session || '',
      ...readContext(bt),
      ...pricesToForm(bt),
      source: bt.source || '',
      date: bt.date || new Date().toISOString().slice(0, 10),
      maxR: bt.maxR || '',
      stopDistancePct: bt.stopDistancePct || '',
      // A result of 0 is a result, and prices that are added later must not replace it.
      rResult: bt.rResult ?? '',
      result: bt.result || 'win',
      entryChartUrl: bt.entryChartUrl || '',
      managementChartUrl: bt.managementChartUrl || '',
      notes: bt.notes || '',
      news: bt.news || [],
      exitDate: bt.exitDate || '',
    });
    setFormOpen(true);
    setMobileStep(0);
  };

  const openNew = () => {
    setEditingId(null);
    setForm(makeDefaultForm(defaultBacktestPair({
      pairs: activeJournal?.pairs,
      trades: backtests,
      lastUsed: lastPairRef.current[activeJournalId],
    }), defaultBacktestTimeframe({ trades: backtests, lastUsed: lastTimeframeRef.current[activeJournalId] })));
    setFormOpen(true);
    setMobileStep(0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const pair = resolveTypedSymbol(form.pair);
    if (!pair) { toast.error('נא לבחור זוג תקין'); return; }
    if (!form.strategy && !form.trigger) { toast.error('נא להזין טריגר או אסטרטגיה'); return; }

    setSaving(true);
    const before = backtests.find((b) => b.id === editingId);
    const data = {
      pair,
      direction: form.direction,
      strategy: form.strategy,
      trigger: form.trigger,
      timeframe: form.timeframe,
      session: form.session,
      ...contextToSave(form, before),
      ...pricesToSave(form, before),
      date: form.date,
      maxR: parseFloat(form.maxR) || 0,
      stopDistancePct: parseFloat(form.stopDistancePct) || 0,
      rResult: parseFloat(form.rResult) || 0,
      result: form.result,
      entryChartUrl: form.entryChartUrl,
      managementChartUrl: form.managementChartUrl,
      notes: form.notes,
      news: fittingNews(form).map((e) => savedNews(e)),
    };
    try {
      if (editingId) {
        await updateBacktest(editingId, data);
        toast.success('העסקה עודכנה');
      } else {
        await addBacktest(data);
        toast.success('העסקה נוספה');
      }
      if (activeJournalId) {
        lastPairRef.current[activeJournalId] = pair;
        lastTimeframeRef.current[activeJournalId] = form.timeframe;
      }
      setForm(makeDefaultForm(pair, form.timeframe));
      setEditingId(null);
      setFormOpen(false);
    } catch { toast.error('שגיאה בשמירה'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try { await deleteBacktest(deleteTarget.id); toast.success('נמחק'); setDeleteTarget(null); }
    catch { toast.error('שגיאה במחיקה'); }
  };

  const filtered = useMemo(() => {
    return backtests.filter((b) => {
      if (filters.search && !b.pair?.toLowerCase().includes(filters.search.toLowerCase())) return false;
      if (filters.direction && b.direction !== filters.direction) return false;
      if (filters.result && b.result !== filters.result) return false;
      if (filters.strategy && b.strategy !== filters.strategy) return false;
      if (filters.session && b.session !== filters.session) return false;
      return true;
    });
  }, [backtests, filters]);

  const filtersActive = !!(filters.search || filters.direction || filters.result || filters.strategy || filters.session);

  // Live summary over the CURRENTLY VISIBLE (filtered) rows — so filtering to
  // one strategy/session instantly shows that subset's win rate & R.
  const recordStats = useBacktestStats(filtered);

  // Sort the visible rows. Numeric columns sort by value; 'date' by timestamp.
  const sortedFiltered = useMemo(() => {
    const val = (b) => {
      if (sort.key === 'date') {
        const t = new Date(b.date || b.createdAt || 0).getTime();
        return Number.isFinite(t) ? t : 0;
      }
      return Number(b[sort.key]) || 0;
    };
    const arr = [...filtered].sort((a, b) => val(a) - val(b));
    return sort.dir === 'desc' ? arr.reverse() : arr;
  }, [filtered, sort]);

  // A column for the news only when there is something to see in it.
  const anyNews = useMemo(() => filtered.some((b) => readTradeNews(b).length > 0), [filtered]);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  const exportCSV = () => {
    if (!filtered.length) return;
    const headers = ['תאריך', 'זוג', 'כיוון', 'טריגר', 'אסטרטגיה', 'TF', 'סשן', 'Max R', 'Stop %', 'R Result', 'תוצאה', 'הערות', 'חדשות', ...PRICE_FIELDS.map((f) => f.label)];
    downloadCsv(stampedName('backtest'), headers, sortedFiltered.map((bt) => [
      bt.date, bt.pair, bt.direction, bt.trigger, bt.strategy, bt.timeframe, bt.session,
      bt.maxR, bt.stopDistancePct, bt.rResult, bt.result, bt.notes, readTradeNews(bt).map((e) => NEWS[e.kind].code).join(', '),
      ...Object.values(readPrices(bt)).map((price) => price ?? ''),
    ]));
    toast.success('הקובץ הורד');
  };

  if (loading || journalLoading) return <BacktestSkeleton />;

  const inputClass = 'w-full bg-bg-tertiary border border-border-primary rounded-lg px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent-primary transition-colors text-right';
  const labelClass = 'block text-xs text-text-muted mb-1';
  // The simulator measured its own trades, also those with more than one exit.
  const measured = fromSimulator(form) ? {} : measuredByPrices(form);
  const cardClass = 'bg-bg-secondary border border-border-primary rounded-xl p-4';

  return (
    <m.div variants={pageVariants} initial="initial" animate="animate" exit="exit" transition={pageTransition}>
      {/* The shared page header: the backtest journal (switcher) under the
          title, its views as tabs, and the actions. */}
      <PageHeader
        className="under-replay"
        icon={FlaskConical}
        title="בקטסט"
        titleAside={<BacktestSwitcher compact />}
        readableAside
        tabs={{ tabs: [{ id: 'records', label: 'עסקאות', count: backtests.length }, { id: 'analytics', label: 'אנליטיקה' }, { id: 'replay', label: locked ? <span className="inline-flex items-center gap-1">סימולטור <Crown className="w-3.5 h-3.5" aria-label="Premium" /></span> : 'סימולטור' }], value: tab, onChange: setTab, layoutKey: 'backtest-tab' }}
        tabsLead={tab === 'analytics' ? <TimePeriodFilter value={period} onChange={setPeriod} /> : null}
        actions={(
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* On both tabs, like the journal's header. */}
            {backtests.length > 0 && (
              <button onClick={() => setAiModalOpen(true)} className={headerAiBtn} title="ניתוח AI לבקטסט" aria-label="ניתוח AI">
                <Sparkles className="w-[18px] h-[18px]" />
                <span className="hidden sm:inline">ניתוח AI</span>
              </button>
            )}
            <button onClick={() => setViewOpen(true)} className={headerIconBtn} title="תצוגת עמודות" aria-label="תצוגת עמודות">
              <Eye className="w-[18px] h-[18px]" />
            </button>
            <button onClick={() => setSettingsOpen(true)} className={headerIconBtn} title="הגדרות" aria-label="הגדרות">
              <Settings className="w-[18px] h-[18px]" />
            </button>
            {backtests.length > 0 && (
              <button onClick={exportCSV} className={headerIconBtn} title="ייצוא CSV" aria-label="ייצוא CSV">
                <Download className="w-[18px] h-[18px]" />
              </button>
            )}
            <button onClick={openNew} className={`${headerPrimaryBtn} flex-1 sm:flex-none min-w-[8.5rem]`}>
              <Plus className="w-4 h-4" /> עסקה חדשה
            </button>
          </div>
        )}
      />

      {/* Tab: Records */}
      {tab === 'records' && (
        <>
          {/* Slim summary bar — a single contained row (NOT the big tiles the
              analytics tab shows, to avoid duplicating it). Reflects the active
              filters, so filtering to one strategy shows that subset's numbers. */}
          {filtered.length > 0 && (
            <div className="flex items-center flex-wrap gap-x-5 gap-y-1.5 mb-3 px-3.5 py-2.5 bg-bg-secondary border border-border-primary rounded-xl">
              <span className="text-xs text-text-muted">{recordStats.total} עסקאות</span>
              <span className="inline-flex items-baseline gap-1.5">
                <span className="text-xs text-text-muted">הצלחה</span>
                <span className="text-sm font-bold text-text-primary" dir="ltr">{recordStats.winRate.toFixed(1)}%</span>
                <span className="text-[10px] text-text-muted" dir="ltr">({recordStats.wins}W/{recordStats.losses}L)</span>
              </span>
              <span className="inline-flex items-baseline gap-1.5">
                <span className="text-xs text-text-muted">ממוצע R</span>
                <span className={`num-ltr text-sm font-bold ${recordStats.avgR >= 0 ? 'text-profit' : 'text-loss'}`} dir="ltr">{formatRText(recordStats.avgR)}</span>
              </span>
              <span className="inline-flex items-baseline gap-1.5">
                <span className="text-xs text-text-muted">סה״כ R</span>
                <span className={`num-ltr text-sm font-bold ${recordStats.totalR >= 0 ? 'text-profit' : 'text-loss'}`} dir="ltr">{formatRText(recordStats.totalR)}</span>
              </span>
              <span className="inline-flex items-baseline gap-1.5">
                <span className="text-xs text-text-muted">PF</span>
                <span className="text-sm font-bold text-text-primary" dir="ltr">{recordStats.profitFactorR === Infinity ? '∞' : recordStats.profitFactorR.toFixed(2)}</span>
              </span>
            </div>
          )}

          {backtests.length > 0 && <BacktestFilters filters={filters} onChange={setFilters} />}

          {/* Result count + clear, shown only while filtering */}
          {backtests.length > 0 && filtersActive && (
            <div className="flex items-center justify-between mb-3 text-xs">
              <span className="text-text-muted">מציג {filtered.length} מתוך {backtests.length}</span>
              <button
                onClick={() => setFilters(defaultFilters)}
                className="inline-flex items-center gap-1 text-accent-primary hover:underline cursor-pointer"
              >
                <X className="w-3 h-3" /> נקה סינון
              </button>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title={backtests.length === 0 ? 'אין עסקאות בקטסט' : 'אין עסקאות תואמות'}
              description={backtests.length === 0 ? 'התחל לבדוק אסטרטגיות על נתוני עבר' : 'נסה לשנות את הפילטרים'}
              action={
                backtests.length === 0 && (
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    <button onClick={() => setTab('replay')} className="inline-flex items-center gap-1.5 px-4 py-2 bg-accent-primary text-bg-primary font-semibold rounded-lg hover:bg-accent-hover transition-colors cursor-pointer">
                      <Play className="w-4 h-4" fill="currentColor" /> פתח את הסימולטור
                    </button>
                    <button onClick={openNew} className="px-4 py-2 border border-border-primary text-text-primary font-semibold rounded-lg hover:bg-bg-tertiary transition-colors cursor-pointer">
                      הוסף עסקה ראשונה
                    </button>
                  </div>
                )
              }
            />
          ) : (
            <>
              {/* Mobile: Cards */}
              <div className="md:hidden space-y-2.5">
                {sortedFiltered.map((bt) => (
                  <div key={bt.id} className={`${cardClass} cursor-pointer`} onClick={() => setDetailTrade(bt)}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <CoinIcon pair={bt.pair} className="w-4 h-4" />
                        <span className="text-text-primary font-semibold text-sm">{bt.pair}</span>
                        <span className={`inline-flex items-center gap-0.5 text-xs font-medium px-1.5 py-0.5 rounded ${bt.direction === 'long' ? 'bg-long/10 text-long' : 'bg-short/10 text-short'}`}>
                          {bt.direction === 'long' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {bt.direction === 'long' ? 'Long' : 'Short'}
                        </span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded ${bt.result === 'win' ? 'bg-profit/15 text-profit' : bt.result === 'breakeven' ? 'bg-yellow-500/15 text-yellow-400' : 'bg-loss/15 text-loss'}`}>
                          {bt.result === 'win' ? 'W' : bt.result === 'breakeven' ? 'BE' : 'L'}
                        </span>
                        {bt.strategy && <span className="text-[11px] text-text-secondary truncate">{bt.strategy}</span>}
                        <span className="text-[11px] text-text-muted">{formatDateShort(bt.date)}</span>
                      </div>
                      <span dir="ltr" className={`num-ltr text-sm font-bold flex-shrink-0 ${(bt.rResult || 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {bt.rResult != null ? formatRText(bt.rResult) : '–'}
                      </span>
                    </div>
                    {bt.news?.length > 0 && <div className="mt-2"><NewsChips trade={bt} max={4} /></div>}
                  </div>
                ))}
              </div>

              {/* Desktop: Table — transparent wrapper (no bg-bg-secondary
                  card) so it sits on the app's black background, matching the
                  main journal's TradeTable instead of reading as a grey panel. */}
              <div className="overflow-x-auto hidden md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-text-muted border-b border-border-primary">
                      <SortableTh label="תאריך" col="date" sort={sort} onSort={toggleSort} />
                      <th className="text-right pb-2.5 font-medium">זוג</th>
                      <th className="text-right pb-2.5 font-medium">כיוון</th>
                      <th className="text-right pb-2.5 font-medium">טריגר</th>
                      <th className="text-right pb-2.5 font-medium">אסטרטגיה</th>
                      <th className="text-right pb-2.5 font-medium">TF</th>
                      <th className="text-right pb-2.5 font-medium">סשן</th>
                      {anyNews && <th className="text-right pb-2.5 ps-2 font-medium">חדשות</th>}
                      <SortableTh label="Max R" col="maxR" tip="ה-R המקסימלי שהעסקה הגיעה אליו לפני הסגירה" sort={sort} onSort={toggleSort} />
                      <SortableTh label="Stop %" col="stopDistancePct" sort={sort} onSort={toggleSort} />
                      <SortableTh label="R Result" col="rResult" tip="תוצאת ה-R הסופית של העסקה" sort={sort} onSort={toggleSort} />
                      <th className="text-right pb-2.5 font-medium">תוצאה</th>
                      <th className="text-right pb-2.5 font-medium">צ'ארט</th>
                      <th className="text-right pb-2.5 font-medium">פעולות</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedFiltered.map((bt) => {
                      return (
                      <tr key={bt.id} onClick={() => setDetailTrade(bt)} className="border-b border-border-primary/50 hover:bg-bg-tertiary/50 transition-colors cursor-pointer">
                        <td className="py-2.5 text-text-secondary text-xs whitespace-nowrap">
                          {bt.date ? formatDate(bt.date) : '–'}{bt.date && <span className="text-text-muted mr-1"> {formatTime(bt.date)}</span>}
                        </td>
                        <td className="py-2.5 text-text-primary font-medium"><span className="inline-flex items-center gap-1.5"><CoinIcon pair={bt.pair} className="w-4 h-4" />{bt.pair}</span></td>
                        <td className="py-2.5">
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${bt.direction === 'long' ? 'text-long' : 'text-short'}`}>
                            {bt.direction === 'long' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {bt.direction === 'long' ? 'Long' : 'Short'}
                          </span>
                        </td>
                        <td className="py-2.5 text-text-secondary text-xs max-w-[120px] truncate">{bt.trigger || '–'}</td>
                        <td className="py-2.5 text-text-secondary text-xs max-w-[100px] truncate">{bt.strategy || '–'}</td>
                        <td className="py-2.5 text-text-muted text-xs">{bt.timeframe || '–'}</td>
                        <td className="py-2.5">
                          {bt.session ? (
                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${getSessionClasses(bt.session)}`}>
                              {bt.session}
                            </span>
                          ) : <span className="text-text-muted text-xs">–</span>}
                        </td>
                        {anyNews && <td className="py-2.5 ps-2 text-text-muted text-xs">{bt.news?.length > 0 ? <NewsChips trade={bt} max={2} /> : '–'}</td>}
                        <td dir="ltr" className="num-ltr py-2.5 text-text-primary text-xs text-right">{bt.maxR ? `${bt.maxR.toFixed(1)}` : '–'}</td>
                        <td dir="ltr" className="num-ltr py-2.5 text-text-primary text-xs text-right">{bt.stopDistancePct ? `${bt.stopDistancePct.toFixed(2)}%` : '–'}</td>
                        <td dir="ltr" className={`num-ltr py-2.5 text-xs font-medium text-right ${(bt.rResult || 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                          {bt.rResult != null ? formatRText(bt.rResult) : '–'}
                        </td>
                        <td className="py-2.5">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                            bt.result === 'win' ? 'bg-profit/10 text-profit' : bt.result === 'breakeven' ? 'bg-yellow-500/10 text-yellow-400' : 'bg-loss/10 text-loss'
                          }`}>
                            {bt.result === 'win' ? 'Win' : bt.result === 'breakeven' ? 'BE' : 'Loss'}
                          </span>
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            {safeHttpUrl(bt.entryChartUrl) && (
                              <a href={safeHttpUrl(bt.entryChartUrl)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                                className="text-accent-primary hover:underline text-xs flex items-center gap-0.5">
                                <ExternalLink className="w-3 h-3" />כניסה
                              </a>
                            )}
                            {safeHttpUrl(bt.managementChartUrl) && (
                              <a href={safeHttpUrl(bt.managementChartUrl)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                                className="text-purple-400 hover:underline text-xs flex items-center gap-0.5">
                                <ExternalLink className="w-3 h-3" />ניהול
                              </a>
                            )}
                            {!safeHttpUrl(bt.entryChartUrl) && !safeHttpUrl(bt.managementChartUrl) && '–'}
                          </div>
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-1">
                            <button onClick={(e) => { e.stopPropagation(); openEdit(bt); }} className="p-1 rounded text-text-muted hover:text-accent-primary transition-colors cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); setDeleteTarget(bt); }} className="p-1 rounded text-text-muted hover:text-loss transition-colors cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {/* Tab: Analytics — AI coach leads, then the detailed charts + tables. */}
      {tab === 'analytics' && (
        backtests.length === 0 ? (
          <EmptyState icon={FlaskConical} title="אין נתונים לאנליטיקה" description="הוסף עסקאות בקטסט כדי לראות אנליטיקה מתקדמת"
            actionLabel="עבור לרשומות" onAction={() => setTab('records')} />
        ) : (
          <div className="space-y-4">
            <BacktestAnalytics backtests={backtests} period={period} />
          </div>
        )
      )}

      {/* Tab: Simulator. Trade the past on the chart; closed trades land in the
          records. Premium. The plan arrives a moment after the page, so nobody
          who paid sees the locked page on the way in. */}
      {tab === 'replay' && !profile && <LoadingSpinner />}
      {tab === 'replay' && locked && <SimulatorLocked />}
      {tab === 'replay' && isPremium && (
        <Suspense fallback={<LoadingSpinner />}>
          <ReplayTab
            journalId={activeJournalId}
            trades={backtests}
            savedPairs={savedPairs}
            firstPair={defaultBacktestPair({ pairs: activeJournal?.pairs, trades: backtests })}
            lists={{
              strategies: { all: allStrategies, add: addStrategy, remove: removeStrategy },
              triggers: { all: allTriggers, add: addTrigger, remove: removeTrigger },
            }}
            onSaveTrade={saveReplayTrade}
            onUpdateTrade={updateBacktest}
            onShowTrade={(id) => setDetailTrade(backtests.find((b) => b.id === id) || null)}
            onLeave={() => setTab('records')}
          />
        </Suspense>
      )}

      {/* AI analysis modal — same pattern as the journal's coach */}
      <Modal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        maxWidth="max-w-2xl"
        title={(
          <span className="inline-flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent-hover" />
            <span className="font-bold text-text-primary">ניתוח AI לבקטסט</span>
          </span>
        )}
      >
        <BacktestAICoachPanel backtests={backtests} />
      </Modal>

      {/* Add/Edit Entry Modal */}
      <Modal isOpen={formOpen} onClose={requestClose} title={editingId ? 'עריכת עסקה' : 'עסקת בקטסט חדשה'} maxWidth="max-w-5xl">
        <form onSubmit={handleSubmit}>
          <div className="md:grid md:grid-cols-2 md:gap-5 space-y-3 md:space-y-0">
            {/* Right column: what was known when the trade was entered. The two
                columns are as tall as each other, so neither ends in an empty place. */}
            <div className={`space-y-2.5 ${mobileStep !== 0 ? 'hidden' : ''} md:!flex md:flex-col md:justify-between`}>
              <FormPart icon={Crosshair} title="העסקה" note="חובה טריגר או אסטרטגיה" />
              <div className="grid grid-cols-2 gap-2">
                <PairSearch
                  value={form.pair}
                  onChange={(v) => update('pair', v)}
                  label="זוג"
                  includeMarkets
                  savedPairs={savedPairs}
                />
                <StrategySelector
                  label="אסטרטגיה"
                  required
                  value={form.strategy}
                  onChange={(s) => update('strategy', s)}
                  strategies={allStrategies}
                  onAdd={addStrategy}
                  onRemove={removeStrategy}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>כיוון</label>
                  <div className="flex gap-1">
                    {['long', 'short'].map((d) => (
                      <button key={d} type="button" onClick={() => update('direction', d)}
                        className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          form.direction === d
                            ? d === 'long' ? 'bg-long/15 text-long border border-long/30' : 'bg-short/15 text-short border border-short/30'
                            : 'bg-bg-tertiary text-text-muted border border-transparent'
                        }`}>
                        {d === 'long' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {d === 'long' ? 'Long' : 'Short'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <TimeframeSelector
                    label="טווח זמן"
                    value={form.timeframe}
                    onChange={(tf) => update('timeframe', tf)}
                    timeframes={allTimeframes}
                    onAdd={addTimeframe}
                    onRemove={removeTimeframe}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>תאריך</label>
                  <DatePicker
                    selected={form.date ? new Date(form.date) : new Date()}
                    onChange={(date) => {
                      if (!date) return; // clearing the text field emits null
                      const prev = form.date ? new Date(form.date) : new Date();
                      date.setHours(prev.getHours(), prev.getMinutes());
                      update('date', date.toISOString());
                      const autoSession = sessionForDate(date);
                      if (autoSession) update('session', autoSession);
                    }}
                    dateFormat="dd/MM/yyyy"
                    className={inputClass}
                    popperPlacement="bottom-start"
                    portalId="datepicker-portal"
                  />
                </div>
                <div>
                  <label className={labelClass}>שעה</label>
                  <DatePicker
                    selected={form.date ? new Date(form.date) : new Date()}
                    onChange={(date) => {
                      if (!date) return; // clearing the text field emits null
                      const prev = form.date ? new Date(form.date) : new Date();
                      prev.setHours(date.getHours(), date.getMinutes());
                      update('date', prev.toISOString());
                      const autoSession = sessionForDate(prev);
                      if (autoSession) update('session', autoSession);
                    }}
                    showTimeSelect
                    showTimeSelectOnly
                    timeIntervals={15}
                    timeFormat="HH:mm"
                    dateFormat="HH:mm"
                    className={inputClass}
                    popperPlacement="bottom-start"
                    portalId="datepicker-portal"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <StrategySelector
                  label="טריגר כניסה"
                  required
                  value={form.trigger}
                  onChange={(t) => update('trigger', t)}
                  strategies={allTriggers}
                  onAdd={addTrigger}
                  onRemove={removeTrigger}
                  addLabel="טריגר מותאם"
                  inputPlaceholder="שם טריגר..."
                  emptyText="אין טריגרים"
                  placeholder="בחר טריגר..."
                />
                <div>
                  <div className={`${labelClass} flex gap-1.5`}>סוג סטאפ <span className="text-text-muted/60">Setup Type</span><SetupClear value={form} onChange={update} /></div>
                  <SetupSelect value={form} onChange={update} />
                </div>
              </div>
              <div>
                <label className={labelClass}>סשן <span className="text-text-muted/60">(מתמלא אוטומטית)</span></label>
                <div className="flex gap-1.5">
                  {SESSIONS.map((s) => (
                    <button key={s} type="button" onClick={() => update('session', form.session === s ? '' : s)}
                      className={`h-8 flex-auto px-1.5 whitespace-nowrap rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        form.session === s ? getSessionClasses(s) : 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary'
                      }`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5" data-testid="market-context">
                <div>
                  <div className={labelClass}>מצב השוק <span className="text-text-muted/60">Market Regime</span></div>
                  <RegimeChips value={form} onChange={update} row="grid grid-cols-2 sm:grid-cols-4" size="h-8 px-1" />
                </div>
                <div>
                  <div className={labelClass}>הכיוון שציפית לו <span className="text-text-muted/60">Direction Bias</span></div>
                  <BiasChips value={form} onChange={update} row="grid grid-cols-3" size="h-8 px-1" />
                </div>
              </div>
            </div>

            {/* Left column: how it went, and what there is to remember from it. */}
            <div className={`space-y-2.5 ${mobileStep !== 1 ? 'hidden' : ''} md:!flex md:flex-col`}>
              <FormPart icon={Trophy} title="התוצאה" />
              {!fromSimulator(form) && <TradePriceFields form={form} onChange={update} inputClass={inputClass} labelClass={labelClass} />}
              <div>
                <label className={labelClass}>תוצאה <span className="text-text-muted/60">(מתמלא אוטומטית)</span></label>
                <div className="flex gap-1">
                  <button type="button" onClick={() => update('result', 'win')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${form.result === 'win' ? 'bg-profit/15 text-profit border border-profit/30' : 'bg-bg-tertiary text-text-muted border border-transparent'}`}>
                    Win
                  </button>
                  <button type="button" onClick={() => update('result', 'breakeven')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${form.result === 'breakeven' ? 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30' : 'bg-bg-tertiary text-text-muted border border-transparent'}`}>
                    BE
                  </button>
                  <button type="button" onClick={() => update('result', 'loss')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${form.result === 'loss' ? 'bg-loss/15 text-loss border border-loss/30' : 'bg-bg-tertiary text-text-muted border border-transparent'}`}>
                    Loss
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={labelClass}>R Result</label>
                  <input type="number" step="any" value={form.rResult} onChange={(e) => update('rResult', e.target.value)} className={inputClass} placeholder="1.2" />
                  <MeasuredHint value={measured.rResult} current={form.rResult} unit="R" onUse={(v) => update('rResult', v)} />
                </div>
                <div>
                  <label className={labelClass}>Max R</label>
                  <input type="number" step="any" value={form.maxR} onChange={(e) => update('maxR', e.target.value)} className={inputClass} placeholder="5.7" />
                </div>
                <div>
                  <label className={labelClass}>Stop Distance %</label>
                  <input type="number" step="any" value={form.stopDistancePct} onChange={(e) => update('stopDistancePct', e.target.value)} className={inputClass} placeholder="0.90" />
                  <MeasuredHint value={measured.stopDistancePct} current={form.stopDistancePct} unit="%" onUse={(v) => update('stopDistancePct', v)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>לינק צ'ארט כניסה</label>
                  <input type="url" value={form.entryChartUrl} onChange={(e) => update('entryChartUrl', e.target.value)} className={inputClass} placeholder="https://tradingview.com/..." />
                </div>
                <div>
                  <label className={labelClass}>לינק צ'ארט ניהול</label>
                  <input type="url" value={form.managementChartUrl} onChange={(e) => update('managementChartUrl', e.target.value)} className={inputClass} placeholder="https://tradingview.com/..." />
                </div>
              </div>
              {/* The notes take what is left of the column. */}
              <div className="md:flex-1 md:flex md:flex-col">
                <label htmlFor="bt-notes" className={labelClass}>הערות</label>
                <textarea id="bt-notes" value={form.notes} onChange={(e) => update('notes', e.target.value)} className={`${inputClass} h-20 md:h-auto md:min-h-16 md:flex-1 resize-none`} placeholder="מה עבד? מה תעשה אחרת בפעם הבאה?" />
              </div>
              <NewsPicker trade={form} onChange={(news) => update('news', news)} labelClass={labelClass} listClass="max-h-56 md:max-h-36" />
            </div>
          </div>

          {/* Mobile step navigation */}
          <div className="flex items-center justify-between pt-4 md:hidden">
            <button type="button" onClick={() => setMobileStep((s) => s - 1)} disabled={mobileStep === 0}
              className="flex items-center gap-1 px-4 py-2.5 rounded-lg bg-bg-tertiary text-text-primary text-sm font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default">
              <ChevronRight className="w-4 h-4" /> הקודם
            </button>
            <div className="flex items-center gap-1.5">
              {[0, 1].map((i) => (
                <div key={i} className={`w-2 h-2 rounded-full transition-colors ${i === mobileStep ? 'bg-accent-primary' : 'bg-bg-tertiary'}`} />
              ))}
            </div>
            {/* The keys keep these two apart. Without them React turns the button
                that was just tapped into the submit button, and the same tap saves
                the trade before the second step is shown. */}
            {mobileStep < 1 ? (
              <button key="next" type="button" onClick={() => setMobileStep((s) => s + 1)}
                className="flex items-center gap-1 px-4 py-2.5 rounded-lg bg-accent-primary text-black text-sm font-semibold transition-colors cursor-pointer">
                הבא <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <button key="save" type="submit" disabled={saving}
                className="px-4 py-2.5 rounded-lg bg-accent-primary text-black text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50">
                {saving ? 'שומר...' : editingId ? 'עדכן עסקה' : 'הוסף עסקה'}
              </button>
            )}
          </div>

          {/* Desktop actions */}
          <div className="hidden md:flex gap-3 pt-3">
            <button type="button" onClick={requestClose} className="flex-1 py-2.5 rounded-lg bg-bg-tertiary text-text-primary hover:bg-border-hover transition-colors cursor-pointer">ביטול</button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-lg bg-accent-primary text-black font-semibold hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50">{saving ? 'שומר...' : editingId ? 'עדכן עסקה' : 'הוסף עסקה'}</button>
          </div>
        </form>
      </Modal>

      <BacktestSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ConfirmDialog isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} title="מחיקת עסקה" message="למחוק את העסקה? לא ניתן לבטל פעולה זו." />

      <ConfirmDialog
        isOpen={discardOpen && formOpen}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => { setFormOpen(false); setEditingId(null); }}
        title="לסגור בלי לשמור?"
        message="השינויים שהקלדת בעסקה יימחקו."
        confirmText="סגור בלי לשמור"
        cancelText="המשך עריכה"
        confirmColor="amber"
      />

      <StrategyView isOpen={viewOpen} onClose={() => setViewOpen(false)} journal={activeJournal} />

      <BacktestTradeModal trade={detailTrade} isOpen={!!detailTrade} onClose={() => setDetailTrade(null)} onEdit={openEdit} onDelete={setDeleteTarget} />
    </m.div>
  );
}
