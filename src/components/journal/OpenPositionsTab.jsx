import { Suspense, useMemo, useState } from 'react';
import { lazyWithChunkReload as lazy } from '../../utils/chunkReload';
import { ListOrdered, Layers, RefreshCw, Settings2, TriangleAlert } from 'lucide-react';
import Card from '../shared/Card';
import Skeleton from '../shared/Skeleton';
import EmptyState from '../shared/EmptyState';
import ExchangeLogo from '../shared/ExchangeLogo';
import TerminalPositions from '../terminal/TerminalPositions';
import TerminalOrders from '../terminal/TerminalOrders';
import { Num } from '../terminal/terminalUi';
import { useNow, useMedia } from '../terminal/terminalHooks';
import { JOURNAL_POLL_MS, useTerminalData } from '../../hooks/useTerminalData';
import { useJournalContext } from '../../contexts/JournalContext';
import {
  EXCHANGE_LABELS, positionMetrics, positionTotals, journalTradeForPosition, saneLiveMark,
  fmtUsd, fmtPct, agoLabel, pnlTone, syncedBalanceFor,
} from '../../utils/terminal';
import { positionsText } from '../../utils/hebrewCount';

const ExchangeSettings = lazy(() => import('../exchange/ExchangeSettings'));

const posKey = (p) => `${p.source}|${p.externalId || ''}|${p.pair}|${p.direction}`;

function UpdatedLabel({ at, refreshing }) {
  const now = useNow(1000);
  return (
    <span className="text-[11px] text-text-muted whitespace-nowrap" aria-live="polite">
      {refreshing ? 'מרענן…' : (at ? `עודכן ${agoLabel(at, now)}` : 'טוען…')}
    </span>
  );
}

function balanceTitle({ balance, equity }) {
  const base = `יתרת ארנק ${fmtUsd(balance)}, בלי רווח/הפסד לא ממומש`;
  return equity != null && Math.abs(equity - balance) >= 0.005
    ? `${base}. כולל פוזיציות פתוחות: ${fmtUsd(equity)}`
    : base;
}

// Exchange marks are mostly wordmarks (Bybit, OKX). A wide tile keeps them
// readable instead of squeezing them into a 28px circle.
function HeaderLogo({ exchange }) {
  return (
    <span className="h-8 sm:h-9 px-1.5 sm:px-2 rounded-xl border border-border-primary bg-bg-tertiary inline-flex items-center justify-center shrink-0" data-testid={`header-logo-${exchange}`}>
      <ExchangeLogo exchange={exchange} size="h-4 w-10 sm:h-5 sm:w-12" />
    </span>
  );
}

// One row: each exchange with its synced balance (green, the number you look
// for), then the status and when it was last updated, then the actions.
export function ConnectionHeader({ exchanges, healthy, lastUpdated, refreshing, onRefresh, manage, onManage, syncedBalance = null }) {
  return (
    <Card data-testid="exchange-connection" className="rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
          {exchanges.map((ex) => {
            const synced = syncedBalanceFor(ex, syncedBalance);
            return (
              <span key={ex} className="inline-flex items-center gap-2 min-w-0 shrink-0">
                <HeaderLogo exchange={ex} />
                <span className="hidden sm:inline text-sm font-bold text-text-primary truncate">{EXCHANGE_LABELS[ex] || ex}</span>
                {synced && (
                  <span data-testid={`synced-balance-${ex}`} className="shrink-0">
                    <Num title={balanceTitle(synced)} className="text-base sm:text-lg font-bold text-profit leading-none">
                      {fmtUsd(synced.balance)}
                    </Num>
                  </span>
                )}
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${healthy ? 'bg-profit' : 'bg-breakeven'}`} title={healthy ? 'מחובר' : 'דורש טיפול'} />
          <span className={`hidden sm:inline text-[11px] font-semibold shrink-0 ${healthy ? 'text-profit' : 'text-breakeven'}`}>{healthy ? 'מחובר' : 'דורש טיפול'}</span>
          <span className="hidden sm:inline text-text-muted text-[11px]" aria-hidden="true">·</span>
          <span className="min-w-0 truncate"><UpdatedLabel at={lastUpdated} refreshing={refreshing} /></span>
        </div>
        <button type="button" onClick={onRefresh} disabled={refreshing} className="w-8 h-8 shrink-0 rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary grid place-items-center cursor-pointer disabled:opacity-50" title="רענון" aria-label="רענון">
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" data-testid="manage-connection" aria-expanded={manage} onClick={onManage}
          className={`h-8 min-w-8 shrink-0 px-2 sm:px-2.5 inline-flex items-center justify-center rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${manage ? 'border-accent-primary/40 bg-accent-primary/15 text-accent-primary' : 'border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary'}`}>
          <Settings2 className="w-3.5 h-3.5 sm:hidden" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">ניהול חיבור</span>
        </button>
      </div>
    </Card>
  );
}

function ExchangeChips({ exchanges, value, onChange, counts }) {
  const chip = (on) => `inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
    on ? 'border-accent-primary/40 bg-accent-primary/12 text-accent-hover' : 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary'
  }`;
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="סינון לפי בורסה">
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')} className={chip(value === 'all')}>הכל</button>
      {exchanges.map((ex) => (
        <button key={ex} type="button" aria-pressed={value === ex} onClick={() => onChange(ex)} className={chip(value === ex)}>
          {EXCHANGE_LABELS[ex] || ex}
          {counts[ex] > 0 && <Num className="text-[10px] opacity-75">{counts[ex]}</Num>}
        </button>
      ))}
    </div>
  );
}

function Totals({ totals, count }) {
  const cell = 'min-w-0 rounded-xl bg-bg-tertiary border border-border-primary px-3 py-2';
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
      <div className={cell}>
        <div className="text-[10px] text-text-muted">שווי כולל · {positionsText(count)}</div>
        <Num className="text-sm md:text-base font-bold text-text-primary">{fmtUsd(totals.value)}</Num>
      </div>
      <div className={cell}>
        <div className="text-[10px] text-text-muted">רווח/הפסד לא ממומש</div>
        <div className="flex items-baseline gap-2">
          <Num className={`text-sm md:text-base font-bold ${pnlTone(totals.upnl)}`}>{fmtUsd(totals.upnl, { signed: true })}</Num>
          {totals.upnlPct != null && <Num className={`text-[10px] ${pnlTone(totals.upnl)}`}>{fmtPct(totals.upnlPct)}</Num>}
        </div>
      </div>
      <div className={cell}>
        <div className="text-[10px] text-text-muted">מרג׳ין בשימוש</div>
        <Num className="text-sm md:text-base font-bold text-text-primary">{fmtUsd(totals.margin)}</Num>
      </div>
      <div className={cell}>
        <div className="text-[10px] text-text-muted">סיכון פתוח (עד הסטופים)</div>
        <Num className="text-sm md:text-base font-bold text-text-primary">{fmtUsd(totals.risk)}</Num>
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2 py-1" aria-hidden>
      {[0, 1, 2].map((i) => <Skeleton key={i} variant="card" className="h-14" />)}
    </div>
  );
}

function SectionTitle({ children }) {
  return <h3 className="text-sm font-bold text-text-primary mb-2">{children}</h3>;
}

// The journal's בורסה tab: connection status, then open positions, then
// resting orders. Read-only. Polls every 15s while this tab is mounted.
// With no exchange connected, the connect UI is the whole tab.
// `openManage` starts the tab with the connection panel open (the home page's
// "ניהול חיבור" and "+ חבר עוד" land here to add or manage a connection).
export default function OpenPositionsTab({ syncedBalance = null, openManage = false } = {}) {
  const { journals, activeJournalId } = useJournalContext();
  const { connected, snapshots, marks, openTrades, loading, refreshing, lastUpdated, refresh } = useTerminalData({ pollMs: JOURNAL_POLL_MS });
  const [manage, setManage] = useState(openManage);
  // A later request to open the panel (the flag can arrive after the first
  // draw) opens it too. Adjusting state during render, as React recommends
  // for a prop change, rather than an effect.
  const [lastOpenManage, setLastOpenManage] = useState(openManage);
  if (openManage !== lastOpenManage) {
    setLastOpenManage(openManage);
    if (openManage) setManage(true);
  }
  const mobile = useMedia('(max-width: 767px)');
  const [exFilter, setExFilter] = useState('all');

  const journalByExchange = useMemo(() => {
    const map = {};
    for (const j of journals || []) if (j.exchange && !map[j.exchange]) map[j.exchange] = j.name;
    return map;
  }, [journals]);

  const exchanges = useMemo(() => connected || [], [connected]);
  const allPositions = useMemo(
    () => exchanges.flatMap((ex) => (snapshots[ex]?.positions || []).map((p) => ({ ...p, source: p.source || ex }))),
    [exchanges, snapshots],
  );
  const allOrders = useMemo(
    () => exchanges.flatMap((ex) => (snapshots[ex]?.orders || []).map((o) => ({ ...o, exchange: o.exchange || ex }))),
    [exchanges, snapshots],
  );

  const posRows = useMemo(() => allPositions
    .filter((p) => exFilter === 'all' || p.source === exFilter)
    .map((p) => {
      const liveMark = saneLiveMark(p, marks[p.pair]);
      const journalTrade = journalTradeForPosition(p, openTrades);
      return {
        key: posKey(p),
        p,
        m: positionMetrics(p, { liveMark, orders: allOrders, journalTrade }),
        journalName: journalByExchange[p.source] || null,
        inJournal: !!journalTrade,
        live: liveMark > 0,
      };
    })
    .sort((a, b) => b.m.value - a.m.value), [allPositions, allOrders, marks, openTrades, exFilter, journalByExchange]);

  const orderRows = useMemo(() => allOrders
    .filter((o) => exFilter === 'all' || o.exchange === exFilter)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((o) => ({ key: `${o.exchange}|${o.id}`, o, journalName: journalByExchange[o.exchange] || null })), [allOrders, exFilter, journalByExchange]);

  const totals = useMemo(() => positionTotals(posRows), [posRows]);
  const counts = useMemo(() => {
    const c = {};
    for (const p of allPositions) c[p.source] = (c[p.source] || 0) + 1;
    return c;
  }, [allPositions]);

  const problems = exchanges
    .map((ex) => ({ ex, s: snapshots[ex] }))
    .filter(({ s }) => s && (s.error || s.positionsError || s.ordersError || s.ordersPartial));
  const noExchanges = connected !== null && exchanges.length === 0;

  if (connected === null) return <ListSkeleton />;

  if (noExchanges) {
    return (
      <Suspense fallback={<ListSkeleton />}>
        <ExchangeSettings journalId={activeJournalId} embedded />
      </Suspense>
    );
  }

  return (
    <div className="space-y-3">
      <ConnectionHeader
        exchanges={exchanges}
        healthy={problems.length === 0}
        lastUpdated={lastUpdated}
        refreshing={refreshing}
        onRefresh={refresh}
        manage={manage}
        onManage={() => setManage((v) => !v)}
        syncedBalance={syncedBalance}
      />

      {manage && (
        <Suspense fallback={<ListSkeleton />}>
          <ExchangeSettings journalId={activeJournalId} embedded bare />
        </Suspense>
      )}

      {exchanges.length > 1 && <ExchangeChips exchanges={exchanges} value={exFilter} onChange={setExFilter} counts={counts} />}

      <Card className="rounded-2xl p-3 md:p-4 space-y-5">
        {problems.length > 0 && (
          <div className="space-y-1.5">
            {problems.map(({ ex, s }) => (
              <div key={ex} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-breakeven/25 bg-breakeven/10 px-3 py-2 text-[12px] text-text-secondary">
                <TriangleAlert className="w-3.5 h-3.5 text-breakeven shrink-0" />
                <b className="text-text-primary">{EXCHANGE_LABELS[ex] || ex}</b>
                <span className="text-text-muted">—</span>
                <span>{s.error || s.positionsError || s.ordersError || 'חלק מסוגי הפקודות (TP/SL / טריגר) לא נטענו'}</span>
                {(s.reason || /מפתח|חבר מחדש/.test(s.error || s.positionsError || s.ordersError || '')) && (
                  <button type="button" onClick={() => setManage(true)} className="text-accent-primary hover:underline cursor-pointer">עדכון מפתחות</button>
                )}
              </div>
            ))}
          </div>
        )}

        {loading ? (
          <ListSkeleton />
        ) : (
          <>
            <section data-testid="open-positions-section">
              <SectionTitle>פוזיציות פתוחות</SectionTitle>
              {posRows.length ? (
                <div className="space-y-3">
                  <Totals totals={totals} count={posRows.length} />
                  <TerminalPositions rows={posRows} mobile={mobile} />
                </div>
              ) : (
                <EmptyState icon={Layers} title="אין פוזיציות פתוחות" description="כשתפתח פוזיציה באחת הבורסות המחוברות היא תופיע כאן." />
              )}
            </section>
            <section data-testid="open-orders-section">
              <SectionTitle>פקודות פתוחות</SectionTitle>
              {orderRows.length ? (
                <TerminalOrders rows={orderRows} mobile={mobile} />
              ) : (
                <EmptyState icon={ListOrdered} title="אין פקודות פתוחות" description="פקודות לימיט, סטופ ו-TP שממתינות בבורסה יופיעו כאן." />
              )}
            </section>
          </>
        )}
      </Card>
    </div>
  );
}
