import { useState, useEffect, useLayoutEffect, useMemo, useRef, memo } from 'react';
import toast from 'react-hot-toast';
import DatePicker, { registerLocale } from 'react-datepicker';
import { he } from 'date-fns/locale';
import 'react-datepicker/dist/react-datepicker.css';
import { X, Plus, AlertTriangle, ShieldAlert, TrendingUp, TrendingDown, Check, Target, ClipboardCheck, Gauge, ShieldCheck, Layers, Calculator, ChevronDown } from 'lucide-react';
import Modal from '../shared/Modal';
import ConfirmDialog from '../shared/ConfirmDialog';
import TradeChartLinksField from './TradeChartLinksField';
import PairSearch from './PairSearch';
import StockSearch from '../stocks/StockSearch';
import SelectDropdown from '../shared/SelectDropdown';
import NumberStepper from '../shared/NumberStepper';
import TimeframeSelector from '../shared/TimeframeSelector';
import StrategySelector from '../shared/StrategySelector';
import MultiSelector from '../shared/MultiSelector';
import { MISTAKE_LABELS, TAG_LABELS, SESSIONS, getContractSpec, instrumentMenuOptions, DEFAULT_LEVERAGE, TRIGGER_LABELS } from '../../utils/constants';
import { tradeSetups } from '../../utils/setupStats';
import { asList, asStringList } from '../../utils/tradeLists';
import { MAX_TRADE_CHART_LINKS, chartLinksForEditor, chartLinksToSave } from '../../utils/tradingViewLink';
import { useUserStrategies } from '../../hooks/useUserStrategies';
import { useUserTimeframes } from '../../hooks/useUserTimeframes';
import { useUserTriggers } from '../../hooks/useUserTriggers';
import { useUserTags } from '../../hooks/useUserTags';
import { useUserSetups } from '../../hooks/useUserSetups';
import { useUserSetupTypes } from '../../hooks/useUserSetupTypes';
import { useUserMistakes } from '../../hooks/useUserMistakes';
import { useTradingPlans } from '../../hooks/useTradingPlans';
import { useUsdRates } from '../../hooks/useUsdRates';
import { useJournalContext } from '../../contexts/JournalContext';
import {
  isOnOrAfterMinute, isAfterMinute, exitPickerInjectTimes,
  partialExitDefaultDate, syncPartialExitDates, entryPriceProblem,
  aggregateFills, exitsClosedPercent, syncExitSize, remainderClose, storedExit, hasCommissionPreset, estimateCommission,
  buildChecklistRows, checklistAdherence, loadLastTradeChoices, saveLastTradeChoices,
  triggerFitsStrategy, triggersForStrategy, freshTradeChoices,
  parseInstrumentSize, defaultInstrumentChoice, formContractSpec,
  canMoveStopToBreakeven, breakevenStopValue, closeDateWithoutExitPrice, dropAutoCloseDate,
  riskBudgetCheck, riskToStop, riskSizedNotional, stopDistancePct, rMultiple, plannedRewardRisk,
} from '../../utils/tradeFormHelpers';
import { calculatePnLPercent, calculateRR, calculateNetPnL, calculatePartialPnL, calculateWeightedExitPrice, calculateFuturesContractsPnL, calculateFuturesNotional, computeTradeFields, initialStopLoss, isStopOnRiskSide, isClosedTrade, safePnl, tradeShownPercent, usesQuantityMath } from '../../utils/calculations';
import { costInputs, costsToSave, formCosts, typedNumber } from '../../utils/tradeCosts';
import { contractNotional, dayOf, priceIsRate, rateText, withDollarContract } from '../../utils/tradeCurrency';
import { categoryForSymbol, cryptoQuantityPnl, formatCost, formatQuoteAmount } from '../../utils/pairCatalog';
import { getSessionFromDate } from '../../utils/sessions';
import { CONTEXT_LABELS, cleanContext, setupTypeToSave } from '../../utils/tradeContext';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import {
  customFormState, customPayload, customSaveProblem, tradeHasCustom,
} from '../../utils/customTradeFields';
import { useCustomTradeFieldEditor } from './CustomTradeFieldsEditor';

registerLocale('he', he);

const defaultForm = {
  assetClass: 'crypto',
  pair: 'BTCUSDT',
  contracts: '1',
  shares: '',
  direction: 'long',
  orderType: 'market',
  marketType: 'futures',
  strategy: '',
  trigger: '',
  timeframe: '4H',
  customTimeframe: '',
  entryPrice: '',
  exitPrice: '',
  additionalExits: [],
  // Scale-ins AFTER the first fill: [{ price, size, date }]. size is in the
  // trade's own unit (crypto units / shares / contracts). The first fill is
  // the regular entry price + size fields.
  scaleIns: [],
  // Trading-plan link + pre-entry checklist rows [{ item, done }].
  planId: '',
  checklist: [],
  stopLoss: '',
  positionSize: '',
  riskAmount: '',
  leverage: DEFAULT_LEVERAGE,
  // Costs. All are typed as plain numbers, and empty is 0 (see tradeCosts.js).
  commission: '',
  swap: '',
  swapCredit: false,
  // Net P&L copied from the broker. Filled, it decides the commission.
  brokerNet: '',
  entryDate: null,
  exitDate: null,
  // False while the close time is still the one the form filled in. Changing
  // the entry then moves that close with it. A picker edit sets this true.
  exitDateEdited: false,
  entryReason: '',
  notes: '',
  tags: [],
  setups: [],
  custom: {},
  emotionBefore: '',
  emotionAfter: '',
  mistakes: [],
  session: '',
  setupType: '',
  chartLinks: [''],
  source: 'manual',
  focusRating: 3,
  planAdherenceRating: 3,
  stressRating: 3,
  confidenceRating: 3,
};

function prefillSessionKey(prefill) {
  if (!prefill || typeof prefill !== 'object') return '';
  try { return JSON.stringify(prefill); } catch { return ''; }
}

function fingerprintValue(value) {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isNaN(t) ? null : t;
  }
  if (Array.isArray(value)) return value.map(fingerprintValue);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = fingerprintValue(value[key]);
    return out;
  }
  return value === undefined ? null : value;
}

function tradeFormFingerprint(form, extra) {
  return JSON.stringify(fingerprintValue({
    form,
    manualQty: extra.manualQty ?? '',
    closeKind: extra.closeKind ?? '',
    closePrice: extra.closePrice ?? '',
    closeDate: extra.closeDate ?? null,
    feesAuto: !!extra.feesAuto,
  }));
}

function parseDate(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (val?.toDate) return val.toDate();
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

const MENTAL_RATINGS = [
  { key: 'focusRating', label: 'ריכוז וחדות', Icon: Target },
  { key: 'planAdherenceRating', label: 'הצמדות לתוכנית', Icon: ClipboardCheck },
  // Stress is the one scale where 5 is the BAD answer — the hint says so.
  { key: 'stressRating', label: 'לחץ / סטרס', Icon: Gauge, hint: '5 = גבוה' },
  { key: 'confidenceRating', label: 'ביטחון בעסקה', Icon: ShieldCheck },
];

const ASSET_LABELS = { crypto: 'קריפטו', stocks: 'מניות', futures_cme: 'חוזים עתידיים' };

// ── Ticket building blocks ──────────────────────────────────────────────────
// One visual language for every control: 40px high, rounded-xl, small muted
// labels, numbers in num-mono, a single accent colour. Profit/loss tokens are
// kept for direction and P&L only.
// ctlBase carries no padding / text size / colour / alignment so each use
// adds its own without two utilities of the same property fighting.
const ctlBase = 'h-10 w-full min-w-0 bg-bg-tertiary border border-border-primary rounded-xl outline-none focus:border-accent-primary transition-colors placeholder:text-text-muted/60';
const inputClass = `${ctlBase} px-3 text-sm text-text-primary text-right`;
const numInputClass = `${inputClass} num-mono`;
const compactNumClass = `${ctlBase} px-2 text-xs text-text-primary text-right num-mono`;
const readoutClass = 'h-10 w-full min-w-0 rounded-xl border border-dashed border-border-primary px-3 flex items-center justify-end text-sm num-mono text-text-secondary';

const fmtNum = (v, max = 8) => (Number.isFinite(v) ? (+v.toPrecision(10)).toLocaleString('en-US', { maximumFractionDigits: max }) : '—');
const fmtUsd = (v, max = 2) => (Number.isFinite(v) ? `$${v.toLocaleString('en-US', { minimumFractionDigits: Math.min(2, max), maximumFractionDigits: max })}` : '—');
const fmtR = (r) => (r == null || !Number.isFinite(r) ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}R`);

/** A numbered ticket section: caption on a hairline, optionally collapsible. */
function Section({ n, title, aside, collapsible = false, open = true, onToggle, children }) {
  const heading = (
    <>
      <span className="num-mono text-[10px] font-semibold text-accent-primary">{String(n).padStart(2, '0')}</span>
      <span className="text-xs font-semibold text-text-primary whitespace-nowrap">{title}</span>
    </>
  );
  return (
    <section className="pt-5 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {collapsible ? (
          <button type="button" onClick={onToggle} aria-expanded={open}
            className="flex items-center gap-2 cursor-pointer text-right rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/40">
            {heading}
          </button>
        ) : (
          <div className="flex items-center gap-2">{heading}</div>
        )}
        <span className="flex-1 h-px bg-border-primary min-w-4" aria-hidden="true" />
        {aside}
        {collapsible && (
          <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? `סגירת ${title}` : `פתיחת ${title}`}
            className="shrink-0 w-7 h-7 grid place-items-center rounded-lg text-text-muted cursor-pointer hover:bg-bg-tertiary">
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** Label + control. `pick` sizes a shared picker to the ticket's controls. */
function Field({ label, htmlFor, aside, hint, hintTone = 'text-text-muted', hintDir, pick = false, className = '', error, anchor, children }) {
  return (
    <div id={anchor} className={`min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-1 mb-1 min-h-[18px]">
        {htmlFor
          ? <label htmlFor={htmlFor} className="text-[11px] text-text-muted truncate">{label}</label>
          : <span className="text-[11px] text-text-muted truncate">{label}</span>}
        {aside}
      </div>
      {pick ? <div className="tt-pick">{children}</div> : children}
      {error
        ? <p role="alert" className="text-[10px] mt-1 text-loss text-right">{error}</p>
        : hint && <p dir={hintDir} className={`text-[10px] mt-1 truncate text-right ${hintDir === 'ltr' ? 'num-mono ' : ''}${hintTone}`}>{hint}</p>}
    </div>
  );
}

/** Segmented control (radio group) — 40px, one accent unless a tone is given. */
function Segmented({ value, onChange, options, ariaLabel, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel}
      className={`flex gap-0.5 p-0.5 rounded-xl bg-bg-tertiary border border-border-primary ${size === 'sm' ? 'h-8' : 'h-10'}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} aria-label={o.aria} onClick={() => onChange(o.value)}
            className={`flex-1 min-w-0 rounded-[10px] flex items-center justify-center gap-1 font-semibold transition-colors cursor-pointer ${
              size === 'sm' ? 'text-[11px] num-mono' : 'text-xs'
            } ${on ? (o.onClass || 'bg-accent-primary/15 text-accent-primary') : 'text-text-muted hover:text-text-primary'}`}>
            {o.icon}{o.label}
          </button>
        );
      })}
    </div>
  );
}

/** label · value row of the summary rail. */
function Row({ label, value, tone = 'text-text-primary', strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px]">
      <span className="text-[11px] text-text-muted shrink-0">{label}</span>
      <span className={`num-mono text-right truncate ${strong ? 'text-sm font-bold' : 'text-xs font-medium'} ${tone}`} dir="ltr">{value}</span>
    </div>
  );
}

function RailBlock({ title, children }) {
  return (
    <div className="px-4 py-2.5 border-t border-border-primary">
      <p className="text-[10px] font-semibold tracking-wider text-text-muted mb-1">{title}</p>
      {children}
    </div>
  );
}

function TradeForm({
  isOpen, onClose, trade, onSave, riskSettings, livePrices = {},
  journalAssetClass = 'crypto', prefill = null, accountBalance = 0, strictAccount = false,
  customFields = [], customFieldsReady = false,
  customFieldsDoc = null, onSaveCustomFields,
  breachWarning = null, onDismissBreach = null,
}) {
  // Asset class is owned by the JOURNAL — every trade inherits it, no per-trade
  // toggle. Editing a trade keeps that trade's own stored class.
  const newTradeAssetClass = ['futures_cme', 'stocks'].includes(journalAssetClass) ? journalAssetClass : 'crypto';
  const { allStrategies, addStrategy, removeStrategy } = useUserStrategies('journal');
  const { allTimeframes, addTimeframe, removeTimeframe } = useUserTimeframes();
  const { allTriggers, addTrigger, removeTrigger } = useUserTriggers();
  const { allSetupTypes, addSetupType, removeSetupType } = useUserSetupTypes();
  const { allTags, addTag, removeTag } = useUserTags();
  // Custom names the trader added on the old setup list. Presets now live on
  // the trigger list, so only the extras are merged in.
  const { customSetups = [] } = useUserSetups();
  const { allMistakes, addMistake, removeMistake } = useUserMistakes();
  const { plans } = useTradingPlans();
  const { activeJournal, activeJournalId } = useJournalContext();
  const [form, setForm] = useState(defaultForm);
  const triggerChoices = useMemo(() => {
    const merged = [];
    const seen = new Set();
    for (const name of [...(allTriggers || []), ...(customSetups || [])]) {
      const trimmed = String(name || '').trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      merged.push(trimmed);
    }
    return triggersForStrategy(form.strategy, merged, form.trigger);
  }, [allTriggers, customSetups, form.strategy, form.trigger]);
  const [saving, setSaving] = useState(false);
  // The commission follows the journal's preset until the user types one.
  // New trades start in auto mode; an existing trade keeps its stored cost
  // (often the exchange's real figure) unless the preset is re-applied.
  const [feesAuto, setFeesAuto] = useState(true);
  // Editing an existing trade keeps its stored size (units). The risk-based
  // auto-size (risk x entry / |entry - stop|) only runs on create, or after the
  // user explicitly retypes the risk — otherwise moving the stop on edit
  // silently rescaled the position and rewrote its P&L (risk $100, entry 100:
  // stop 90 -> 10 units, move the stop to 95 -> 20 units).
  const [lockedQty, setLockedQty] = useState(0);
  // Empty = follow the risk-sized quantity. A typed value wins and is not
  // cleared when the risk field changes; clearing it returns to auto.
  const [manualQty, setManualQty] = useState('');
  // Close the remainder without a take-profit row: 'stop' | 'price' | ''.
  const [closeKind, setCloseKind] = useState('');
  const [closePrice, setClosePrice] = useState('');
  const [closeDate, setCloseDate] = useState(null);
  const sessionManuallySet = useRef(false);
  const customTouchedRef = useRef(false);
  const customFieldsRef = useRef(customFields);
  useEffect(() => {
    customFieldsRef.current = customFields;
  }, [customFields]);
  // Collapsible sections: null = automatic (see planOpen / journalOpen below),
  // true/false once the user toggles. Reset whenever the ticket opens.
  const [planOpenState, setPlanOpenState] = useState(null);
  const [journalOpenState, setJournalOpenState] = useState(null);
  const [scaleOpenState, setScaleOpenState] = useState(null);
  const [setupOpenState, setSetupOpenState] = useState(null);
  const [riskOpenState, setRiskOpenState] = useState(null);
  const [exitsOpenState, setExitsOpenState] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [discardOpen, setDiscardOpen] = useState(false);
  const customFieldUi = useCustomTradeFieldEditor({
    doc: customFieldsDoc,
    fields: customFields,
    ready: customFieldsReady,
    active: isOpen,
    onSave: onSaveCustomFields,
    onRequestOpen: () => setJournalOpenState(true),
  });
  const submitRef = useRef(null);
  // Identity of the ticket currently on screen. A later effect run for the
  // same ticket (parent re-render, new prefill object, refreshed trade) must
  // not reset the fields the user is typing.
  const openSessionRef = useRef('');
  const baselineRef = useRef(null);
  const armBaselineRef = useRef(false);
  const livePricesRef = useRef(livePrices);
  const journalRef = useRef(activeJournal);
  journalRef.current = activeJournal;
  useEffect(() => { livePricesRef.current = livePrices; });
  useEffect(() => {
    if (!isOpen) {
      openSessionRef.current = '';
      baselineRef.current = null;
      armBaselineRef.current = false;
      setDiscardOpen(false);
      return;
    }
    const openKey = trade
      ? `edit:${trade.id || trade.externalId || 'current'}`
      : `new:${prefillSessionKey(prefill)}`;
    if (openSessionRef.current === openKey) return;
    openSessionRef.current = openKey;
    customTouchedRef.current = false;

    if (trade) {
      // Scale-in trades store every fill in `entries` while entryPrice /
      // quantity hold the aggregate. The editor shows the FIRST fill in the
      // regular entry/size fields and the rest as scale-in rows.
      const fills = Array.isArray(trade.entries) && trade.entries.length > 1
        && trade.entries.every((e) => parseFloat(e?.price) > 0 && parseFloat(e?.quantity) > 0)
        ? trade.entries : null;
      const baseFill = fills ? fills[0] : null;
      const ps = baseFill
        ? parseFloat(baseFill.price) * parseFloat(baseFill.quantity)
        : trade.positionSize || (trade.entryPrice && trade.quantity ? trade.entryPrice * trade.quantity : '');
      let derivedRisk = trade.riskAmount ?? '';
      // Risk is defined by the ORIGINAL stop — a stop already trailed to
      // breakeven would otherwise derive a risk of ~0.
      const riskStop = initialStopLoss(trade);
      const firstEntry = baseFill ? parseFloat(baseFill.price) : parseFloat(trade.entryPrice);
      if (!derivedRisk && ps && firstEntry && riskStop) {
        const qty = parseFloat(ps) / firstEntry;
        derivedRisk = (qty * Math.abs(firstEntry - riskStop)).toFixed(2);
      }
      const storedQty = baseFill
        ? parseFloat(baseFill.quantity)
        : parseFloat(trade.quantity) > 0
          ? parseFloat(trade.quantity)
          : (parseFloat(ps) > 0 && parseFloat(trade.entryPrice) > 0 ? parseFloat(ps) / parseFloat(trade.entryPrice) : 0);
      // Futures size in contracts and stocks in shares (both loaded below), so
      // only the risk-sized crypto path keeps a manual quantity. The cleaned
      // string is what the field shows; the lock matches it so a risk edit
      // does not rescale the stored size.
      const qtyText = ['futures_cme', 'stocks'].includes(trade.assetClass) || !(storedQty > 0)
        ? ''
        : String(+Number(storedQty).toPrecision(10));
      setManualQty(qtyText);
      setLockedQty(parseFloat(qtyText) > 0 ? parseFloat(qtyText) : 0);

      // Combine exits (with %/contracts) + tps (price only). Futures exits also
      // carry a contract count so the editor shows contracts, not percent.
      const isFuturesTrade = trade.assetClass === 'futures_cme';
      const totalQty = parseFloat(trade.quantity) > 0 ? parseFloat(trade.quantity) : storedQty;
      const fromExits = asList(trade.exits).map(e => {
        const date = parseDate(e.date);
        return {
          price: String(e.price),
          percent: e.percent != null ? String(e.percent) : '',
          contracts: e.contracts != null ? String(e.contracts) : '',
          quantity: e.quantity != null && e.quantity !== ''
            ? String(e.quantity)
            : (parseFloat(e.percent) > 0 && totalQty > 0
              ? String(+((parseFloat(e.percent) / 100) * totalQty).toPrecision(10))
              : ''),
          // A stored time is the user's. Don't slide it when the close changes.
          date,
          dateEdited: !!date,
          kind: e.kind === 'stop' || e.kind === 'price' ? e.kind : '',
        };
      });
      const fromTps = asList(trade.tps).map(p => ({ price: String(p), percent: '', contracts: '', quantity: '', date: null, dateEdited: false, kind: '' }));
      const onlyExit = parseFloat(trade.exitPrice) > 0;
      let loadedAdditionalExits = [];
      if (fromExits.length || fromTps.length) {
        loadedAdditionalExits = [...fromExits, ...fromTps];
      } else if (onlyExit && isFuturesTrade) {
        // The futures form has a field for the price that closed the whole
        // position, so it shows there and not among the partial exits. Its time
        // is the trade's own close date.
        loadedAdditionalExits = [{ price: String(trade.exitPrice), date: null, kind: 'price' }];
      } else if (onlyExit) {
        loadedAdditionalExits = [{ price: String(trade.exitPrice), percent: '100', contracts: '', quantity: totalQty ? String(+Number(totalQty).toPrecision(10)) : '', date: parseDate(trade.exitDate), dateEdited: !!parseDate(trade.exitDate), kind: '' }];
      }
      const closeRow = [...loadedAdditionalExits].reverse().find((e) => e.kind === 'stop' || e.kind === 'price');
      loadedAdditionalExits = loadedAdditionalExits.filter((e) => e.kind !== 'stop' && e.kind !== 'price');
      setCloseKind(closeRow?.kind || '');
      setClosePrice(closeRow?.kind === 'price' ? closeRow.price : '');
      setCloseDate(closeRow?.date || null);

      // Auto-detect reached TPs from live price (use ref to avoid stale closure without re-running on every tick).
      // Only for non-closed trades — editing a historical closed trade should never overwrite its exit data
      // based on today's price.
      const currentPrice = livePricesRef.current[trade.pair] || livePricesRef.current[trade.symbol];
      const isClosed = trade.status === 'closed';
      // Crypto-only: futures exits are tracked in contracts (no live spot feed
      // for CME here), so don't auto-fill a percent the futures path ignores.
      if (currentPrice && loadedAdditionalExits.length && !isClosed && !isFuturesTrade) {
        const isLong = trade.direction === 'long';
        let remainingPct = 100 - loadedAdditionalExits.reduce((s, e) => s + (parseFloat(e.percent) || 0), 0);
        loadedAdditionalExits = loadedAdditionalExits.map((exit, i) => {
          const tp = parseFloat(exit.price);
          if (!tp || parseFloat(exit.percent) > 0) return exit; // already marked
          const reached = isLong ? currentPrice >= tp : currentPrice <= tp;
          if (!reached) return exit;
          // Auto-mark: suggest equal split of remaining
          const unexecuted = loadedAdditionalExits.filter((e, idx) => idx >= i && !parseFloat(e.percent)).length;
          const suggested = unexecuted === 1
            ? remainingPct
            : Math.min(remainingPct, Math.round(remainingPct / unexecuted));
          remainingPct -= suggested;
          return syncExitSize(exit, 'percent', String(suggested), totalQty);
        });
      }
      loadedAdditionalExits = syncPartialExitDates(
        loadedAdditionalExits,
        parseDate(trade.exitDate),
        parseDate(trade.entryDate),
      );

      setForm({
        ...defaultForm,
        ...trade,
        // A pre-existing trade without assetClass is crypto (back-compat).
        assetClass: trade.assetClass || 'crypto',
        // Stocks are sized in shares; the stored quantity IS the share count
        // (the first fill's, for a scale-in trade).
        shares: trade.assetClass === 'stocks' && storedQty ? String(+Number(storedQty).toFixed(6)) : '',
        contracts: (() => {
          if (!isFuturesTrade) return trade.contract?.contracts != null ? String(trade.contract.contracts) : '1';
          const loadedSpec = formContractSpec(trade.pair || trade.symbol || trade.contract?.symbol, trade);
          const raw = baseFill ? baseFill.quantity : trade.contract?.contracts;
          if (raw == null || raw === '') return loadedSpec?.kind === 'cfd' ? '0.1' : '1';
          if (loadedSpec?.kind === 'cfd') {
            const n = parseFloat(raw);
            return n > 0 ? String(+Number(n).toPrecision(10)) : '0.1';
          }
          return String(parseInt(raw, 10) || 1);
        })(),
        pair: trade.pair || trade.symbol || 'BTCUSDT',
        orderType: trade.orderType || 'market',
        strategy: trade.strategy || '',
        // Stored without a timeframe (it came from a broker): leave it so.
        timeframe: trade.timeframe ?? '4H',
        customTimeframe: '',
        entryPrice: baseFill ? String(baseFill.price) : (trade.entryPrice ?? ''),
        exitPrice: '',
        additionalExits: loadedAdditionalExits,
        scaleIns: fills
          ? fills.slice(1).map((e) => ({ price: String(e.price), size: String(+Number(e.quantity).toFixed(8)), date: parseDate(e.date) }))
          : [],
        planId: trade.planId || '',
        checklist: Array.isArray(trade.checklist) ? trade.checklist : [],
        stopLoss: trade.stopLoss ?? '',
        positionSize: ps || '',
        riskAmount: derivedRisk,
        leverage: trade.leverage ?? DEFAULT_LEVERAGE,
        ...costInputs(trade),
        tags: asStringList(trade.tags),
        setups: tradeSetups(trade),
        mistakes: asStringList(trade.mistakes),
        custom: customFormState(trade.custom, customFieldsRef.current),
        chartLinks: chartLinksForEditor(trade),
        entryDate: parseDate(trade.entryDate),
        // A saved session stays. An empty one is filled the same way the
        // auto-detect effect would, so that fill is part of the clean baseline.
        session: trade.session || (parseDate(trade.entryDate) ? (getSessionFromDate(trade.entryDate) || '') : ''),
        setupType: cleanContext(trade.setupType),
        exitDate: parseDate(trade.exitDate),
        exitDateEdited: !!parseDate(trade.exitDate),
        focusRating: trade.focusRating ?? 3,
        planAdherenceRating: trade.planAdherenceRating ?? 3,
        stressRating: trade.stressRating ?? 3,
        confidenceRating: trade.confidenceRating ?? 3,
      });
      setFeesAuto(false);
    } else {
      const seed = prefill && typeof prefill === 'object' ? prefill : null;
      const seededQty = parseFloat(seed?.quantity);
      setLockedQty(seededQty > 0 ? seededQty : 0);
      setManualQty(seededQty > 0 ? String(seed.quantity) : '');
      setCloseKind('');
      setClosePrice('');
      setCloseDate(null);
      // New trade: asset class and symbol come from the journal (a remembered
      // futures instrument is kept). Timeframe is the one setup preference
      // carried over. Strategy, trigger and direction start clean — the last
      // trade's Order Block + Spring must not come back together. A calculator
      // handoff may still set direction, prices, risk and a planned target.
      const last = loadLastTradeChoices(activeJournalId);
      const fresh = freshTradeChoices(last);
      const choice = defaultInstrumentChoice({
        assetClass: newTradeAssetClass,
        broker: journalRef.current?.exchange,
        last,
      });
      const entryDate = newTradeAssetClass === 'futures_cme' ? new Date() : null;
      setForm({
        ...defaultForm,
        assetClass: newTradeAssetClass,
        pair: choice.pair,
        contracts: choice.contracts,
        strategy: fresh.strategy,
        timeframe: fresh.timeframe || defaultForm.timeframe,
        trigger: fresh.trigger,
        direction: seed?.direction === 'short' || seed?.direction === 'long'
          ? seed.direction
          : defaultForm.direction,
        session: entryDate ? (getSessionFromDate(entryDate) || '') : '',
        entryDate,
        entryPrice: seed?.entryPrice || '',
        stopLoss: seed?.stopLoss || '',
        leverage: seed?.leverage || defaultForm.leverage,
        riskAmount: seed?.riskAmount || '',
        additionalExits: syncPartialExitDates(
          seed?.targetPrice
            ? [{ price: String(seed.targetPrice), percent: '', contracts: '', quantity: '', date: null, dateEdited: false, kind: '' }]
            : [],
          null,
          entryDate,
        ),
      });
      setFeesAuto(true);
    }
    setPlanOpenState(null);
    setJournalOpenState(null);
    setScaleOpenState(null);
    setSetupOpenState(null);
    setRiskOpenState(null);
    setExitsOpenState(null);
    setFieldErrors({});
    // A session loaded from the trade is the user's. Don't let the auto-detect
    // effect overwrite it and look like an edit.
    sessionManuallySet.current = !!(trade && trade.session);
    // Snapshot on the next layout, once these setStates have committed.
    armBaselineRef.current = true;
  // Reset only when the ticket opens or its trade/prefill changes. The journal
  // defaults (activeJournalId, newTradeAssetClass) are read at that moment;
  // a journal switch mid-edit must not wipe the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade, isOpen, prefill]); // allStrategies intentionally excluded — it only affects dropdown options, not form state; including it caused form resets mid-edit

  // Field definitions can arrive after the ticket opens. Fill answers that
  // were already on the trade without treating that as an edit.
  useEffect(() => {
    if (!isOpen || customTouchedRef.current) return;
    const next = customFormState(trade?.custom, customFields);
    setForm((current) => {
      const prev = current.custom || {};
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      const same = [...keys].every((key) => prev[key] === next[key]);
      if (same) return current;
      const clean = baselineRef.current == null || tradeFormFingerprint(current, {
        manualQty, closeKind, closePrice, closeDate, feesAuto,
      }) === baselineRef.current;
      if (clean) armBaselineRef.current = true;
      return { ...current, custom: next };
    });
  }, [isOpen, trade, customFields, manualQty, closeKind, closePrice, closeDate, feesAuto]);

  // Baseline is the form AFTER the open-reset commits, before the user types.
  // Captured in layout (before paint) so a fast click can't land in between.
  useLayoutEffect(() => {
    if (!isOpen || !armBaselineRef.current) return;
    armBaselineRef.current = false;
    baselineRef.current = tradeFormFingerprint(form, {
      manualQty, closeKind, closePrice, closeDate, feesAuto,
    });
  }, [isOpen, form, manualQty, closeKind, closePrice, closeDate, feesAuto]);

  const dirty = baselineRef.current != null && tradeFormFingerprint(form, {
    manualQty, closeKind, closePrice, closeDate, feesAuto,
  }) !== baselineRef.current;
  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscardOpen(true);
    else onClose();
  };

  // Auto-detect session from entry date (only if user hasn't manually selected)
  useEffect(() => {
    if (form.entryDate && !sessionManuallySet.current) {
      const detected = getSessionFromDate(form.entryDate);
      if (detected) {
        setForm((f) => (f.session === detected ? f : { ...f, session: detected }));
      }
    }
  }, [form.entryDate]);

  const updateCustom = (id, value) => {
    customTouchedRef.current = true;
    setForm((f) => ({ ...f, custom: { ...(f.custom || {}), [id]: value } }));
  };

  const update = (field, value) => {
    setForm((f) => {
      if (field === 'exitDate') {
        return {
          ...f,
          exitDate: value,
          exitDateEdited: true,
          additionalExits: syncPartialExitDates(f.additionalExits, value, f.entryDate),
        };
      }
      if (field === 'entryDate') {
        // An untouched close is the form's own default. Keep it on the entry
        // so logging an earlier trade does not leave the close at "now".
        const follow = !f.exitDateEdited && f.exitDate && value instanceof Date;
        const exitDate = follow ? new Date(value.getTime()) : f.exitDate;
        return {
          ...f,
          entryDate: value,
          exitDate,
          additionalExits: syncPartialExitDates(f.additionalExits, exitDate, value),
        };
      }
      return { ...f, [field]: value };
    });
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };
  // One toast id so a double-submit can't stack the same message four times.
  const formToast = (message) => toast.error(message, { id: 'trade-ticket' });
  const showFieldErrors = (list) => {
    const map = {};
    for (const item of list) if (!map[item.field]) map[item.field] = item.message;
    setFieldErrors(map);
    formToast(list[0].message);
    requestAnimationFrame(() => {
      const el = document.getElementById(`tt-field-${list[0].field}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.querySelector('input, textarea, button')?.focus?.();
    });
  };

  // CME futures mode (epic #32). Crypto stays the default path. contractSpec is
  // the instrument as it is listed; its value in dollars is `priced`, below.
  // A listed CFD (XAUUSD, EURUSD, NAS100, …) uses lot × point value even when
  // the journal itself is crypto. A USDT gold token stays a coin.
  const marketSpec = useMemo(() => formContractSpec(form.pair, trade), [form.pair, trade]);
  const isFutures = form.assetClass === 'futures_cme' || marketSpec?.kind === 'cfd';
  const contractSpec = isFutures ? marketSpec : null;
  const marketCategory = categoryForSymbol(form.pair);
  const isCfd = contractSpec?.kind === 'cfd';
  // Coins in dollars and shares: price move times size is the P&L.
  const quantityMath = usesQuantityMath(form);
  const contractsNum = isFutures ? parseInstrumentSize(form.contracts, contractSpec) : 0;
  // Stocks: plain cash equity — size in shares, no leverage, dollar fees.
  const isStocks = form.assetClass === 'stocks';
  const sharesNum = parseFloat(form.shares) || 0;

  // Futures total = first fill + scale-in contracts; computed from a form
  // snapshot so the exit handlers below can use it inside setForm updaters.
  const totalContractsOf = (f) => {
    const spec = f.assetClass === 'futures_cme' ? formContractSpec(f.pair, trade) : null;
    const size = (raw) => parseInstrumentSize(raw, spec);
    return size(f.contracts)
      + (f.scaleIns || []).reduce((s, a) => s + (parseFloat(a.price) > 0 ? size(a.size) : 0), 0);
  };

  // Exit edits go through here so a change that closes the whole position
  // stamps the exit date (when it is still empty). Only the TRANSITION to
  // closed counts — loading an already-closed trade never rewrites its date.
  const setExits = (mutate) => {
    setForm((f) => {
      const additionalExits = mutate(f.additionalExits, f);
      const opts = { isFutures: f.assetClass === 'futures_cme', totalContracts: totalContractsOf(f) };
      const closesNow = exitsClosedPercent(f.additionalExits, opts) < 99.95
        && exitsClosedPercent(additionalExits, opts) >= 99.95;
      const exitDate = closesNow && !f.exitDate ? new Date() : f.exitDate;
      return {
        ...f,
        exitDate,
        additionalExits: syncPartialExitDates(additionalExits, exitDate, f.entryDate),
      };
    });
  };

  const addAdditionalExit = () => {
    setExits((exits, f) => [...exits, {
      price: '', percent: '', contracts: '', quantity: '',
      date: partialExitDefaultDate(f.exitDate, f.entryDate),
      dateEdited: false,
      kind: '',
    }]);
  };

  const removeAdditionalExit = (index) => {
    setExits((exits) => exits.filter((_, i) => i !== index));
  };

  const updateAdditionalExit = (index, field, value) => {
    setExits((exits) => exits.map((e, i) => (
      i === index
        ? { ...e, [field]: value, ...(field === 'date' ? { dateEdited: true } : {}) }
        : e
    )));
  };

  // Percent and quantity describe the same slice. Typing one fills the other
  // from the current position size (first fill + scale-ins).
  const updateExitSize = (index, field, value) => {
    setExits((exits) => exits.map((e, i) => (i === index ? syncExitSize(e, field, value, totalUnits) : e)));
  };

  // Scale-in rows (fills after the first entry).
  const addScaleIn = () => setForm((f) => ({ ...f, scaleIns: [...f.scaleIns, { price: '', size: '', date: null }] }));
  const removeScaleIn = (index) => setForm((f) => ({ ...f, scaleIns: f.scaleIns.filter((_, i) => i !== index) }));
  const updateScaleIn = (index, field, value) => setForm((f) => ({
    ...f,
    scaleIns: f.scaleIns.map((a, i) => (i === index ? { ...a, [field]: value } : a)),
  }));

  // The stop that defines the trade's risk: on edit, the ORIGINAL stop (the
  // current one may be trailed to breakeven or into profit); on create, the
  // stop being typed.
  const riskStopLoss = useMemo(() => {
    if (trade) {
      const orig = initialStopLoss({ ...trade, direction: form.direction, entryPrice: form.entryPrice });
      if (orig > 0) return orig;
    }
    return parseFloat(form.stopLoss) || 0;
  }, [trade, form.direction, form.entryPrice, form.stopLoss]);

  // Auto-calculate position size from risk amount (create, or explicit risk edit)
  const autoPositionSize = useMemo(() => (
    riskSizedNotional(form.direction, form.entryPrice, riskStopLoss, form.riskAmount)
  ), [form.direction, form.entryPrice, riskStopLoss, form.riskAmount]);

  // Use the stored size (edit), the share count (stocks), or the risk-derived
  // size — in that order. This is the FIRST fill only.
  const entryNum = parseFloat(form.entryPrice);
  const effectivePositionSize = (isStocks && sharesNum > 0 && entryNum > 0)
    ? sharesNum * entryNum
    : (!isStocks && lockedQty > 0 && entryNum > 0)
      ? lockedQty * entryNum
      : autoPositionSize ?? (parseFloat(form.positionSize) || 0);

  // Calculated quantity of the first fill (units / shares).
  const calculatedQty = useMemo(() => {
    const entry = parseFloat(form.entryPrice);
    if (!effectivePositionSize || !entry) return 0;
    return effectivePositionSize / entry;
  }, [effectivePositionSize, form.entryPrice]);

  // First-fill size in the trade's own unit. Edit keeps the stored units
  // exactly (no notional/entry float round-trip).
  const baseUnits = isFutures
    ? contractsNum
    : (isStocks && sharesNum > 0) ? sharesNum
      : (!isStocks && lockedQty > 0) ? lockedQty
        : calculatedQty;

  // Scale-in aggregate: size-weighted average entry + total size. With no
  // scale-ins it is exactly the first fill, so single-entry trades are
  // computed and stored precisely as before.
  const validScaleIns = useMemo(() => asList(form.scaleIns)
    .map((a) => ({
      price: parseFloat(a.price),
      quantity: isFutures ? parseInstrumentSize(a.size, contractSpec) : (parseFloat(a.size) || 0),
      date: a.date || null,
    }))
    .filter((a) => a.price > 0 && a.quantity > 0), [form.scaleIns, isFutures, contractSpec]);
  const hasScaleIns = validScaleIns.length > 0;
  const fillsAgg = useMemo(
    () => aggregateFills([{ price: entryNum, quantity: baseUnits }, ...validScaleIns]),
    [entryNum, baseUnits, validScaleIns],
  );
  const avgEntry = hasScaleIns ? fillsAgg.price : entryNum;
  const totalUnits = hasScaleIns ? fillsAgg.quantity : baseUnits;
  const totalContracts = isFutures ? totalUnits : 0;
  const sizeUnitLabel = isCfd ? 'לוטים' : isFutures ? 'חוזים' : isStocks ? 'מניות' : 'יח׳';
  const sizeDigits = isCfd ? 4 : isFutures ? 0 : 6;
  // Exit price and close date are optional for every instrument, Vantage and
  // other CFDs included: an empty exit saves the trade as open.

  // Futures aggregate from contracts so a full close lands on exactly 100%
  // (summing per-exit rounded percents would drift, e.g. 3×33.33 = 99.99).
  const recordedExitPercent = useMemo(
    () => exitsClosedPercent(form.additionalExits, { isFutures, totalContracts }),
    [form.additionalExits, isFutures, totalContracts],
  );
  const usedExitContracts = useMemo(
    () => (form.additionalExits || []).reduce((s, e) => s + (parseFloat(e.contracts) || 0), 0),
    [form.additionalExits],
  );
  // Stop-hit / exit-price closes the slice the take-profits didn't. It is a
  // real exit for status, fees and P&L, not a planned target.
  const closePreview = useMemo(() => remainderClose({
    kind: closeKind,
    price: closePrice,
    stop: form.stopLoss,
    date: closeDate,
    usedPercent: recordedExitPercent,
    totalUnits,
    isFutures,
    usedContracts: usedExitContracts,
    totalContracts,
  }), [closeKind, closePrice, form.stopLoss, closeDate, recordedExitPercent, totalUnits, isFutures, usedExitContracts, totalContracts]);
  const additionalExitsPercent = recordedExitPercent + (closePreview ? closePreview.percent : 0);

  const toggleClose = (kind) => {
    const next = closeKind === kind ? '' : kind;
    setCloseKind(next);
    if (!next) return;
    const preview = remainderClose({
      kind: next,
      price: closePrice,
      stop: form.stopLoss,
      date: closeDate,
      usedPercent: recordedExitPercent,
      totalUnits,
      isFutures,
      usedContracts: usedExitContracts,
      totalContracts,
    });
    if (preview && recordedExitPercent + preview.percent >= 99.95 && !form.exitDate) {
      update('exitDate', closeDate || new Date());
    }
  };
  const liveExits = useMemo(() => {
    if (!closePreview) return form.additionalExits;
    return [...form.additionalExits, {
      price: String(closePreview.price),
      percent: String(closePreview.percent),
      contracts: closePreview.contracts != null ? String(closePreview.contracts) : '',
      quantity: closePreview.quantity || '',
      date: closePreview.date,
      kind: closePreview.kind,
    }];
  }, [form.additionalExits, closePreview]);

  // The contract in dollars. A pair that pays in yen, pounds or euros is turned
  // at the rate of the day it closes, and on USDJPY that is its own price. A
  // trade that is opened again keeps its rate while it closes on the same day.
  const contractDraft = useMemo(() => (contractSpec ? [{
    assetClass: 'futures_cme',
    pair: form.pair,
    direction: form.direction,
    entryPrice: avgEntry,
    exits: liveExits.map((e) => ({ price: parseFloat(e.price), percent: parseFloat(e.contracts) })),
    entryDate: form.entryDate,
    exitDate: form.exitDate,
    contract: { ...contractSpec, contracts: totalContracts },
    pnlFromExchange: trade?.pnlFromExchange,
  }] : []), [contractSpec, form.pair, form.direction, form.entryDate, form.exitDate, avgEntry, liveExits, totalContracts, trade]);
  const rateOn = useUsdRates(contractDraft);
  const priced = useMemo(() => {
    if (!contractDraft.length) return null;
    const kept = trade?.contract?.usdRate > 0 && trade.pair === form.pair ? trade : null;
    const keptDay = kept && (dayOf(kept.exitDate) || dayOf(kept.entryDate));
    return withDollarContract(contractDraft[0], (currency, day) => (
      kept?.contract.quote === currency && day === keptDay ? kept.contract.usdRate : rateOn(currency, day)
    )).contract;
  }, [contractDraft, rateOn, trade, form.pair]);
  const pointValue = isFutures ? (priced?.pointValue || 0) : 1;
  // Until a price is typed there is no rate for USDJPY, and no amount either.
  const quoteCurrency = !priced
    ? (cryptoQuantityPnl(form.pair) ? 'USD' : '')
    : priceIsRate(form.pair, priced.currency) ? 'USD' : priced.currency;
  const inDollars = !quoteCurrency || quoteCurrency === 'USD';
  const pointText = (() => {
    if (!priced || (inDollars && priced.currency !== 'USD')) return '—';
    if (!inDollars) return `${pointValue} ${quoteCurrency}`;
    return `$${priced.quote ? pointValue.toFixed(2) : pointValue}`;
  })();

  const totalNotional = isFutures
    ? (priced ? contractNotional({ entryPrice: avgEntry, contract: priced, pair: form.pair }) : 0)
    : (hasScaleIns ? fillsAgg.notional : effectivePositionSize);
  const calculatedMargin = useMemo(() => {
    const lev = isStocks ? 1 : (parseInt(form.leverage) || 1);
    if (!totalNotional) return null;
    return totalNotional / lev;
  }, [totalNotional, form.leverage, isStocks]);

  // A closed broker/exchange import often has a settled P&L but NO exit rows
  // (and no exit price), so the editor loads with zero exits. Saving it
  // untouched used to flip it to 'open' and recompute its P&L to 0. While the
  // user hasn't recorded any exit, it stays closed with its stored P&L.
  const keepsImportedClose = !!trade && isClosedTrade(trade)
    && !asList(trade.exits).length && !(parseFloat(trade.exitPrice) > 0)
    && additionalExitsPercent === 0;

  const currentStatus = useMemo(() => {
    if (keepsImportedClose) return 'closed';
    if (form.orderType === 'limit' && additionalExitsPercent === 0) return 'limit';
    if (additionalExitsPercent >= 100) return 'closed';
    if (additionalExitsPercent > 0) return 'partial';
    return 'open';
  }, [form.orderType, additionalExitsPercent, keepsImportedClose]);

  // Commission preset (journal settings) → round-trip fee estimate. Exits are
  // converted to the trade's unit so stocks can price each exit order.
  const commissionPreset = activeJournal?.commissions || null;
  const hasPreset = hasCommissionPreset(form.assetClass, commissionPreset);
  const presetFees = useMemo(() => {
    if (!hasPreset) return null;
    const exits = liveExits
      .map((e) => ({
        price: parseFloat(e.price),
        quantity: isFutures ? (parseFloat(e.contracts) || 0) : ((parseFloat(e.percent) || 0) / 100) * totalUnits,
      }))
      .filter((e) => e.price > 0 && e.quantity > 0);
    return estimateCommission({
      assetClass: form.assetClass,
      preset: commissionPreset,
      orderType: form.orderType,
      fills: [{ price: entryNum, quantity: baseUnits }, ...validScaleIns],
      exits,
    });
  }, [hasPreset, commissionPreset, form.assetClass, form.orderType, liveExits, isFutures,
      totalUnits, entryNum, baseUnits, validScaleIns]);
  const feesFromPreset = feesAuto && presetFees != null;

  // P&L from the prices, before the costs.
  const calc = useMemo(() => {
    const entry = avgEntry;

    // Futures: dollar P&L = points × pointValue × contracts, summed exactly
    // from per-exit contract counts. Percent is on notional (no leverage).
    if (isFutures) {
      const futExits = liveExits
        .filter(e => parseFloat(e.price) > 0 && parseFloat(e.contracts) > 0)
        .map(e => ({ price: parseFloat(e.price), contracts: parseFloat(e.contracts) }));
      if (!entry || !pointValue || !totalContracts || !futExits.length) return null;
      // What the broker paid is what gets saved, so it is what the preview shows.
      const pnl = typeof form.pnlFromExchange === 'number'
        ? form.pnlFromExchange
        : calculateFuturesContractsPnL(form.direction, entry, futExits, pointValue);
      const notional = calculateFuturesNotional(entry, pointValue, totalContracts);
      const pnlPercent = notional ? (pnl / notional) * 100 : 0;
      const weightedExit = calculateWeightedExitPrice(futExits.map(e => ({ price: e.price, percent: e.contracts })));
      const rrRatio = calculateRR(entry, weightedExit, riskStopLoss);
      return { pnl, pnlPercent, rrRatio };
    }

    const allExits = liveExits
      .filter(e => parseFloat(e.price) > 0 && parseFloat(e.percent) > 0)
      .map(e => ({ price: parseFloat(e.price), percent: parseFloat(e.percent) }));

    if (!totalUnits) return null;
    if (!allExits.length) return null;
    // Forex, gold CFDs and indices are not a USDT coin. Without a lot spec
    // there is no honest dollar P&L — don't multiply the price gap by size.
    if (!quantityMath) return null;

    // For exchange-imported trades, trust the exchange-reported P&L (quantity may be in contracts, not base asset)
    const isImported = form.pnlFromExchange != null;
    const pnl = isImported
      ? form.pnlFromExchange
      : calculatePartialPnL(form.direction, entry, allExits, totalUnits);
    const pnlPercent = isImported
      ? (typeof form.pnlPercent === 'number' ? form.pnlPercent : calculatePnLPercent(pnl, entry, totalUnits, form.leverage))
      : calculatePnLPercent(pnl, entry, totalUnits, isStocks ? 1 : form.leverage);
    const weightedExit = calculateWeightedExitPrice(allExits);
    // R against the original stop (see riskStopLoss), like computeTradeFields.
    const rrRatio = calculateRR(entry, weightedExit, riskStopLoss);

    return { pnl, pnlPercent, rrRatio };
  }, [form.direction, quantityMath, avgEntry, liveExits, riskStopLoss, totalUnits,
      form.leverage, form.pnlFromExchange, form.pnlPercent, isFutures, pointValue, totalContracts, isStocks]);

  // An instrument our list does not have (a future from Interactive Brokers) still shows,
  // and can be chosen again, in the trade that came with it.
  const ownPair = trade?.pair || trade?.symbol || '';
  const instrumentOptions = useMemo(() => {
    const listed = instrumentMenuOptions();
    if (!formContractSpec(ownPair, trade) || getContractSpec(ownPair)) return listed;
    return [{ header: 'מהברוקר' }, { value: ownPair, label: ownPair, dir: 'ltr' }, ...listed];
  }, [ownPair, trade]);

  // Trading plans: the active ones, plus the plan this trade is already
  // linked to even if it was deactivated since.
  const selectedPlan = useMemo(() => (plans || []).find((p) => p.id === form.planId) || null, [plans, form.planId]);
  const planOptions = useMemo(() => {
    const opts = (plans || [])
      .filter((p) => p.isActive || p.id === form.planId)
      .map((p) => ({ value: p.id, label: p.name || 'תוכנית ללא שם' }));
    // A linked plan that was deleted since still shows (with its stored name).
    if (form.planId && !selectedPlan) opts.push({ value: form.planId, label: trade?.planName || 'תוכנית שנמחקה' });
    return opts;
  }, [plans, form.planId, selectedPlan, trade?.planName]);
  const checklistRows = useMemo(
    () => (form.planId ? buildChecklistRows(selectedPlan?.checklist, form.checklist) : []),
    [form.planId, selectedPlan, form.checklist],
  );
  const adherencePct = checklistAdherence(checklistRows);
  const toggleChecklistItem = (item) => {
    update('checklist', checklistRows.map((r) => (r.item === item ? { ...r, done: !r.done } : r)));
  };

  // SL→BE: open/partial existing trades with a real initial stop. The
  // original stop (originalStopLoss, or the stored stop on legacy trades) is
  // what handleSubmit preserves, so R stays measured from it.
  const showBreakeven = !!trade && (currentStatus === 'open' || currentStatus === 'partial')
    && avgEntry > 0
    && canMoveStopToBreakeven({
      direction: form.direction,
      entryPrice: avgEntry,
      stopLoss: form.stopLoss,
      originalStopLoss: parseFloat(trade.originalStopLoss) > 0 ? trade.originalStopLoss : trade.stopLoss,
    });

  // ── Summary rail (display only — handleSubmit computes what is saved) ──
  // Risk in dollars: the typed risk, else what the size loses at the
  // original stop. Futures have no risk input, so theirs is always the stop
  // risk (points × point value × contracts).
  // A stop on the wrong side does not define risk. Sizing and R from
  // |entry − stop| would show a real-looking position and a positive R.
  const stopDefinesRisk = isStopOnRiskSide(form.direction, avgEntry, riskStopLoss);
  const stopRisk = stopDefinesRisk
    ? riskToStop({ entry: avgEntry, stop: riskStopLoss, units: totalUnits, pointValue })
    : 0;
  const typedRisk = parseFloat(form.riskAmount) || 0;
  const riskDollars = !isFutures && typedRisk > 0 ? typedRisk : stopRisk;
  const riskInfo = useMemo(
    () => riskBudgetCheck(inDollars ? riskDollars : 0, riskSettings || {}),
    [inDollars, riskDollars, riskSettings],
  );
  const stopDistance = stopDefinesRisk ? stopDistancePct(avgEntry, riskStopLoss) : null;
  const wrongStopMessage = !stopDefinesRisk && (parseFloat(form.stopLoss) || 0) > 0 && avgEntry > 0
    ? (form.direction === 'short'
      ? 'סטופ לוס חייב להיות מעל מחיר הכניסה בשורט'
      : 'סטופ לוס חייב להיות מתחת למחיר הכניסה בלונג')
    : null;

  // Planned R:R — every target with a price; futures weights are contracts,
  // turned into % of the position. No plan when the stop isn't on the risk side.
  const planned = useMemo(() => plannedRewardRisk({
    direction: form.direction,
    entry: avgEntry,
    stop: stopDefinesRisk ? riskStopLoss : 0,
    targets: form.additionalExits.map((e) => ({
      price: e.price,
      weight: isFutures
        ? (totalContracts > 0 ? ((parseFloat(e.contracts) || 0) / totalContracts) * 100 : 0)
        : parseFloat(e.percent) || 0,
    })),
  }), [form.direction, avgEntry, riskStopLoss, stopDefinesRisk, form.additionalExits, isFutures, totalContracts]);

  // Realized result: the live calc, or — for a closed import with no exit
  // rows — the P&L its broker settled.
  const result = calc || (keepsImportedClose
    ? {
      pnl: typeof trade.pnlFromExchange === 'number' ? trade.pnlFromExchange : null,
      pnlPercent: Number(trade.pnlPercent) || 0,
      rrRatio: Number(trade.rrRatio) || 0,
    }
    : null);
  const grossPnl = result?.pnl ?? null;
  // The broker's net is in dollars. Next to a P&L in another currency (there is
  // no exchange rate), or in none (no lot spec), it would turn into a made-up commission.
  const takesBrokerNet = inDollars && (grossPnl != null || (isFutures ? !!contractSpec : quantityMath));
  const typedCosts = {
    commission: form.commission,
    presetCommission: feesFromPreset ? presetFees : null,
    swap: form.swap,
    swapCredit: form.swapCredit,
    brokerNet: takesBrokerNet ? form.brokerNet : '',
  };
  const costs = formCosts({ ...typedCosts, gross: grossPnl });
  const shown = result && {
    ...result,
    netPnl: grossPnl == null ? safePnl(trade) : calculateNetPnL(grossPnl, costs.total),
  };
  // Net R and net % — the same definition as the journal table (after fees).
  // Gross price R used to sit next to a net P&L and disagree with "R ממוצע".
  const resultLev = (isFutures || isStocks) ? 1 : (parseInt(form.leverage, 10) || 1);
  const shownNetPercent = shown && totalNotional > 0
    ? (shown.netPnl / totalNotional) * 100 * resultLev
    : (shown?.pnlPercent ?? 0);
  // Same number as the journal list: net P&L over the account when a balance
  // is set, otherwise the position return computed above.
  const shownReturn = shown
    ? tradeShownPercent({ netPnl: shown.netPnl, contract: { currency: quoteCurrency } }, accountBalance, { strictAccount })
    : null;
  const resultPercent = shownReturn?.onAccount ? shownReturn.percent : shownNetPercent;
  const realizedNetR = shown && stopRisk > 0 ? shown.netPnl / stopRisk : null;

  // Collapsible sections. Plan: open while there is a plan to pick or one
  // is linked. Journal: closed on a new trade, open on edit when anything in
  // it was filled. Scale-ins: open once there are rows.
  const planOpen = planOpenState ?? (isFutures ? !!form.planId : (!!form.planId || planOptions.length > 0));
  const setupHasContent = !!(form.strategy?.trim() || form.trigger?.trim() || form.setups?.length || form.session || form.orderType === 'limit' || form.setupType);
  const setupOpen = setupOpenState ?? (!!trade && setupHasContent);
  const setupSummary = [
    form.orderType === 'limit' ? 'Limit' : null,
    form.strategy?.trim() || null,
    form.trigger?.trim() || null,
    form.setupType || null,
    form.session || null,
  ].filter(Boolean).join(' · ');
  const riskHasContent = (parseFloat(form.stopLoss) > 0) || form.scaleIns.length > 0;
  const riskOpen = riskOpenState ?? (!!trade && riskHasContent);
  const exitsOpen = exitsOpenState ?? (form.additionalExits.length > 0 || closeKind === 'stop');
  const filledChartLinks = asList(form.chartLinks).map((link) => String(link || '').trim()).filter(Boolean).length;
  const customFilled = customFields.some((field) => String(form.custom?.[field.id] || '').trim());
  const journalHasContent = !!(form.entryReason?.trim() || form.notes?.trim() || form.tags?.length || form.mistakes?.length
    || filledChartLinks || customFilled || MENTAL_RATINGS.some((r) => form[r.key] !== 3));
  const journalOpen = journalOpenState ?? (!!trade && journalHasContent);
  const scaleOpen = scaleOpenState ?? form.scaleIns.length > 0;

  const statusCfg = {
    limit: { label: 'ממתין לכניסה', dot: 'bg-text-muted' },
    open: { label: 'פתוחה', dot: 'bg-accent-primary animate-pulse' },
    partial: { label: `${additionalExitsPercent.toFixed(0)}% נסגר`, dot: 'bg-accent-primary' },
    closed: { label: 'סגורה', dot: shown ? (shown.netPnl > 0 ? 'bg-profit' : shown.netPnl < 0 ? 'bg-loss' : 'bg-breakeven') : 'bg-text-muted' },
  }[currentStatus];

  const riskTone = riskInfo?.severity === 'critical' ? 'text-loss' : riskInfo?.severity === 'warning' ? 'text-breakeven' : 'text-text-primary';

  // Enter saves. Textareas keep the newline. A custom add-field that already
  // consumed Enter (strategy / tag / timeframe) and an open date picker do
  // not. The instrument menu swallows Enter in the capture phase while it
  // is open. Ctrl/Cmd+Enter still saves from anywhere except IME composition.
  const handleFormKeyDown = (e) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey || e.altKey) return;
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      submitRef.current?.click();
      return;
    }
    const t = e.target;
    if (!t || t.tagName === 'TEXTAREA' || e.defaultPrevented) return;
    if (document.querySelector('[data-popover], .react-datepicker')) return;
    if (t.tagName === 'INPUT' && !['checkbox', 'radio', 'submit', 'button', 'file'].includes(t.type)) {
      e.preventDefault();
      submitRef.current?.click();
    }
  };

  const setQuickExit = (value) => {
    setClosePrice(value);
    const n = parseFloat(value);
    if (n > 0) {
      setCloseKind('price');
      setForm((f) => {
        if (f.exitDate) return f;
        const exitDate = new Date();
        return {
          ...f,
          exitDate,
          additionalExits: syncPartialExitDates(f.additionalExits, exitDate, f.entryDate),
        };
      });
    } else if (closeKind === 'price') {
      setCloseKind('');
      // Typing the exit filled the close date. Clearing it again means the
      // trade is still running, so drop that date too or save would refuse
      // a close date without an exit price.
      setForm(dropAutoCloseDate);
    }
    setFieldErrors((prev) => (prev.exitPrice || prev.exitDate ? { ...prev, exitPrice: undefined, exitDate: undefined } : prev));
  };

  const selectInstrument = (sym) => {
    const next = formContractSpec(sym, trade);
    setForm((f) => {
      const prev = formContractSpec(f.pair, trade);
      let contracts = f.contracts;
      if (prev?.kind === 'cfd' && next?.kind !== 'cfd') {
        contracts = String(Math.max(1, Math.round(parseFloat(contracts) || 1)));
      }
      return { ...f, pair: next?.symbol || sym, contracts };
    });
    setFieldErrors((prev) => (prev.pair ? { ...prev, pair: undefined } : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // firstEntry = the first fill (the entry field); entryPrice = what gets
    // stored — the size-weighted average once there are scale-ins.
    const firstEntry = parseFloat(form.entryPrice);
    const entryPrice = hasScaleIns ? avgEntry : firstEntry;
    const sl = parseFloat(form.stopLoss);
    // Futures are sized in contracts; the notional (price × pointValue ×
    // contracts) plays the role of position size. Crypto keeps risk/size.
    // Both cover every fill.
    const ps = totalNotional;

    // Every problem is collected, highlighted, and announced once. A second
    // submit used to stack the same toast (up to four copies).
    const problems = [];
    const problem = (field, message) => {
      if (!problems.some((p) => p.field === field)) problems.push({ field, message });
    };
    const priceMsg = entryPriceProblem(form.entryPrice);
    if (priceMsg) problem('entryPrice', priceMsg);
    if (!isFutures && !(effectivePositionSize > 0) && hasScaleIns) {
      problem('positionSize', 'נא להזין את גודל הכניסה הראשונה לפני הוספה לפוזיציה');
    }
    // Scale-in rows: a half-filled row would silently drop out of the
    // average, and a fill can't happen before the entry or in the future.
    const halfFilled = form.scaleIns.some((a) => (parseFloat(a.price) > 0) !== (parseFloat(a.size) > 0));
    if (halfFilled) problem('scaleIns', 'בהוספה לפוזיציה יש למלא מחיר וגודל בכל שורה');
    if (isFutures && !isCfd && form.scaleIns.some((a) => parseFloat(a.size) > 0 && !Number.isInteger(parseFloat(a.size)))) {
      problem('scaleIns', 'בחוזים עתידיים ההוספה לפוזיציה היא במספר חוזים שלם');
    }
    const firstFillDate = parseDate(form.entryDate);
    const nowForDates = new Date();
    for (const a of validScaleIns) {
      const d = parseDate(a.date);
      if (d && isAfterMinute(d, nowForDates)) {
        problem('scaleIns', 'תאריך ההוספה לפוזיציה לא יכול להיות בעתיד');
        break;
      }
      if (d && firstFillDate && !isOnOrAfterMinute(firstFillDate, d)) {
        problem('scaleIns', 'תאריך ההוספה לפוזיציה לא יכול להיות לפני הכניסה');
        break;
      }
    }
    if (isFutures) {
      if (!contractSpec) problem('pair', 'נא לבחור מכשיר');
      if (!contractsNum || contractsNum <= 0) problem('contracts', isCfd ? 'נא להזין מספר לוטים' : 'נא להזין מספר חוזים');
    } else if (!ps || ps <= 0) {
      problem(isStocks ? 'shares' : 'positionSize', isStocks ? 'נא להזין מספר מניות או סכום סיכון' : 'נא להזין סיכון או כמות');
    }

    // SL validation based on direction. On an EXISTING trade a stop at/through
    // entry is legitimate — it was trailed to breakeven or into profit (the
    // dashboard SL editor does exactly that). It is allowed when the original
    // stop is on the risk side, or when the stored stop is simply unchanged
    // (legacy trades trailed before originalStopLoss existed). New trades
    // still validate the stop they are opened with.
    const storedStop = parseFloat(trade?.stopLoss) || 0;
    const isTrailedStop = !!trade && (
      initialStopLoss({ ...trade, direction: form.direction, entryPrice }) > 0
      || (sl > 0 && sl === storedStop)
    );
    if (sl && entryPrice && !isTrailedStop) {
      if (form.direction === 'long' && sl >= entryPrice) {
        problem('stopLoss', 'סטופ לוס חייב להיות מתחת למחיר הכניסה בלונג');
      }
      if (form.direction === 'short' && sl <= entryPrice) {
        problem('stopLoss', 'סטופ לוס חייב להיות מעל מחיר הכניסה בשורט');
      }
    }

    // Build exits array from additional exits (validate before setSaving).
    // Futures exits carry an exact contract count AND a derived percent (so
    // status/weighted-price code that reads `percent` keeps working); crypto
    // exits carry just a percent.
    if (closeKind === 'stop' && !(sl > 0)) {
      problem('stopLoss', 'כדי לרשום פגיעת סטופ צריך מחיר סטופ');
    } else if (closeKind === 'price' && !(parseFloat(closePrice) > 0)) {
      problem('exits', 'נא להזין מחיר יציאה');
    }

    let validAdditional;
    if (isFutures) {
      validAdditional = liveExits
        .map((e) => storedExit(e, { isFutures: true, totalContracts }))
        .filter(Boolean);
      const sumContracts = validAdditional.reduce((s, e) => s + e.contracts, 0);
      if (sumContracts > totalContracts + 1e-8) {
        problem('exits', isCfd ? 'סך הלוטים ביציאות חורג מגודל העסקה' : 'סך החוזים ביציאות חורג ממספר החוזים בעסקה');
      }
    } else {
      validAdditional = liveExits
        .map((e) => storedExit(e))
        .filter(Boolean);
      const additionalPercent = validAdditional.reduce((s, e) => s + e.percent, 0);
      // Small tolerance: exchange-synced Multi-TP slices are rounded to two
      // decimals, so a legitimate full close can sum to 100.01 — blocking on
      // a strict >100 made those trades impossible to save after editing.
      if (additionalPercent > 100.05) {
        problem('exits', 'סך אחוזי היציאות חורג מ-100%');
      }
    }

    // Future-date guard — prevents the equity curve and drawdown stats from
    // including events that haven't happened yet. Compared by minute: an exit
    // in the same minute as the entry is a valid close (equal is allowed).
    const now = new Date();
    const entryD = parseDate(form.entryDate);
    const exitD = parseDate(form.exitDate);
    if (entryD && isAfterMinute(entryD, now)) problem('entryDate', 'תאריך הכניסה לא יכול להיות בעתיד');
    if (exitD && isAfterMinute(exitD, now)) problem('exitDate', 'תאריך היציאה לא יכול להיות בעתיד');
    if (entryD && exitD && !isOnOrAfterMinute(entryD, exitD)) {
      problem('exitDate', 'תאריך היציאה לא יכול להיות לפני תאריך הכניסה');
    }
    for (const row of [...form.additionalExits, { date: closeDate }]) {
      const d = parseDate(row.date);
      if (!d) continue;
      if (isAfterMinute(d, now)) {
        problem('exits', 'תאריך היציאה לא יכול להיות בעתיד');
        break;
      }
      if (entryD && !isOnOrAfterMinute(entryD, d)) {
        problem('exits', 'תאריך היציאה לא יכול להיות לפני תאריך הכניסה');
        break;
      }
    }
    // A close date with no exit price used to save and leave the trade open.
    const closeDateError = closeDateWithoutExitPrice({
      exitDate: exitD,
      pricedExit: validAdditional.some((row) => row.price > 0),
      keepsImportedClose,
    });
    if (closeDateError) {
      problem('exitDate', closeDateError);
      problem('exits', closeDateError);
    }
    // Without an exit there is no gross P&L to take the net from, and the
    // typed net would be dropped in silence.
    if (typedNumber(typedCosts.brokerNet) != null && grossPnl == null) {
      problem('brokerNet', 'כדי לחשב את העמלה מהנטו צריך מחיר יציאה');
    }
    const savedLinks = chartLinksToSave(trade, form.chartLinks);
    if (!savedLinks.ok) {
      problem('chartLinks', savedLinks.error);
      setJournalOpenState(true);
    }
    if (problems.length) {
      if (problems.some((p) => p.field === 'scaleIns' || p.field === 'stopLoss')) setRiskOpenState(true);
      if (problems.some((p) => p.field === 'exits')) setExitsOpenState(true);
      showFieldErrors(problems);
      return;
    }
    setFieldErrors({});

    setSaving(true);
    try {
      const finalPair = form.pair;
      const finalStrategy = form.strategy;
      const finalTimeframe = form.timeframe;
      const finalTrigger = form.trigger;
      // Futures: quantity is the contract count (satisfies the >0 rule and is
      // the meaningful unit); leverage is fixed at 1 (margin is exchange-set).
      const quantity = isFutures
        ? totalContracts
        : hasScaleIns
          ? totalUnits
          // Edit keeps the stored units exactly (no ps/entry float round-trip).
          : (!isStocks && lockedQty > 0) ? lockedQty : ps / entryPrice;
      // Every fill, first one included, so the editor can restore them. Only
      // written for scale-in trades; cleared when the scale-ins are removed.
      const entryFills = hasScaleIns
        ? [
          { price: firstEntry, quantity: baseUnits, date: form.entryDate || new Date() },
          ...validScaleIns.map((a) => ({ price: a.price, quantity: a.quantity, date: parseDate(a.date) || null })),
        ]
        : null;
      // Match ImportTrades' clamp range (1–200x) so manual entry can't produce
      // out-of-range values that break downstream stats.
      const leverage = (isFutures || isStocks) ? 1 : Math.min(200, Math.max(1, parseInt(form.leverage) || 1));

      const allExits = validAdditional;
      // An untouched closed import keeps status 'closed' (and no exit price) so
      // computeTradeFields keeps using its settled pnlFromExchange.
      const keepClosed = keepsImportedClose && !allExits.length;
      const exitPrice = keepClosed ? 0 : calculateWeightedExitPrice(allExits);
      // Closed when the whole position is out. For futures compare contracts
      // (exact); for crypto compare the percent sum — with a small rounding
      // tolerance (33.33×3 = 99.99 is a FULL close, and treating it as
      // 'partial' silently dropped the trade from the analytics).
      const fullyClosed = isFutures
        ? allExits.reduce((s, e) => s + e.contracts, 0) >= totalContracts - 1e-8
        : allExits.reduce((s, e) => s + e.percent, 0) >= 99.95;
      const status = keepClosed ? 'closed' : !allExits.length ? 'open' : fullyClosed ? 'closed' : 'partial';

      // Planned targets (no exit recorded yet): price set but no %/contracts.
      const tpsOnly = form.additionalExits
        .filter(e => parseFloat(e.price) > 0 && !(isFutures ? parseFloat(e.contracts) : parseFloat(e.percent)))
        .map(e => parseFloat(e.price));

      const customProblem = customFieldsReady ? customSaveProblem(form.custom, customFields) : '';
      if (customProblem) {
        formToast(customProblem);
        setJournalOpenState(true);
        return;
      }

      const data = {
        pair: finalPair,
        direction: form.direction,
        orderType: form.orderType || 'market',
        marketType: isStocks ? 'spot' : 'futures',
        strategy: finalStrategy,
        timeframe: finalTimeframe,
        trigger: finalTrigger,
        status,
        entryPrice,
        exitPrice,
        tps: tpsOnly,
        exits: allExits.length ? allExits : null,
        stopLoss: sl || 0,
        // The first-recorded stop. Set once on create and preserved on every
        // edit, so the UI can show "New Stop" while keeping the original.
        originalStopLoss: trade
          ? (parseFloat(trade.originalStopLoss) > 0
            ? parseFloat(trade.originalStopLoss)
            : (parseFloat(trade.stopLoss) || sl || 0))
          : (sl || 0),
        // The target the broker had on record. A manual trade keeps its targets
        // with the exits.
        takeProfit: trade?.pnlFromExchange != null && parseFloat(trade.takeProfit) > 0 ? trade.takeProfit : 0,
        quantity,
        positionSize: ps,
        riskAmount: parseFloat(form.riskAmount) || 0,
        leverage,
        ...(entryFills ? { entries: entryFills } : (trade?.entries ? { entries: null } : {})),
        // Trading-plan link + checklist snapshot ([{ item, done }] — the item
        // text is kept so the record survives later plan edits) and the
        // share of items ticked. Only written once a plan is involved.
        ...(form.planId || trade?.planId ? {
          planId: form.planId || null,
          planName: form.planId ? (selectedPlan?.name || trade?.planName || '') : null,
          checklist: form.planId ? checklistRows : null,
          checklistAdherence: form.planId ? adherencePct : null,
        } : {}),
        tags: asStringList(form.tags),
        // The form no longer edits setups. An older trade keeps the list it
        // already stored. A new trade stores an empty list; readers use
        // `trigger` when that list is empty.
        setups: trade ? tradeSetups(trade) : [],
        ...(customFieldsReady && (customFields.length || tradeHasCustom(trade))
          ? { custom: customPayload(form.custom, customFields) }
          : {}),
        entryDate: form.entryDate || new Date(),
        exitDate: form.exitDate || null,
        entryReason: form.entryReason,
        notes: form.notes,
        emotionBefore: form.emotionBefore,
        emotionAfter: form.emotionAfter,
        mistakes: asStringList(form.mistakes),
        session: form.session || '',
        ...setupTypeToSave(form, trade),
        ...savedLinks.fields,
        // Preserve original source — don't overwrite exchange trades with 'manual'
        source: trade?.source || 'manual',
        focusRating: form.focusRating,
        planAdherenceRating: form.planAdherenceRating,
        stressRating: form.stressRating,
        confidenceRating: form.confidenceRating,
        // Asset class + contract spec (CME futures). Crypto trades carry
        // assetClass:'crypto' and no contract block.
        assetClass: form.assetClass,
        ...(isFutures && contractSpec ? {
          contract: {
            symbol: contractSpec.symbol,
            pointValue: priced.pointValue,
            tickSize: contractSpec.tickSize,
            contracts: totalContracts,
            ...(contractSpec.kind ? { kind: contractSpec.kind } : {}),
            ...(priced.currency ? { currency: priced.currency } : {}),
            ...(priced.quote ? { quote: priced.quote, usdRate: priced.usdRate } : {}),
          },
        } : {}),
        // Preserve exchange-specific fields so PnL stays accurate after editing
        ...(trade?.pnlFromExchange != null ? { pnlFromExchange: trade.pnlFromExchange } : {}),
        ...(trade?.externalId ? { externalId: trade.externalId } : {}),
      };
      // Costs last: a net typed from the broker is measured against the very
      // P&L that is stored, so the stored net is that number.
      const storedGross = status === 'open' ? null : computeTradeFields(data).pnl;
      Object.assign(data, costsToSave(formCosts({ ...typedCosts, gross: storedGross }), trade));
      const saved = await onSave(data);
      // A handler that reports its own failure (or a demo refusal) returns
      // false. Anything else — including undefined — saved.
      if (saved === false) return;
      // Remember timeframe and the futures instrument only. Strategy, trigger
      // and direction are chosen per trade.
      if (!trade) {
        saveLastTradeChoices(activeJournalId, {
          strategy: '',
          timeframe: finalTimeframe || '',
          trigger: '',
          instrument: isFutures ? (contractSpec?.symbol || finalPair || '') : '',
          direction: '',
          broker: activeJournal?.exchange || '',
        });
      }
      onClose();
    } catch (err) {
      console.error('Save failed:', err);
      const msg = err.code === 'permission-denied' ? 'אין הרשאה לשמור' : 'שגיאה בשמירת העסקה. נסה שוב';
      formToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const pnlColor = (val) => (val > 0 ? 'text-profit' : val < 0 ? 'text-loss' : 'text-breakeven');
  const showSigned = (v) => formatQuoteAmount(v, quoteCurrency, { signed: true }) || formatCurrency(v);
  const showPlain = (v, max = 2) => formatQuoteAmount(v, quoteCurrency, { digits: max }) || fmtUsd(v, max);
  const textareaClass = 'w-full min-w-0 h-24 bg-bg-tertiary border border-border-primary rounded-xl px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-primary transition-colors text-right resize-none placeholder:text-text-muted/60';
  const isLong = form.direction === 'long';
  // Futures exits are recorded in contracts; crypto / stocks in percent.
  const exitField = isFutures ? 'contracts' : 'percent';
  // Rows with a target price but nothing recorded as executed, while nothing
  // has been closed yet — the case where users expect "save" to close it.
  const plannedOnlyTargets = !closeKind && recordedExitPercent <= 0
    && form.additionalExits.some((e) => parseFloat(e.price) > 0 && !(parseFloat(e[exitField]) > 0));

  // From the prices to the net, in the order of a broker's statement: gross,
  // commission, swap, net. The commission is typed, or comes from the journal
  // preset (the calculator button brings it back), or is what is missing up to
  // the net the broker shows. None of the inputs has a `min`: a number copied
  // from the broker may carry its minus.
  const amountUnit = inDollars ? '$' : quoteCurrency;
  const netTyped = typedNumber(typedCosts.brokerNet) != null;
  // An exit price answers the error, wherever it was typed.
  const netError = costs.fromNet ? undefined : fieldErrors.brokerNet;
  const costsNote = (() => {
    if (!inDollars) return { text: `אין כרגע שער ל-${amountUnit}, ולכן הסכומים כאן ב-${amountUnit}. הם יהפכו לדולר לבד כשיהיה שער.` };
    if (!takesBrokerNet) return { text: 'לנכס הזה אין חישוב רווח, ולכן הברוטו והנטו ריקים.' };
    if (netTyped && !costs.fromNet && !netError) return { text: 'חסר מחיר יציאה. אחרי שתמלא אותו, העמלה תחושב מהנטו.', warn: true };
    if (costs.fromNet && costs.commission < 0) {
      return {
        text: grossPnl < 0 && costs.brokerNet > 0
          ? <>העסקה בהפסד. אם גם הנטו בהפסד, כתוב אותו עם מינוס: <bdi dir="ltr">-{form.brokerNet}</bdi></>
          : 'הנטו גבוה מהברוטו. בדוק את מחיר היציאה והגודל, או הוסף סוואפ וסמן זיכוי.',
        warn: true,
      };
    }
    if (costs.fromNet) return { text: 'העמלה חושבה לבד: זה ההפרש בין הברוטו לנטו, אחרי הסוואפ.' };
    return { text: 'אפשר להקליד עמלה, או את הנטו שהברוקר מראה, ואז העמלה מחושבת לבד.' };
  })();
  const costsBlock = (
    <div className="mt-3" data-testid="trade-costs">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label={`ברוטו (${amountUnit})`}>
          <div className={readoutClass} dir="ltr" data-testid="trade-gross">{grossPnl == null ? '—' : showSigned(grossPnl)}</div>
        </Field>
        <Field label="עמלה · Commission" htmlFor="tt-fees"
          aside={costs.fromNet
            ? <span className="text-[10px] font-semibold text-accent-primary shrink-0">לפי הנטו</span>
            : feesFromPreset
              ? <span className="text-[10px] font-semibold text-accent-primary shrink-0">פריסט</span>
              : (hasPreset && presetFees != null) ? (
                <button type="button" onClick={() => setFeesAuto(true)}
                  title={`חישוב לפי פריסט העמלות ביומן ($${presetFees})`} aria-label="חישוב לפי פריסט העמלות"
                  className="p-0.5 rounded text-text-muted hover:text-accent-primary transition-colors cursor-pointer shrink-0">
                  <Calculator className="w-3.5 h-3.5" />
                </button>
              ) : null}>
          <input id="tt-fees" type="number" step="any" dir="ltr"
            value={costs.fromNet ? String(costs.commission) : feesFromPreset ? String(presetFees) : form.commission}
            onChange={(e) => { setFeesAuto(false); update('commission', e.target.value); update('brokerNet', ''); }}
            className={numInputClass} placeholder="0.00" inputMode="decimal"
            title={feesFromPreset && !costs.fromNet ? 'מחושב לפי פריסט העמלות של היומן, הקלדה תעבור למצב ידני' : undefined} />
        </Field>
        <Field label={form.assetClass === 'crypto' && !isFutures ? 'סוואפ / מימון' : 'סוואפ · Swap'} htmlFor="tt-swap">
          <input id="tt-swap" type="number" step="any" dir="ltr" value={form.swap}
            onChange={(e) => update('swap', e.target.value)}
            className={numInputClass} placeholder="0.00" inputMode="decimal" />
          {typedNumber(form.swap) ? (
            <div className="mt-1.5">
              <Segmented size="sm" ariaLabel="כיוון הסוואפ" value={form.swapCredit}
                onChange={(credit) => update('swapCredit', credit)} options={[
                  { value: false, label: <span className="font-sans">חיוב</span> },
                  { value: true, label: <span className="font-sans">זיכוי</span> },
                ]} />
            </div>
          ) : null}
        </Field>
        <Field label={`נטו מהברוקר (${amountUnit})`} htmlFor={takesBrokerNet ? 'tt-net' : undefined}
          anchor="tt-field-brokerNet" error={netError}
          aside={!takesBrokerNet ? null : netTyped ? (
            <button type="button" onClick={() => update('brokerNet', '')}
              className="text-[10px] font-semibold text-accent-primary shrink-0 cursor-pointer">
              לפי העמלה
            </button>
          ) : <span className="text-[10px] font-semibold text-text-muted shrink-0">אוטומטי</span>}>
          {takesBrokerNet ? (
            <input id="tt-net" type="number" step="any" dir="ltr" value={form.brokerNet}
              onChange={(e) => update('brokerNet', e.target.value)}
              aria-invalid={netError ? true : undefined}
              className={`${numInputClass} ${netError ? 'border-loss' : ''}`}
              placeholder={shown ? shown.netPnl.toFixed(2) : '0.00'} />
          ) : (
            <div className={readoutClass} dir="ltr">{shown ? showSigned(shown.netPnl) : '—'}</div>
          )}
        </Field>
      </div>
      {priced?.quote && grossPnl != null && (
        <p className="mt-2 text-[11px] leading-relaxed text-text-secondary" data-testid="trade-rate">
          הרווח ב-{priced.quote} הומר לדולר לפי השער בסגירה: <bdi dir="ltr" className="num-mono whitespace-nowrap">{rateText(priced)}</bdi>
        </p>
      )}
      <p aria-live="polite" className={`mt-2 text-[11px] leading-relaxed ${costsNote.warn ? 'text-breakeven' : 'text-text-muted'}`}>
        {costsNote.text}
      </p>
      <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-border-primary bg-bg-tertiary px-3 h-11" aria-live="polite">
        <span className="text-[11px] text-text-muted">P&L נטו</span>
        <span className="flex items-baseline gap-3">
          {realizedNetR != null && (
            <span className={`num-mono text-xs font-semibold ${shown ? pnlColor(shown.netPnl) : 'text-text-muted'}`} dir="ltr">{fmtR(realizedNetR)}</span>
          )}
          <span className={`num-mono text-base font-bold ${shown ? pnlColor(shown.netPnl) : 'text-text-muted'}`} dir="ltr" data-testid="trade-net">
            {shown ? showSigned(shown.netPnl) : '—'}
          </span>
        </span>
      </div>
    </div>
  );

  // Size inputs per asset class (two cells of the entry grid).
  const sizeFields = isFutures ? (
    <>
      <Field label={isCfd ? (hasScaleIns ? 'לוטים · כניסה 1' : 'לוטים') : (hasScaleIns ? 'חוזים · כניסה 1' : 'מספר חוזים')} anchor="tt-field-contracts" error={fieldErrors.contracts}
        hint={isCfd && contractSpec ? contractSpec.note : undefined} hintDir="ltr">
        <NumberStepper value={form.contracts} onChange={(v) => update('contracts', v)} min={isCfd ? 0.01 : 1} step={isCfd ? 0.01 : 1} placeholder={isCfd ? '0.1' : '1'} className="h-10 rounded-xl" />
      </Field>
      <Field label={isCfd ? `${inDollars ? '$' : quoteCurrency} לנקודה ללוט` : 'ערך נקודה'}>
        <div className={readoutClass} dir="ltr">{pointText}</div>
      </Field>
    </>
  ) : isStocks ? (
    <>
      <Field label={hasScaleIns ? 'מניות · כניסה 1' : 'מספר מניות'} htmlFor="tt-shares" anchor="tt-field-shares" error={fieldErrors.shares}>
        <input id="tt-shares" type="number" step="any" min="0" value={form.shares} onChange={(e) => update('shares', e.target.value)}
          aria-invalid={fieldErrors.shares ? true : undefined}
          className={`${numInputClass} ${fieldErrors.shares ? 'border-loss' : ''}`} placeholder="10" inputMode="decimal" />
      </Field>
      <Field label={sharesNum > 0 ? 'סיכון ($) · לתיעוד' : 'או לפי סיכון ($)'} htmlFor="tt-risk">
        <input id="tt-risk" type="number" step="any" value={form.riskAmount} onChange={(e) => { update('riskAmount', e.target.value); setLockedQty(0); }} className={numInputClass} placeholder="100" inputMode="decimal" />
      </Field>
    </>
  ) : (
    <>
      <Field label={hasScaleIns ? 'סיכון · כניסה 1' : 'סיכון ($)'} htmlFor="tt-risk" anchor="tt-field-positionSize" error={fieldErrors.positionSize}>
        <input id="tt-risk" type="number" step="any" value={form.riskAmount} onChange={(e) => update('riskAmount', e.target.value)}
          aria-invalid={fieldErrors.positionSize ? true : undefined}
          className={`${numInputClass} ${fieldErrors.positionSize ? 'border-loss' : ''}`} placeholder="50" inputMode="decimal" />
      </Field>
      <Field label="מינוף" htmlFor="tt-leverage">
        <input id="tt-leverage" type="number" value={form.leverage} onChange={(e) => update('leverage', e.target.value)} className={numInputClass} inputMode="numeric" />
      </Field>
      <Field label={hasScaleIns ? 'כמות · כניסה 1' : 'כמות'} htmlFor="tt-qty"
        aside={manualQty
          ? (
            <button type="button" onClick={() => { setManualQty(''); setLockedQty(0); }}
              className="text-[10px] font-semibold text-accent-primary shrink-0 cursor-pointer">
              לפי סיכון
            </button>
          )
          : <span className="text-[10px] font-semibold text-text-muted shrink-0">אוטומטי</span>}
        hint={manualQty ? 'כמות ידנית' : 'ריק = לפי הסיכון'}>
        <input id="tt-qty" type="number" step="any" min="0" value={manualQty}
          onChange={(e) => {
            const v = e.target.value;
            setManualQty(v);
            const n = parseFloat(v);
            setLockedQty(n > 0 ? n : 0);
          }}
          placeholder={!(lockedQty > 0) && calculatedQty > 0 ? String(+calculatedQty.toPrecision(8)) : 'לפי סיכון'}
          className={numInputClass} inputMode="decimal" />
      </Field>
    </>
  );

  const exitGrid = 'grid grid-cols-[1.75rem_minmax(0,1fr)_4.5rem_4.5rem_1.5rem] sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_3.75rem_4.75rem_1.5rem] gap-2 items-center';
  const exitedTone = additionalExitsPercent > 100.05 ? 'bg-loss/15 text-loss' : 'bg-accent-primary/10 text-accent-primary';
  const doneCount = checklistRows.filter((r) => r.done).length;
  const adherenceTone = adherencePct >= 80 ? 'text-accent-primary bg-accent-primary/10' : adherencePct >= 50 ? 'text-text-secondary bg-bg-tertiary' : 'text-breakeven bg-breakeven/10';
  const journalSummary = [
    form.tags?.length ? `${form.tags.length} תגיות` : null,
    form.mistakes?.length ? `${form.mistakes.length} טעויות` : null,
    filledChartLinks ? `${filledChartLinks} קישורי גרף` : null,
    (form.entryReason?.trim() || form.notes?.trim()) ? 'הערות' : null,
  ].filter(Boolean).join(' · ');
  const riskLabel = !isFutures && typedRisk > 0 ? 'סכום בסיכון' : 'סיכון עד הסטופ';

  const rail = (
    // Desktop: sticky under the modal header and capped to the visible body
    // (viewport − card margins − header − footer) so its end never hides
    // behind the action bar.
    <aside className="mt-6 lg:mt-0 lg:sticky lg:top-16 lg:self-start lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto overscroll-contain rounded-2xl" aria-label="סיכום העסקה">
      <div className="rounded-2xl border border-border-primary bg-bg-tertiary">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="num-mono text-lg font-bold text-text-primary truncate" dir="ltr">{form.pair || '—'}</span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${isLong ? 'bg-long/15 text-long' : 'bg-short/15 text-short'}`}>
              {isLong ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {isLong ? 'LONG' : 'SHORT'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-text-muted truncate">
            {marketCategory || (isCfd || !(isFutures || quantityMath) ? 'CFD' : (ASSET_LABELS[form.assetClass] || 'קריפטו'))} · {form.orderType === 'limit' ? 'Limit' : 'Market'}{form.timeframe ? ` · ${form.timeframe}` : ''}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusCfg.dot}`} />
            <span className="text-xs font-semibold text-text-secondary">{statusCfg.label}</span>
          </div>
        </div>

        {shown && (
          <RailBlock title="תוצאה">
            <div className="flex items-baseline justify-between gap-2 py-1">
              <span className={`num-mono text-xl font-bold ${pnlColor(shown.netPnl)}`} dir="ltr">{showSigned(shown.netPnl)}</span>
              <span className={`num-mono text-xs font-semibold ${resultPercent == null ? 'text-text-muted' : pnlColor(resultPercent)}`} dir="ltr" title={shownReturn?.onAccount ? 'תשואה על היתרה' : 'תשואה על הפוזיציה'}>{resultPercent == null ? '—' : formatPercent(resultPercent)}</span>
            </div>
            {shown.pnl != null && <Row label="ברוטו" value={showSigned(shown.pnl)} tone="text-text-secondary" />}
            <Row label="R בפועל" value={fmtR(realizedNetR)} tone={pnlColor(shown.netPnl)} />
          </RailBlock>
        )}

        <RailBlock title="פוזיציה">
          <Row label={isFutures ? 'נומינלי' : isStocks ? 'שווי פוזיציה' : 'גודל פוזיציה'} value={totalNotional > 0 ? showPlain(totalNotional) : '—'} />
          {!isFutures && !isStocks && <Row label="מרג׳ין" value={calculatedMargin != null ? showPlain(calculatedMargin) : '—'} />}
          <Row label={isFutures ? sizeUnitLabel : isStocks ? 'מניות' : 'כמות'} value={totalUnits > 0 ? fmtNum(totalUnits, sizeDigits) : '—'} />
          {hasScaleIns && avgEntry > 0 && <Row label="כניסה ממוצעת" value={fmtNum(avgEntry)} />}
          {isFutures && contractSpec && <Row label="ערך נקודה" value={pointText} />}
          {!isFutures && !isStocks && <Row label="מינוף" value={`${parseInt(form.leverage) || 1}x`} />}
        </RailBlock>

        <RailBlock title="סיכון">
          <Row label={riskLabel} value={riskDollars > 0 ? showPlain(riskDollars) : '—'} tone={riskTone} strong />
          <Row label="מהתיק" value={riskInfo?.percent != null ? `${riskInfo.percent.toFixed(2)}%` : '—'} tone={riskTone} />
          {riskInfo?.missingBalance && (
            <p className="mt-1 text-[11px] leading-snug text-breakeven">{riskInfo.message}</p>
          )}
          {riskInfo?.limitLabel && <Row label="מגבלה" value={riskInfo.limitLabel} tone="text-text-secondary" />}
          <Row label="מרחק לסטופ" value={stopDistance != null ? `${stopDistance.toFixed(2)}%` : '—'} tone="text-text-secondary" />
          {wrongStopMessage && (
            <p role="alert" className="mt-2 text-[11px] leading-snug text-loss">{wrongStopMessage}. אין חישוב פוזיציה</p>
          )}
          {riskInfo && riskInfo.severity !== 'info' && (
            <p role="alert" className={`mt-2 flex items-start gap-1.5 text-[11px] leading-snug ${riskInfo.severity === 'critical' ? 'text-loss' : 'text-breakeven'}`}>
              {riskInfo.severity === 'critical' ? <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-px" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />}
              <span>{riskInfo.message}</span>
            </p>
          )}
        </RailBlock>

        <RailBlock title="יעדים">
          <Row label="R:R ל-TP1" value={fmtR(planned.tp1)} />
          <Row label="R:R משוקלל" value={fmtR(planned.blended)} />
        </RailBlock>

        <RailBlock title="עלויות ומשמעת">
          <Row label="עמלה" value={costs.commission ? formatCost(costs.commission, quoteCurrency) : '—'} />
          {costs.swap !== 0 && <Row label="סוואפ" value={formatCost(costs.swap, quoteCurrency)} />}
          <Row label="עמידה בתוכנית" value={adherencePct != null ? `${adherencePct}%` : '—'} />
        </RailBlock>
      </div>
    </aside>
  );

  const footer = (
    <>
      {/* Phones: the key numbers stay in view above the buttons. */}
      <div className="lg:hidden grid grid-cols-3 gap-2 mb-2.5">
        <MiniStat label="סיכון" value={riskDollars > 0 ? showPlain(riskDollars) : '—'} tone={riskTone} />
        <MiniStat label={shown ? 'R בפועל' : 'R:R מתוכנן'} value={shown ? fmtR(realizedNetR) : fmtR(planned.blended)} />
        <MiniStat label="P&L נטו" value={shown ? showSigned(shown.netPnl) : '—'} tone={shown ? pnlColor(shown.netPnl) : 'text-text-primary'} />
      </div>
      <div className="flex items-center gap-2.5">
        <p className="hidden lg:block flex-1 text-[11px] text-text-muted">
          <span className="num-mono" dir="ltr">Enter</span> לשמירה · <span className="num-mono">Esc</span> לסגירה
        </p>
        <button type="button" onClick={requestClose}
          className="flex-1 lg:flex-none lg:w-32 h-10 rounded-xl border border-border-primary bg-bg-tertiary text-sm text-text-primary hover:border-border-hover transition-colors cursor-pointer">
          ביטול
        </button>
        <button ref={submitRef} type="submit" form="trade-ticket-form" disabled={saving || additionalExitsPercent > 100}
          title={additionalExitsPercent > 100 ? 'סך אחוזי היציאות חורג מ-100%' : undefined}
          className="flex-[1.4] lg:flex-none lg:w-44 h-10 rounded-xl bg-accent-primary text-black text-sm font-semibold hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? 'שומר...' : trade ? 'עדכן עסקה' : 'שמור עסקה'}
        </button>
      </div>
    </>
  );

  return (
    <>
    <Modal isOpen={isOpen} onClose={requestClose} title={trade ? 'עריכת עסקה' : 'עסקה חדשה'} maxWidth="max-w-5xl" footer={footer}>
      <form id="trade-ticket-form" onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}
        className="lg:grid lg:grid-cols-[minmax(0,1fr)_288px] lg:gap-6 lg:items-start">
        <div className="min-w-0">
          {!trade && breachWarning && (
            <div
              role="status"
              dir="rtl"
              data-testid="trade-risk-warning"
              className="mb-3 flex items-start gap-2 rounded-xl border border-loss/30 bg-loss/10 px-3 py-2.5 text-loss"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-loss" />
              <p className="min-w-0 flex-1 text-sm font-semibold text-loss">{breachWarning}</p>
              {onDismissBreach && (
                <button
                  type="button"
                  onClick={onDismissBreach}
                  data-testid="trade-risk-warning-dismiss"
                  className="shrink-0 h-11 px-3 rounded-lg border border-loss/30 text-xs font-semibold text-loss hover:bg-loss/15 transition-colors cursor-pointer"
                >
                  הסתר להיום
                </button>
              )}
            </div>
          )}

          {/* 01 — instrument & direction. Asset class is inherited from the
              journal — no per-trade toggle. */}
          <Section n={1} title="מכשיר וכיוון">
            <div className="grid grid-cols-2 md:grid-cols-12 gap-3">
              <Field label={isCfd ? 'מכשיר' : isFutures ? 'חוזה' : isStocks ? 'מניה' : 'זוג'} pick className="col-span-2 md:col-span-6" anchor="tt-field-pair" error={fieldErrors.pair}
                hint={!isFutures || !contractSpec ? undefined
                  : isCfd ? [contractSpec.note, pointText !== '—' && `${pointText}/pt`].filter(Boolean).join(' · ')
                    : `${pointText}/pt · tick ${contractSpec.tickSize}`} hintDir="ltr">
                {isFutures ? (
                  <SelectDropdown
                    value={form.pair}
                    onChange={selectInstrument}
                    options={instrumentOptions}
                    placeholder="בחר מכשיר..."
                  />
                ) : isStocks ? (
                  <StockSearch label="" value={form.pair} onChange={(sym) => update('pair', sym)} />
                ) : (
                  <PairSearch label="" value={form.pair} includeMarkets onChange={(pair) => {
                    const next = pair || 'BTCUSDT';
                    const nextSpec = getContractSpec(next);
                    setForm((f) => {
                      const wasCfd = getContractSpec(f.pair)?.kind === 'cfd';
                      const nowCfd = nextSpec?.kind === 'cfd';
                      let contracts = f.contracts;
                      if (!wasCfd && nowCfd) contracts = '0.1';
                      if (wasCfd && !nowCfd && f.assetClass !== 'futures_cme') contracts = '1';
                      return { ...f, pair: next, contracts };
                    });
                    setFieldErrors((prev) => (prev.pair ? { ...prev, pair: undefined } : prev));
                  }} />
                )}
              </Field>
              <Field label="כיוון" className={isFutures ? 'col-span-2 md:col-span-6' : 'md:col-span-3'}>
                <Segmented ariaLabel="כיוון" value={form.direction} onChange={(d) => update('direction', d)} options={[
                  { value: 'long', label: 'Long', icon: <TrendingUp className="w-3.5 h-3.5" />, onClass: 'bg-long/15 text-long' },
                  { value: 'short', label: 'Short', icon: <TrendingDown className="w-3.5 h-3.5" />, onClass: 'bg-short/15 text-short' },
                ]} />
              </Field>
              {isFutures && (
                <div className="col-span-2 md:col-span-12">
                  <button type="button" aria-expanded={setupOpen} onClick={() => setSetupOpenState(!setupOpen)}
                    className="w-full h-10 flex items-center gap-2 px-3 rounded-xl border border-dashed border-border-primary text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer text-right">
                    <span className="font-semibold shrink-0">פרטים נוספים</span>
                    {!setupOpen && setupSummary && <span className="flex-1 text-[11px] text-text-muted truncate">{setupSummary}</span>}
                    {(!setupSummary || setupOpen) && <span className="flex-1" />}
                    <ChevronDown className={`w-4 h-4 shrink-0 text-text-muted transition-transform ${setupOpen ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              )}
              {(!isFutures || setupOpen) && (
              <>
              <Field label="סוג פקודה" className={isFutures ? 'col-span-2 md:col-span-3' : 'md:col-span-3'}>
                <Segmented ariaLabel="סוג פקודה" value={form.orderType} onChange={(v) => update('orderType', v)} options={[
                  { value: 'market', label: 'Market' },
                  { value: 'limit', label: 'Limit' },
                ]} />
              </Field>
              <Field label="אסטרטגיה" pick className={isFutures ? 'md:col-span-5' : 'md:col-span-3'}>
                <StrategySelector
                  value={form.strategy}
                  onChange={(s) => {
                    setForm((f) => ({
                      ...f,
                      strategy: s,
                      trigger: triggerFitsStrategy(s, f.trigger) ? f.trigger : '',
                    }));
                    setFieldErrors((prev) => (
                      prev.strategy || prev.trigger ? { ...prev, strategy: undefined, trigger: undefined } : prev
                    ));
                  }}
                  strategies={allStrategies}
                  onAdd={addStrategy}
                  onRemove={removeStrategy}
                />
              </Field>
              <Field label="טווח זמן" pick className={isFutures ? 'md:col-span-4' : 'md:col-span-3'}>
                <TimeframeSelector
                  value={form.timeframe}
                  onChange={(tf) => update('timeframe', tf)}
                  timeframes={allTimeframes}
                  onAdd={addTimeframe}
                  onRemove={removeTimeframe}
                />
              </Field>
              <Field label="טריגר כניסה" pick className={isFutures ? 'md:col-span-6' : 'md:col-span-3'}>
                <StrategySelector
                  value={form.trigger}
                  onChange={(t) => update('trigger', t)}
                  strategies={triggerChoices}
                  onAdd={addTrigger}
                  onRemove={removeTrigger}
                  labels={TRIGGER_LABELS}
                  addLabel="טריגר מותאם"
                  inputPlaceholder="שם טריגר..."
                  emptyText="אין טריגרים"
                  placeholder="בחר טריגר..."
                />
              </Field>
              <Field label={CONTEXT_LABELS.setupType} pick className={isFutures ? 'md:col-span-6' : 'md:col-span-3'}
                aside={form.setupType ? (
                  <button type="button" onClick={() => update('setupType', '')} aria-label={`ניקוי ${CONTEXT_LABELS.setupType}`}
                    className="text-[11px] text-accent-primary hover:underline cursor-pointer">נקה</button>
                ) : null}>
                <StrategySelector
                  value={form.setupType}
                  onChange={(s) => update('setupType', cleanContext(s))}
                  strategies={allSetupTypes}
                  onAdd={(s) => addSetupType(cleanContext(s))}
                  onRemove={removeSetupType}
                  addLabel="סוג משלך"
                  inputPlaceholder="שם הסוג..."
                  emptyText="אין סוגים"
                />
              </Field>
              <Field label="סשן" className="col-span-2 md:col-span-12"
                aside={form.session ? <span className="text-[10px] text-text-muted">מתמלא אוטומטית לפי שעת הכניסה</span> : null}>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="סשן">
                  {SESSIONS.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={form.session === s}
                      onClick={() => { sessionManuallySet.current = true; update('session', s); }}
                      className={`h-8 grow px-2 sm:grow-0 sm:px-3 whitespace-nowrap rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                        form.session === s
                          ? 'bg-accent-primary/15 text-accent-primary border-accent-primary/30'
                          : 'bg-bg-tertiary text-text-muted border-border-primary hover:text-text-primary'
                      }`}>{s}</button>
                  ))}
                </div>
              </Field>
              </>
              )}
            </div>
          </Section>

          {/* 02 — entry, stop, size, costs, dates, scale-ins. The exit date
              fills itself in when the exits reach 100% (see setExits). */}
          <Section n={2} title={isFutures ? 'עסקה' : 'כניסה וסיכון'}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label={hasScaleIns ? 'כניסה ראשונה' : 'מחיר כניסה'} htmlFor="tt-entry" anchor="tt-field-entryPrice" error={fieldErrors.entryPrice}
                hint={hasScaleIns && avgEntry > 0 ? <>ממוצע <span className="num-mono">{fmtNum(avgEntry)}</span></> : undefined} hintTone="text-accent-primary">
                <input id="tt-entry" type="number" step="any" value={form.entryPrice} onChange={(e) => update('entryPrice', e.target.value)}
                  aria-invalid={fieldErrors.entryPrice ? true : undefined}
                  className={`${numInputClass} ${fieldErrors.entryPrice ? 'border-loss' : ''}`} placeholder="0.00" inputMode="decimal" />
              </Field>
              {isFutures && (
                <Field label="מחיר יציאה" htmlFor="tt-exit" anchor="tt-field-exitPrice" error={fieldErrors.exitPrice}
                  hint={closeKind === 'stop' ? 'נסגר בסטופ' : recordedExitPercent >= 99.95 ? 'נסגרה ביציאות חלקיות' : 'ריק = עסקה פתוחה'}>
                  <input id="tt-exit" type="number" step="any" value={closeKind === 'stop' ? '' : closePrice}
                    onChange={(e) => setQuickExit(e.target.value)}
                    aria-invalid={fieldErrors.exitPrice ? true : undefined}
                    className={`${numInputClass} ${fieldErrors.exitPrice ? 'border-loss' : ''}`} placeholder="0.00" inputMode="decimal" />
                </Field>
              )}
              {!isFutures && (
              <Field label="סטופ לוס" htmlFor="tt-stop" anchor="tt-field-stopLoss" error={fieldErrors.stopLoss || wrongStopMessage}
                aside={showBreakeven ? (
                  <button type="button" onClick={() => update('stopLoss', breakevenStopValue(avgEntry))}
                    title="הזזת הסטופ למחיר הכניסה (הסטופ המקורי נשמר לחישוב ה-R)"
                    className="text-[10px] font-semibold leading-none px-1.5 py-0.5 rounded-md border border-accent-primary/30 text-accent-primary bg-accent-primary/10 hover:bg-accent-primary/20 transition-colors cursor-pointer shrink-0">
                    SL→BE
                  </button>
                ) : null}
                hint={trade?.liquidationPrice > 0 ? <>ליקווידציה <span className="num-mono">{parseFloat(trade.liquidationPrice).toLocaleString('en-US', { maximumFractionDigits: 8 })}</span></> : undefined}
                hintTone="text-loss/80">
                <input id="tt-stop" type="number" step="any" value={form.stopLoss} onChange={(e) => update('stopLoss', e.target.value)}
                  aria-invalid={fieldErrors.stopLoss || wrongStopMessage ? true : undefined}
                  className={`${numInputClass} ${fieldErrors.stopLoss || wrongStopMessage ? 'border-loss' : ''}`} placeholder="0.00" inputMode="decimal" />
              </Field>
              )}
              {sizeFields}
              <Field label="תאריך כניסה" htmlFor="tt-entry-date" anchor="tt-field-entryDate" error={fieldErrors.entryDate}>
                <DatePicker id="tt-entry-date" selected={form.entryDate} onChange={(date) => update('entryDate', date)}
                  showTimeSelect timeFormat="HH:mm" timeIntervals={15} dateFormat="dd/MM/yy HH:mm"
                  injectTimes={exitPickerInjectTimes(form.entryDate, form.entryDate)}
                  locale="he" placeholderText="עכשיו" className={`${numInputClass} ${fieldErrors.entryDate ? 'border-loss' : ''}`} wrapperClassName="w-full"
                  popperPlacement="bottom-start" portalId="datepicker-portal" />
              </Field>
              <Field label="תאריך סגירה" htmlFor="tt-exit-date" anchor="tt-field-exitDate" error={fieldErrors.exitDate}>
                <DatePicker id="tt-exit-date" selected={form.exitDate} onChange={(date) => update('exitDate', date)}
                  showTimeSelect timeFormat="HH:mm" timeIntervals={15} dateFormat="dd/MM/yy HH:mm"
                  injectTimes={exitPickerInjectTimes(form.exitDate, form.entryDate, undefined, form.exitDate)}
                  locale="he" placeholderText="—" className={`${numInputClass} ${fieldErrors.exitDate ? 'border-loss' : ''}`} wrapperClassName="w-full"
                  popperPlacement="bottom-start" portalId="datepicker-portal" />
              </Field>
              {!isFutures && (
              <Field label="מרחק לסטופ">
                <div className={readoutClass}>{stopDistance != null ? `${stopDistance.toFixed(2)}%` : '—'}</div>
              </Field>
              )}
            </div>

            {isFutures && costsBlock}

            {isFutures && (
              <button type="button" aria-expanded={riskOpen} onClick={() => setRiskOpenState(!riskOpen)}
                className="mt-3 w-full h-10 flex items-center gap-2 px-3 rounded-xl border border-dashed border-border-primary text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer text-right">
                <span className="font-semibold shrink-0">סיכון והוספה</span>
                <span className="flex-1" />
                <ChevronDown className={`w-4 h-4 shrink-0 text-text-muted transition-transform ${riskOpen ? 'rotate-180' : ''}`} />
              </button>
            )}

            {isFutures && riskOpen && (
              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
                <Field label="סטופ לוס" htmlFor="tt-stop" anchor="tt-field-stopLoss" error={fieldErrors.stopLoss || wrongStopMessage}
                  aside={showBreakeven ? (
                    <button type="button" onClick={() => update('stopLoss', breakevenStopValue(avgEntry))}
                      title="הזזת הסטופ למחיר הכניסה (הסטופ המקורי נשמר לחישוב ה-R)"
                      className="text-[10px] font-semibold leading-none px-1.5 py-0.5 rounded-md border border-accent-primary/30 text-accent-primary bg-accent-primary/10 hover:bg-accent-primary/20 transition-colors cursor-pointer shrink-0">
                      SL→BE
                    </button>
                  ) : null}>
                  <input id="tt-stop" type="number" step="any" value={form.stopLoss} onChange={(e) => update('stopLoss', e.target.value)}
                    aria-invalid={fieldErrors.stopLoss || wrongStopMessage ? true : undefined}
                    className={`${numInputClass} ${fieldErrors.stopLoss || wrongStopMessage ? 'border-loss' : ''}`} placeholder="0.00" inputMode="decimal" />
                </Field>
                <Field label="מרחק לסטופ">
                  <div className={readoutClass}>{stopDistance != null ? `${stopDistance.toFixed(2)}%` : '—'}</div>
                </Field>
              </div>
            )}

            {/* Scale-in / add to position. The first fill is the entry + size
                above; each row here is a further fill. Entry price and size
                are stored as the size-weighted aggregate. */}
            {(!isFutures || riskOpen) && (
            <div id="tt-field-scaleIns" className={`mt-3 rounded-xl border ${fieldErrors.scaleIns ? 'border-loss' : form.scaleIns.length ? 'border-border-primary' : 'border-dashed border-border-primary'}`}>
              <button type="button" aria-expanded={form.scaleIns.length ? scaleOpen : undefined}
                onClick={() => {
                  if (!form.scaleIns.length) { addScaleIn(); setScaleOpenState(true); } else setScaleOpenState(!scaleOpen);
                }}
                className="w-full h-10 flex items-center gap-2 px-3 text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer text-right">
                <Layers className="w-3.5 h-3.5 shrink-0 text-accent-primary" />
                <span className="font-semibold shrink-0">הוספה לפוזיציה</span>
                {form.scaleIns.length > 0 && (
                  <span className="num-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-accent-primary/10 text-accent-primary shrink-0">{form.scaleIns.length}</span>
                )}
                <span className="flex-1" />
                {hasScaleIns && avgEntry > 0 && (
                  <span className="text-[11px] text-text-muted truncate">
                    ממוצע <span className="num-mono text-text-primary">{fmtNum(avgEntry)}</span>
                    <span className="hidden sm:inline">{' · '}סה״כ <span className="num-mono text-text-primary">{fmtNum(totalUnits, sizeDigits)}</span> {sizeUnitLabel}</span>
                  </span>
                )}
                {form.scaleIns.length
                  ? <ChevronDown className={`w-4 h-4 shrink-0 text-text-muted transition-transform ${scaleOpen ? 'rotate-180' : ''}`} />
                  : <Plus className="w-3.5 h-3.5 shrink-0 text-text-muted" />}
              </button>
              {scaleOpen && form.scaleIns.length > 0 && (
                <div className="border-t border-border-primary p-2 space-y-1.5">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_1.5rem] gap-1.5 px-0.5 text-[10px] text-text-muted">
                    <span>מחיר</span><span>גודל ({sizeUnitLabel})</span><span>תאריך</span><span />
                  </div>
                  {form.scaleIns.map((a, i) => (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_1.5rem] gap-1.5 items-center">
                      <input type="number" step="any" value={a.price} onChange={(e) => updateScaleIn(i, 'price', e.target.value)}
                        className={compactNumClass} placeholder="מחיר" inputMode="decimal" aria-label={`מחיר הוספה ${i + 1}`} />
                      <input type="number" step={isFutures && !isCfd ? '1' : 'any'} min="0" value={a.size} onChange={(e) => updateScaleIn(i, 'size', e.target.value)}
                        className={compactNumClass} placeholder={sizeUnitLabel} inputMode={isFutures && !isCfd ? 'numeric' : 'decimal'} aria-label={`גודל הוספה ${i + 1}`} />
                      <DatePicker selected={a.date} onChange={(date) => updateScaleIn(i, 'date', date)}
                        showTimeSelect timeFormat="HH:mm" timeIntervals={15} dateFormat="dd/MM HH:mm"
                        maxDate={new Date()} minDate={form.entryDate || undefined}
                        locale="he" placeholderText="תאריך" className={compactNumClass} wrapperClassName="w-full min-w-0"
                        popperPlacement="bottom-start" portalId="datepicker-portal" />
                      <button type="button" onClick={() => removeScaleIn(i)} aria-label="הסרת הוספה"
                        className="h-8 w-6 flex items-center justify-center text-text-muted hover:text-loss transition-colors cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {fieldErrors.scaleIns && <p role="alert" className="text-[10px] text-loss px-1">{fieldErrors.scaleIns}</p>}
                  <button type="button" onClick={addScaleIn}
                    className="w-full h-8 flex items-center justify-center gap-1.5 rounded-lg text-xs text-text-muted hover:text-accent-primary hover:bg-accent-primary/5 transition-colors cursor-pointer">
                    <Plus className="w-3 h-3" /> הוסף כניסה
                  </button>
                </div>
              )}
            </div>
            )}
          </Section>

          {/* 03 — take-profit targets and recorded exits. A row is a planned
              target until it gets a %/contract count, then it is an exit. */}
          <Section n={3} title={isFutures ? 'יציאות חלקיות' : 'יציאות ועלויות'}
            collapsible={isFutures} open={!isFutures || exitsOpen} onToggle={() => setExitsOpenState(!exitsOpen)}
            aside={additionalExitsPercent > 0 ? (
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${exitedTone}`}>
                {additionalExitsPercent > 100
                  ? `${additionalExitsPercent.toFixed(0)}%, חורג מ-100%`
                  : `${additionalExitsPercent.toFixed(0)}% נסגר`}
              </span>
            ) : null}>
            <div id="tt-field-exits" className={`rounded-xl border ${fieldErrors.exits ? 'border-loss' : 'border-border-primary'}`}>
              {fieldErrors.exits && <p role="alert" className="text-[10px] text-loss px-3 pt-2">{fieldErrors.exits}</p>}
              {form.additionalExits.length > 0 && (
                <div className={`${exitGrid} px-2.5 h-8 text-[10px] text-text-muted border-b border-border-primary`}>
                  <span>#</span>
                  <span>מחיר יעד</span>
                  <span>{isCfd ? 'לוטים' : isFutures ? 'חוזים' : '% מהפוזיציה'}</span>
                  <span className="hidden sm:block">R</span>
                  <span>סטטוס</span>
                  <span />
                </div>
              )}
              {form.additionalExits.map((exit, i) => {
                // Futures exits are recorded in contracts; crypto in percent.
                const isExecuted = parseFloat(exit[exitField]) > 0;
                const otherUsed = form.additionalExits.reduce((s, e, idx) => idx !== i ? s + (parseFloat(e[exitField]) || 0) : s, 0);
                const suggested = isFutures
                  ? Math.max(0, totalContracts - otherUsed)
                  : Math.max(0, 100 - otherUsed);
                const r = rMultiple(form.direction, avgEntry, riskStopLoss, exit.price);
                const markExit = () => {
                  if (isFutures) {
                    updateAdditionalExit(i, 'contracts', isExecuted ? '' : String(suggested));
                    return;
                  }
                  if (isExecuted) {
                    setExits((rows) => rows.map((row, idx) => (idx === i ? { ...row, percent: '', quantity: '' } : row)));
                    return;
                  }
                  updateExitSize(i, 'percent', String(suggested));
                };
                return (
                  <div key={i} className={`px-2.5 py-1.5 border-b border-border-primary/60 last:border-b-0 ${isExecuted ? 'bg-accent-primary/[0.04]' : ''}`}>
                    <div className={exitGrid}>
                      <span className={`num-mono text-[11px] font-semibold ${isExecuted ? 'text-accent-primary' : 'text-text-muted'}`}>TP{i + 1}</span>
                      <input
                        type="number" step="any"
                        value={exit.price}
                        onChange={(e) => updateAdditionalExit(i, 'price', e.target.value)}
                        className={`${ctlBase} px-2.5 text-sm text-text-primary text-right num-mono`}
                        placeholder="מחיר"
                        inputMode="decimal"
                        aria-label={`מחיר יעד ${i + 1}`}
                      />
                      <div className="relative">
                        <input
                          // Percent must allow decimals (exchange-synced trades
                          // arrive with e.g. 12.5%) — the number input's default
                          // step=1 makes the browser reject them and silently
                          // block form submit. Futures stay whole contracts.
                          type="number" step={isFutures && !isCfd ? '1' : 'any'}
                          min={isCfd ? '0.01' : isFutures ? '1' : '0.01'} max={isFutures ? totalContracts || undefined : 100}
                          value={exit[exitField] ?? ''}
                          onChange={(e) => (isFutures
                            ? updateAdditionalExit(i, 'contracts', e.target.value)
                            : updateExitSize(i, 'percent', e.target.value))}
                          className={`${ctlBase} pr-2 pl-6 text-sm text-right num-mono ${isExecuted ? 'text-accent-primary font-semibold' : 'text-text-primary'}`}
                          placeholder="—"
                          inputMode={isFutures && !isCfd ? 'numeric' : 'decimal'}
                          aria-label={isCfd ? `לוטים ביעד ${i + 1}` : isFutures ? `חוזים ביעד ${i + 1}` : `אחוז ביעד ${i + 1}`}
                        />
                        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-text-muted">{isCfd ? 'לוט' : isFutures ? 'ח׳' : '%'}</span>
                      </div>
                      <span className="hidden sm:block num-mono text-[11px] text-text-secondary" dir="ltr" style={{ textAlign: 'right' }}>{fmtR(r)}</span>
                      <button
                        type="button"
                        onClick={markExit}
                        aria-pressed={isExecuted}
                        className={`h-8 w-full flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                          isExecuted
                            ? 'bg-accent-primary/15 text-accent-primary border-accent-primary/30 hover:bg-bg-tertiary hover:text-text-secondary hover:border-border-hover'
                            : 'bg-bg-tertiary text-text-muted border-border-primary hover:border-accent-primary/40 hover:text-accent-primary'
                        }`}
                      >
                        {isExecuted ? <><Check className="w-3 h-3" />בוצע</> : 'סמן'}
                      </button>
                      <button type="button" onClick={() => removeAdditionalExit(i)} aria-label={`הסרת יעד ${i + 1}`}
                        className="h-8 flex items-center justify-center text-text-muted hover:text-loss transition-colors cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className={`mt-1.5 grid gap-1.5 ${isFutures ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      {!isFutures && (
                        <input
                          type="number" step="any" min="0"
                          value={exit.quantity ?? ''}
                          onChange={(e) => updateExitSize(i, 'quantity', e.target.value)}
                          className={compactNumClass}
                          placeholder={`כמות (${sizeUnitLabel})`}
                          inputMode="decimal"
                          aria-label={`כמות יציאה ${i + 1}`}
                        />
                      )}
                      <DatePicker selected={exit.date || null} onChange={(date) => updateAdditionalExit(i, 'date', date)}
                        showTimeSelect timeFormat="HH:mm" timeIntervals={15} dateFormat="dd/MM/yy HH:mm"
                        openToDate={exit.date || partialExitDefaultDate(form.exitDate, form.entryDate) || undefined}
                        injectTimes={exitPickerInjectTimes(exit.date || form.exitDate || form.entryDate, form.entryDate, undefined, form.exitDate)}
                        locale="he" placeholderText="תאריך יציאה"
                        className={compactNumClass} wrapperClassName="w-full min-w-0"
                        popperPlacement="bottom-start" portalId="datepicker-portal" />
                    </div>
                  </div>
                );
              })}
              <button type="button" onClick={addAdditionalExit}
                className={`w-full h-10 flex items-center justify-center gap-1.5 text-xs text-text-muted hover:text-accent-primary hover:bg-accent-primary/5 transition-colors cursor-pointer ${form.additionalExits.length ? 'border-t border-border-primary' : 'rounded-t-xl'}`}>
                <Plus className="w-3.5 h-3.5" /> הוסף יעד (TP)
              </button>
              <div className="border-t border-border-primary px-2.5 py-2.5 space-y-2">
                <p className="text-[11px] text-text-muted">סגירת היתרה בלי יעד, הפסד בסטופ לא דורש TP</p>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="סוג סגירה">
                  {[{ id: 'stop', label: 'פגיעת סטופ' }, { id: 'price', label: 'מחיר יציאה' }].map((opt) => {
                    const on = closeKind === opt.id;
                    return (
                      <button key={opt.id} type="button" aria-pressed={on} onClick={() => toggleClose(opt.id)}
                        className={`h-9 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          on
                            ? 'bg-accent-primary/15 text-accent-primary border-accent-primary/30'
                            : 'bg-bg-tertiary text-text-muted border-border-primary hover:text-text-primary'
                        }`}>
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {closeKind === 'stop' && (
                  <p className="text-[11px] text-text-secondary">
                    נסגר {closePreview ? `${closePreview.percent.toFixed(0)}%` : 'היתרה'} במחיר הסטופ{' '}
                    <span className="num-mono" dir="ltr">{parseFloat(form.stopLoss) > 0 ? form.stopLoss : '—'}</span>
                  </p>
                )}
                {closeKind === 'price' && (
                  <input
                    type="number" step="any" value={closePrice} onChange={(e) => setClosePrice(e.target.value)}
                    className={compactNumClass} placeholder="מחיר יציאה" inputMode="decimal" aria-label="מחיר יציאה"
                  />
                )}
                {closeKind && (
                  <DatePicker selected={closeDate} onChange={(date) => setCloseDate(date)}
                    showTimeSelect timeFormat="HH:mm" timeIntervals={15} dateFormat="dd/MM/yy HH:mm"
                    injectTimes={exitPickerInjectTimes(closeDate, form.entryDate, undefined, form.exitDate)}
                    locale="he" placeholderText="תאריך היציאה"
                    className={compactNumClass} wrapperClassName="w-full min-w-0"
                    popperPlacement="bottom-start" portalId="datepicker-portal" />
                )}
              </div>
            </div>
            {plannedOnlyTargets && (
              <p className="mt-2 text-[11px] leading-relaxed text-text-muted">
                יעד עם מחיר בלבד נשמר כיעד מתוכנן. כשהיעד בוצע, לחץ <b className="text-text-secondary">סמן</b> (או מלא {isFutures ? 'חוזים' : 'אחוז וכמות'}). הפסד בסטופ נרשם עם <b className="text-text-secondary">פגיעת סטופ</b>.
              </p>
            )}
            {!isFutures && costsBlock}
          </Section>

          {/* 04 — link the trade to a trading plan and tick its pre-entry
              checklist. Adherence = share of items ticked. */}
          <Section n={4} title="תוכנית מסחר" collapsible open={planOpen} onToggle={() => setPlanOpenState(!planOpen)}
            aside={adherencePct != null ? (
              <span dir="ltr" className={`num-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${adherenceTone}`}>
                {doneCount}/{checklistRows.length} · {adherencePct}%
              </span>
            ) : null}>
            {planOptions.length === 0 && !form.planId ? (
              <p className="flex items-center gap-2 text-[11px] text-text-muted">
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                אין תוכניות מסחר פעילות. צור תוכנית עם צ׳קליסט בעמוד התוכניות כדי לבדוק כל עסקה מולה.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid md:grid-cols-2 gap-3">
                  <Field label="תוכנית" pick>
                    <SelectDropdown
                      value={form.planId}
                      onChange={(id) => setForm((f) => ({ ...f, planId: id, checklist: [] }))}
                      options={planOptions}
                      placeholder="ללא תוכנית"
                      allowClear
                    />
                  </Field>
                </div>
                {form.planId && (
                  checklistRows.length === 0 ? (
                    <p className="text-[11px] text-text-muted">לתוכנית הזו אין צ׳קליסט.</p>
                  ) : (
                    <div>
                      <div className="flex items-center gap-3 mb-1.5">
                        <span className="text-[11px] text-text-muted shrink-0">צ׳קליסט לפני כניסה</span>
                        <div className="flex-1 h-1 rounded-full bg-bg-tertiary overflow-hidden">
                          <div className="h-full bg-accent-primary transition-all" style={{ width: `${adherencePct}%` }} />
                        </div>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-x-4">
                        {checklistRows.map((r) => (
                          <button key={r.item} type="button" onClick={() => toggleChecklistItem(r.item)}
                            role="checkbox" aria-checked={r.done}
                            className="w-full min-h-9 flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg text-right hover:bg-bg-tertiary transition-colors cursor-pointer">
                            <span className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center transition-colors ${
                              r.done ? 'bg-accent-primary border-accent-primary text-black' : 'border-border-hover'
                            }`}>
                              {r.done && <Check className="w-3 h-3" />}
                            </span>
                            <span className={`text-xs leading-snug ${r.done ? 'text-text-primary' : 'text-text-secondary'}`}>{r.item}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </Section>

          {/* 05 — journal & psychology. */}
          <Section n={5} title="יומן ופסיכולוגיה" collapsible open={journalOpen} onToggle={() => {
            const next = !journalOpen;
            setJournalOpenState(next);
            if (!next) customFieldUi.close();
          }}
            aside={(
              <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                {!journalOpen && journalSummary ? <span className="text-[10px] text-text-muted truncate max-w-[7rem] sm:max-w-[12rem]">{journalSummary}</span> : null}
                {customFieldUi.trigger}
              </span>
            )}>
            <div className="space-y-3">
              {customFieldUi.panel}
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="סיבת כניסה" htmlFor="tt-reason">
                  <textarea id="tt-reason" value={form.entryReason} onChange={(e) => update('entryReason', e.target.value)}
                    className={textareaClass} placeholder="למה נכנסת לעסקה הזו?" />
                </Field>
                <Field label={currentStatus === 'closed' ? 'הערות ולקחים' : 'הערות'} htmlFor="tt-notes">
                  <textarea id="tt-notes" value={form.notes} onChange={(e) => update('notes', e.target.value)}
                    className={textareaClass} placeholder={currentStatus === 'closed' ? 'מה למדת מהעסקה הזו?' : 'הערות נוספות...'} />
                </Field>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="תגיות">
                  <MultiSelector values={form.tags} onChange={(arr) => update('tags', arr)}
                    options={allTags} labels={TAG_LABELS} onAdd={addTag} onRemove={removeTag}
                    addLabel="תגית מותאמת" inputPlaceholder="שם תגית..." emptyText="אין תגיות"
                    placeholder="בחר תגיות..." chipClass="bg-accent-primary text-black" />
                </Field>
                <Field label="טעויות">
                  <MultiSelector values={form.mistakes} onChange={(arr) => update('mistakes', arr)}
                    options={allMistakes} labels={MISTAKE_LABELS} onAdd={addMistake} onRemove={removeMistake}
                    addLabel="טעות מותאמת" inputPlaceholder="שם טעות..." emptyText="אין טעויות"
                    placeholder="בחר טעויות..." chipClass="bg-loss text-white" />
                </Field>
              </div>
              {customFields.length > 0 && (
                <div className="grid md:grid-cols-2 gap-3" data-testid="custom-trade-fields">
                  {customFields.map((field) => (
                    <Field key={field.id} label={field.name} htmlFor={`custom-${field.id}`} aside={customFieldUi.fieldActions(field)}>
                      {field.type === 'select' ? (
                        <SelectDropdown
                          id={`custom-${field.id}`}
                          ariaLabel={field.name}
                          value={form.custom?.[field.id] || ''}
                          onChange={(value) => updateCustom(field.id, value)}
                          options={(field.options || []).map((option) => ({ value: option, label: option }))}
                          placeholder="בחירה"
                          allowClear
                        />
                      ) : (
                        <input
                          id={`custom-${field.id}`}
                          value={form.custom?.[field.id] || ''}
                          onChange={(e) => updateCustom(field.id, e.target.value)}
                          inputMode={field.type === 'number' ? 'decimal' : 'text'}
                          dir={field.type === 'number' ? 'ltr' : undefined}
                          maxLength={field.type === 'number' ? 24 : 80}
                          className={field.type === 'number' ? numInputClass : inputClass}
                          placeholder={field.type === 'number' ? '0' : ''}
                        />
                      )}
                    </Field>
                  ))}
                </div>
              )}
              {/* Mental ratings: 1–5 segmented. */}
              <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
                {MENTAL_RATINGS.map((rating) => {
                  const { key, label, hint } = rating;
                  const Icon = rating.Icon;
                  return (
                    <Field key={key}
                      label={<span className="inline-flex items-center gap-1"><Icon className="w-3 h-3" />{label}</span>}
                      aside={hint ? <span className="text-[10px] text-text-muted">{hint}</span> : null}>
                      <Segmented size="sm" ariaLabel={label} value={form[key]} onChange={(v) => update(key, v)}
                        options={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v), aria: `${label} ${v} מתוך 5` }))} />
                    </Field>
                  );
                })}
              </div>
              <Field
                label="קישורי TradingView"
                htmlFor="tt-tv"
                anchor="tt-field-chartLinks"
                error={fieldErrors.chartLinks}
                aside={<span className="text-[10px] text-text-muted">{filledChartLinks}/{MAX_TRADE_CHART_LINKS}</span>}
              >
                <TradeChartLinksField links={form.chartLinks} onChange={(next) => update('chartLinks', next)} />
              </Field>
            </div>
          </Section>
        </div>

        {rail}
      </form>
    </Modal>
    <ConfirmDialog
      isOpen={discardOpen && isOpen}
      onClose={() => setDiscardOpen(false)}
      onConfirm={() => onClose()}
      title="לסגור בלי לשמור?"
      message="הנתונים שהקלדת בעסקה הזו יימחקו."
      confirmText="סגור בלי לשמור"
      cancelText="המשך עריכה"
      confirmColor="amber"
    />
    {customFieldUi.confirm}
    </>
  );
}

// Price ticks replace `livePrices` every few seconds. The form only reads
// them from a ref when a ticket opens, so those ticks must not rebuild this
// tree — that made clicks inside the dialog feel late.
function sameTicketProps(prev, next) {
  const keys = Object.keys(prev);
  if (keys.length !== Object.keys(next).length) return false;
  for (const key of keys) {
    if (key === 'livePrices') continue;
    if (!Object.is(prev[key], next[key])) return false;
  }
  return true;
}

export default memo(TradeForm, sameTicketProps);

/** One cell of the phone summary bar. */
function MiniStat({ label, value, tone = 'text-text-primary' }) {
  return (
    <div className="min-w-0 rounded-lg bg-bg-tertiary border border-border-primary px-2 py-1">
      <p className="text-[10px] text-text-muted truncate">{label}</p>
      <p className={`num-mono text-xs font-semibold truncate text-right ${tone}`} dir="ltr">{value}</p>
    </div>
  );
}
