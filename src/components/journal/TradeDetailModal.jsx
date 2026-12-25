import { useCallback, useState } from 'react';
import Modal from '../shared/Modal';
import TradeChartCard from './TradeChartCard';
import TradeScreenshots from './TradeScreenshots';
import TradingViewPreview from './TradingViewPreview';
import MarketContextLine from '../shared/MarketContextLine';
import { tradeChartLinks } from '../../utils/tradingViewLink';
import {
  formatCurrency,
  formatPrice,
  formatPercent,
  formatSignedR,
  formatDuration,
  formatDateTime,
} from '../../utils/formatters';
import { CLOSE_REASON_LABELS, MISTAKE_LABELS, getContractSpec, isCfdSpec } from '../../utils/constants';
import { setupLabel, tradeSetups } from '../../utils/setupStats';
import { asStringList } from '../../utils/tradeLists';
import { tradeCosts } from '../../utils/tradeCosts';
import { rateNumber } from '../../utils/tradeCurrency';
import { grossPnl } from '../../utils/tradeExport';
import { formatCost, formatQuoteAmount } from '../../utils/pairCatalog';
import { readCustomValue } from '../../utils/customTradeFields';
import { initialRiskUsd, isClosedTrade, isInDollars, signedTradeR, tradeShownPercent, tradeDurationMs } from '../../utils/calculations';
import { computeUnrealized } from '../../utils/journalAnalytics';
import { isWaiting } from '../../utils/limitOrders';
import { floatingResult } from '../../utils/tradeChart';
import TradeExcursion from './TradeExcursion';
import FitText from '../shared/FitText';
import {
  TrendingUp,
  TrendingDown,
  Pencil,
  Trash2,
  Share2,
} from 'lucide-react';

// Safe numeric coercion — returns null when not a finite number.
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const toDate = (d) => (d?.toDate ? d.toDate() : d ? new Date(d) : null);

// Quality labels: higher is better. Wrong for stress, where 5 is the worst
// answer — it used to render maximum stress as "מעולה" in green.
const RATING_LABELS = { 1: 'נמוך', 2: 'בינוני-', 3: 'בינוני', 4: 'טוב', 5: 'מעולה' };
const STRESS_LABELS = { 1: 'רגוע', 2: 'נמוך', 3: 'בינוני', 4: 'גבוה', 5: 'גבוה מאוד' };
const MENTAL_FIELDS = [
  { key: 'focusRating', label: 'ריכוז וחדות' },
  { key: 'confidenceRating', label: 'ביטחון בעסקה' },
  { key: 'stressRating', label: 'לחץ / סטרס', invert: true },
  { key: 'planAdherenceRating', label: 'הצמדות לתוכנית' },
];

// Compact key-value board — thin card, title line, then an aligned grid of
// label→value pairs: two columns on phones, four from sm up. Labels sit at
// the row start (right in RTL) and values align at the column end, so
// everything scans as clean columns instead of a dense run-on line. Values
// render LTR so prices don't flip in RTL. A number gets smaller when it does not
// fit and is never cut. Only words (`text`) end with "…".
function Strip({ title, items }) {
  const visible = items.filter(
    (it) => it.value !== null && it.value !== undefined && it.value !== '' && it.value !== '—'
  );
  if (!visible.length) return null;
  return (
    <div className="bg-bg-tertiary/60 border border-border-primary/60 rounded-xl px-4 py-2.5">
      <div className="text-[11px] font-semibold text-text-muted mb-1.5">{title}</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 sm:gap-x-8 gap-y-1.5">
        {visible.map((it) => {
          const Value = it.text ? 'span' : FitText;
          return (
            <div key={it.label} className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] text-text-muted shrink-0">{it.label}</span>
              <Value
                className={`text-[13px] font-semibold text-left ${it.text ? 'truncate' : ''} ${it.cls || 'text-text-primary'}`}
                dir="ltr"
                title={typeof it.value === 'string' ? it.value : undefined}
              >
                {it.value}
              </Value>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TradeDetailModal({
  trade,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onShare,
  accountBalance = 0,
  strictAccount = false,
  customFields = [],
}) {
  // The price of now, from the chart of an open trade.
  const [now, setNow] = useState(null);
  const onPrice = useCallback((next) => setNow({ ...next, trade }), [trade]);
  if (!trade) return null;

  const pair = trade.pair || trade.symbol || '';
  const pnl = trade.netPnl ?? trade.pnl ?? 0;
  // Same predicate as the table: a broker CSV import is status:'closed' with
  // pnlFromExchange but no exit price, and must not read as "open" here.
  const status =
    trade.status === 'partial'
      ? 'partial'
      : isClosedTrade(trade)
        ? 'closed'
        : 'open';
  const pnlColor = (v) =>
    v > 0 ? 'text-profit' : v < 0 ? 'text-loss' : 'text-breakeven';

  const isFutures = trade.assetClass === 'futures_cme';
  // A broker's own instrument (BTCUSD as a CFD) is in lots too, though it is not in our list.
  const isCfd = isCfdSpec(trade.contract) || isCfdSpec(getContractSpec(trade.contract?.symbol || trade.pair || trade.symbol));
  const sizeCount = trade.contract?.contracts ?? trade.quantity ?? null;
  const formatLots = (v) => {
    const n = num(v);
    if (n === null) return null;
    const rounded = Math.round(n * 10000) / 10000;
    return String(rounded);
  };

  // Same clock as the analytics KPI and the duration chart: exit − entry,
  // and only when the exit is actually later. createdAt is not a close time.
  const durationMs = tradeDurationMs(trade);
  const durationHours = durationMs == null ? null : durationMs / 3_600_000;

  // Unsigned dollars (size, risk, fees) still use the shared formatter so the
  // digits and the "$" stay isolated in RTL. The leading "+" is for P&L only.
  const formatMoney = (v) => {
    const n = num(v);
    if (n === null) return null;
    return formatCurrency(Math.abs(n)).replace('+', '');
  };

  // P&L in dollars, like the table. A yen pair that waits for its exchange rate
  // shows "1,900.00 JPY". No lot spec means no P&L at all.
  const currency = trade.contract?.currency;
  const hasPnl = num(trade.netPnl) !== null || num(trade.pnl) !== null;
  const signed = (v) => formatQuoteAmount(v, currency, { signed: true }) || formatCurrency(v);
  const formatPnl = (v) => (hasPnl ? signed(v) : '—');
  // Cents say nothing about a position of thousands, and take room on a phone.
  const formatSize = (v) => {
    const n = num(v);
    if (n === null) return null;
    const digits = Math.abs(n) < 1000 ? 2 : 0;
    return formatQuoteAmount(n, currency, { digits }) || formatCurrency(Math.abs(n), digits).replace('+', '');
  };
  const costs = tradeCosts(trade);
  const costItems = costs.split
    ? [
      { label: 'עמלה', value: formatCost(costs.commission, currency) },
      { label: 'סוואפ', value: formatCost(costs.swap, currency) },
    ]
    : [{ label: 'עמלות', value: num(trade.fees) === null ? null : formatCost(costs.total, currency) }];
  // A running trade has costs but no result to take them from yet.
  const showsResult = status !== 'open' && hasPnl;

  // TradingView links on the trade (up to four). Legacy single URL included.
  const chartLinks = tradeChartLinks(trade);

  // ── Details ───────────────────────────────────────────────────────
  const partialExits =
    Array.isArray(trade.exits) && trade.exits.length > 1 ? trade.exits : null;
  const mistakeList = asStringList(trade.mistakes);
  const mistakes = mistakeList.length ? mistakeList : null;
  const tagList = asStringList(trade.tags);
  const tags = tagList.length ? tagList : null;
  // Boolean() — a bare `tags && tags.length` evaluates to the NUMBER 0 for an
  // empty array, and React renders that 0 as literal text at the bottom.
  const hasTags = Boolean(tags && tags.length);
  const setups = tradeSetups(trade);

  // ── Handlers ──────────────────────────────────────────────────────
  const handleShare = () => {
    onClose?.();
    onShare?.(trade);
  };
  const handleEdit = () => {
    onClose?.();
    onEdit?.(trade);
  };
  const handleDelete = () => {
    onClose?.();
    onDelete?.(trade);
  };

  // ── Status badge ──────────────────────────────────────────────────
  const live = now?.trade === trade ? now : null;
  const waits = status === 'open' && (live ? live.waits : isWaiting(trade));
  const statusBadge = waits
    ? { cls: 'bg-bg-tertiary text-text-muted', text: 'Limit ממתין' }
    : status === 'open'
      ? { cls: 'bg-breakeven/15 text-breakeven', text: 'פתוחה' }
      : status === 'partial'
        ? { cls: 'bg-breakeven/15 text-breakeven', text: 'חלקית' }
        : { cls: 'bg-bg-tertiary text-text-muted', text: 'נסגרה' };

  // An open trade has no result yet. What it makes at the price on the chart, before costs.
  const floating = status === 'open' && live && !waits ? floatingResult(trade, live.price) : null;
  const result = floating ? floating.pnl ?? 0 : pnl;
  const shownReturn = status !== 'open'
    ? tradeShownPercent(trade, accountBalance, { strictAccount })
    : floating && tradeShownPercent(trade, accountBalance, {
      net: isInDollars(trade) ? floating.pnl ?? NaN : NaN, positionPercent: computeUnrealized(trade, live.price)?.percent, strictAccount,
    });
  const returnPct = shownReturn?.percent;
  const kpis = [
    {
      label: floating ? 'רווח/הפסד צף' : 'רווח/הפסד נטו',
      value: !floating ? formatPnl(pnl) : floating.pnl === null ? '—' : signed(floating.pnl),
      cls: `text-2xl sm:text-3xl font-bold ${pnlColor(result)}`,
    },
    {
      label: !shownReturn ? 'תשואה נטו' : shownReturn.onAccount ? 'תשואה על היתרה' : 'תשואה על הפוזיציה',
      value: returnPct == null ? '—' : formatPercent(returnPct),
      cls: `text-xl sm:text-2xl font-bold ${returnPct == null ? 'text-text-primary' : pnlColor(returnPct)}`,
    },
    {
      label: floating ? 'מכפיל R' : 'מכפיל R נטו',
      value: floating ? (floating.r === null ? '—' : formatSignedR(floating.r)) : status === 'open' ? '—' : formatSignedR(signedTradeR(trade)),
      cls: 'text-xl sm:text-2xl font-bold text-text-primary',
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${pair} · פרטי עסקה`}
      maxWidth="max-w-3xl"
    >
      {/* 1) Header strip — badges on the right, actions on the left (RTL) */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {trade.direction === 'short' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-short/15 text-short px-2.5 py-1 text-xs font-semibold">
            <TrendingDown className="w-3.5 h-3.5" />
            שורט
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-long/15 text-long px-2.5 py-1 text-xs font-semibold">
            <TrendingUp className="w-3.5 h-3.5" />
            לונג
          </span>
        )}
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadge.cls}`}
        >
          {statusBadge.text}
        </span>
        <span className="text-text-muted text-xs" dir="ltr">
          {formatDateTime(toDate(trade.entryDate))}
        </span>
        {durationHours !== null && (
          <span className="text-text-muted text-xs">· {formatDuration(durationHours)}</span>
        )}

        <div className="ms-auto flex items-center gap-1">
          {status !== 'open' && onShare && (
            <button
              type="button"
              onClick={handleShare}
              title="שיתוף"
              aria-label="שיתוף"
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={handleEdit}
              title="עריכה"
              aria-label="עריכה"
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={handleDelete}
              title="מחיקה"
              aria-label="מחיקה"
              className="p-2 rounded-lg text-text-muted hover:text-loss hover:bg-loss/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2) KPI hero — the three numbers that matter, one glance */}
      <div
        className={`rounded-2xl border bg-bg-tertiary mb-3 grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-3 divide-x divide-x-reverse divide-border-primary ${
          result > 0 ? 'border-profit/25' : result < 0 ? 'border-loss/25' : 'border-border-primary'
        }`}
      >
        {kpis.map((k) => (
          <div key={k.label} className="min-w-0 px-1.5 sm:px-3 py-3 text-center">
            <div className="text-[11px] text-text-muted mb-0.5">{k.label}</div>
            <FitText as="div" className={k.cls} dir="ltr">{k.value}</FitText>
          </div>
        ))}
      </div>

      <TradeChartCard key={`chart-${trade.id}`} trade={trade} onPrice={onPrice} />

      {/* 3) From gross to net, levels, trade info — compact horizontal strips */}
      <div className="space-y-3">
        {showsResult && (
          <Strip
            title="רווח ברוטו ונטו"
            items={[
              { label: 'ברוטו', value: formatPnl(grossPnl(trade)) },
              ...costItems,
              { label: 'נטו', value: formatPnl(pnl), cls: pnlColor(pnl) },
              // What the profit was turned into dollars with.
              { label: `שער ${trade.contract?.quote}`, value: rateNumber(trade.contract) },
            ]}
          />
        )}
        <Strip
          title="רמות מחיר"
          items={[
            { label: 'כניסה', value: formatPrice(trade.entryPrice) },
            { label: 'סטופ', value: num(trade.stopLoss) > 0 ? formatPrice(trade.stopLoss) : null, cls: 'text-loss' },
            ...(partialExits
              ? partialExits.map((e, i) => ({
                  label: `TP${i + 1} · ${e.percent}%`,
                  value: formatPrice(e.price),
                  cls: pnlColor((trade.direction === 'short' ? -1 : 1) * (num(e.price) - num(trade.entryPrice))),
                }))
              : []),
            {
              label: partialExits ? 'סגירה (משוקלל)' : 'סגירה',
              // Closed imports may have no exit price — hide the row instead of "0".
              value: status === 'open' || !(Number(trade.exitPrice) > 0) ? null : formatPrice(trade.exitPrice),
              cls: pnlColor(pnl),
            },
          ]}
        />
        <Strip
          title="פרטי עסקה"
          items={[
            { label: 'גודל פוזיציה', value: formatSize(trade.positionSize) },
            { label: 'סיכון', value: initialRiskUsd(trade) > 0 ? formatMoney(initialRiskUsd(trade)) : null },
            {
              label: isCfd ? 'לוטים' : isFutures ? 'חוזים' : 'מינוף',
              value: isCfd || isFutures
                ? formatLots(sizeCount)
                : trade.leverage ? `x${trade.leverage}` : null,
            },
            ...(showsResult ? [] : costItems),
            { label: 'אסטרטגיה', value: trade.strategy || null, text: true },
            { label: 'סטאפ', value: setups.length ? setups.map(setupLabel).join(' · ') : null, text: true },
            { label: 'טריגר', value: trade.trigger || null, text: true },
            { label: 'טווח זמן', value: trade.timeframe || null, text: true },
            { label: 'סשן', value: trade.session || null, text: true },
            { label: 'איך נסגרה', value: status === 'closed' ? CLOSE_REASON_LABELS[trade.closeReason] || null : null, text: true },
          ]}
        />
        {trade.accountCurrency && (
          <p className="text-[11px] text-text-muted px-1">
            החשבון אצל הברוקר ב-<bdi>{trade.accountCurrency}</bdi>. {isInDollars(trade)
              ? 'הסכומים הומרו לדולר לפי השער ביום הסגירה.'
              : 'אין כרגע שער למטבע הזה, ולכן הסכומים כאן לא הומרו ולא נכנסים לסיכומים.'}
          </p>
        )}
      </div>

      {status === 'closed' && <TradeExcursion key={`path-${trade.id}`} trade={trade} />}

      {/* 5) Full-width details */}
      <div className="mt-3 space-y-3 text-xs">
        <MarketContextLine trade={trade} />
        {MENTAL_FIELDS.some((f) => trade[f.key]) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-bg-tertiary/60 border border-border-primary/60 rounded-xl px-3 py-2">
            <span className="text-[11px] text-text-muted font-semibold">מנטלי</span>
            {MENTAL_FIELDS.map((f) => {
              const val = trade[f.key];
              if (!val) return null;
              // On an inverted scale a high score is the bad outcome, so both
              // the colour and the wording have to flip with it.
              const good = f.invert ? val <= 2 : val >= 4;
              const bad = f.invert ? val >= 4 : val <= 2;
              let tone = 'text-text-primary';
              if (good) tone = 'text-profit';
              else if (bad) tone = 'text-loss';
              return (
                <span key={f.key} className="text-text-secondary whitespace-nowrap">
                  {f.label}{' '}
                  <span
                    className={`font-semibold ${tone}`}
                    dir="ltr"
                    title={(f.invert ? STRESS_LABELS : RATING_LABELS)[val]}
                  >
                    {val}/5
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {mistakes && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-text-muted">טעויות:</span>
            <span className="text-loss">
              {mistakes.map((m) => MISTAKE_LABELS[m] || m).join(', ')}
            </span>
          </div>
        )}

        {trade.entryReason && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-text-muted">סיבת כניסה:</span>
            <span className="text-text-secondary">{trade.entryReason}</span>
          </div>
        )}

        {customFields.length > 0 && (
          <CustomAnswers trade={trade} fields={customFields} />
        )}

        {hasTags && (
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((tag, i) => (
              <span
                key={i}
                className="rounded-full bg-bg-tertiary border border-border-primary px-2 py-0.5 text-text-secondary"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {trade.notes && (
          <div className="flex flex-wrap items-start gap-1.5">
            <span className="text-text-muted">הערות:</span>
            <span className="text-text-secondary whitespace-pre-wrap">
              {trade.notes}
            </span>
          </div>
        )}
      </div>

      {chartLinks.map((url) => (
        <TradingViewPreview key={url} url={url} pair={pair} />
      ))}

      {/* Legacy data-URL screenshots, read-only. Hidden when the trade has none. */}
      {trade.id && <TradeScreenshots key={trade.id} tradeId={trade.id} pair={pair} />}
    </Modal>
  );
}

function CustomAnswers({ trade, fields }) {
  const rows = fields.map((field) => {
    const value = readCustomValue(trade, field);
    if (value == null || value === '') return null;
    return { id: field.id, name: field.name, value: String(value), numeric: field.type === 'number' };
  }).filter(Boolean);
  if (!rows.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="custom-answers">
      {rows.map((row) => (
        <span key={row.id} className="text-text-secondary">
          <span className="text-text-muted">{row.name}: </span>
          <span dir={row.numeric ? 'ltr' : undefined} className="text-text-primary font-medium">{row.value}</span>
        </span>
      ))}
    </div>
  );
}
