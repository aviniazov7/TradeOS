import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Briefcase, ExternalLink, Users, Waves } from 'lucide-react';
import WhalesPage from '../whales/WhalesPage';
import { useInsiderTrades } from '../../hooks/useInsiderTrades';
import {
  FLOW_VIEWS,
  MIN_VALUE_OPTIONS,
  SIDE_OPTIONS,
  clusterBuys,
  filterTrades,
  formatDay,
  formatUsdShort,
  insiderRole,
  isFlowView,
  summarizeTrades,
} from '../../utils/insiderTrades';
import { countText } from '../../utils/hebrewCount';

const card = 'bg-bg-secondary border border-border-primary rounded-2xl';
const CLUSTER_MIN_VALUE = 25_000;

function SectionTitle({ icon, children, aside }) {
  const Icon = icon;
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon className="w-4 h-4 text-accent-primary shrink-0" />
      <h2 className="text-sm font-semibold text-text-primary">{children}</h2>
      {aside && <span className="ms-auto text-[11px] text-text-muted">{aside}</span>}
    </div>
  );
}

function Chips({ label, options, value, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={`chips-${name}`} className="flex gap-1.5 overflow-x-auto scrollbar-none">
      {options.map((o) => {
        const key = o.key ?? o.value;
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={active}
            data-value={key}
            onClick={() => onChange(key)}
            className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-accent-primary/15 border-accent-primary/40 text-accent-hover'
                : 'bg-bg-secondary border-border-primary text-text-secondary hover:border-border-hover hover:text-text-primary'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function SummaryCard({ label, value, sub, tone }) {
  return (
    <div className={`${card} p-3.5 min-w-0`}>
      <p className="text-xs text-text-muted">{label}</p>
      <p className={`mt-1.5 text-xl font-bold num-mono leading-none ${tone}`} dir="ltr" style={{ textAlign: 'right' }}>{value}</p>
      <p className="mt-1.5 text-[11px] text-text-muted truncate">{sub}</p>
    </div>
  );
}

function errorText(error) {
  if (error === 'sec_contact_missing') return 'הפיד של דיווחי ה-SEC עוד לא הוגדר בשרת.';
  return 'לא הצלחנו לטעון את דיווחי בעלי העניין כרגע. ננסה שוב בעוד כמה דקות.';
}

function TradeRow({ trade }) {
  const buy = trade.side === 'buy';
  return (
    <li data-testid="insider-row" data-side={trade.side} className="grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-0.5 items-center py-2.5 border-b border-border-primary last:border-0">
      <span className={`row-span-3 sm:row-span-2 self-center text-[11px] font-bold px-2 py-1 rounded-lg ${buy ? 'bg-profit/12 text-profit' : 'bg-loss/12 text-loss'}`}>
        {buy ? 'קנייה' : 'מכירה'}
      </span>
      <div className="min-w-0 flex items-baseline gap-2">
        <span className="text-sm font-bold text-text-primary" dir="ltr">{trade.ticker || '—'}</span>
        <span className="text-xs text-text-muted truncate" dir="ltr">{trade.company}</span>
      </div>
      <span className={`text-sm font-bold num-mono ${buy ? 'text-profit' : 'text-loss'}`} dir="ltr">{formatUsdShort(trade.value)}</span>
      <div className="min-w-0 col-span-2 sm:col-span-1 text-[11px] text-text-secondary truncate">
        <span dir="ltr">{trade.insider}</span>
        <span className="text-text-muted"> · {insiderRole(trade)}</span>
        {trade.plan && <span className="text-text-muted"> · לפי תוכנית מראש</span>}
      </div>
      <div className="col-start-2 col-span-2 sm:col-start-auto sm:col-span-1 text-[11px] text-text-muted flex items-center gap-2 sm:justify-end whitespace-nowrap">
        <span className="num-mono" dir="ltr">{Number(trade.shares).toLocaleString('en-US')}{trade.price ? ` @ $${trade.price}` : ''}</span>
        <span className="num-mono">{formatDay(trade.date)}</span>
        {trade.url && (
          <a href={trade.url} target="_blank" rel="noopener noreferrer" aria-label={`הדיווח של ${trade.ticker} ב-SEC`} className="text-text-muted hover:text-accent-hover">
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </li>
  );
}

// Stock insiders: open-market buys and sells reported to the SEC (Form 4).
function InsiderPanel({ compact = false }) {
  const { trades, error, loading } = useInsiderTrades();
  const [side, setSide] = useState('all');
  const [min, setMin] = useState(100_000);
  const filtered = useMemo(() => filterTrades(trades, { side, min }), [trades, side, min]);
  const totals = useMemo(() => summarizeTrades(filterTrades(trades, { min })), [trades, min]);
  // Small automatic plan buys (employee share plans: many insiders, same day,
  // same price, a few thousand dollars each) are not a signal.
  const clusters = useMemo(() => clusterBuys(filterTrades(trades, { min: Math.max(min, CLUSTER_MIN_VALUE) })), [trades, min]);
  const rows = compact ? filtered.slice(0, 8) : filtered.slice(0, 80);
  // With no trades and a failed load, the totals would read "$0, 0 filings",
  // which looks like a quiet week. Show only the reason instead. While the
  // first load runs, the totals show a dash rather than zero.
  const unavailable = Boolean(error) && !trades.length;
  const waiting = loading && !trades.length;
  const money = (v) => (waiting ? '—' : formatUsdShort(v));
  const filings = (n) => (waiting ? '—' : countText(n, 'דיווח אחד', 'דיווחים'));

  return (
    <section data-testid="insider-panel" className="space-y-3">
      <SectionTitle icon={Briefcase} aside="דיווחי Form 4 ל-SEC, 7 ימים אחרונים">מניות: קניות ומכירות של בעלי עניין</SectionTitle>
      {!unavailable && (
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" data-testid="insider-summary">
        <SummaryCard label="קניות בעלי עניין" value={money(totals.buyValue)} sub={filings(totals.buyCount)} tone="text-profit" />
        <SummaryCard label="מכירות בעלי עניין" value={money(totals.sellValue)} sub={filings(totals.sellCount)} tone="text-loss" />
        <div className={`${card} p-3.5 min-w-0 col-span-2 lg:col-span-1`} data-testid="insider-clusters">
          <p className="text-xs text-text-muted flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> כמה בעלי עניין קנו את אותה מניה</p>
          {clusters.length ? (
            <p className="mt-2 text-sm font-semibold text-text-primary truncate" dir="ltr" style={{ textAlign: 'right' }}>
              {clusters.slice(0, 4).map((c) => `${c.ticker} (${c.insiders})`).join(' · ')}
            </p>
          ) : (
            <p className="mt-2 text-xs text-text-muted">{waiting ? '—' : 'אין כרגע'}</p>
          )}
        </div>
      </div>
      )}

      <div className={`${card} p-4`}>
        {!unavailable && (
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Chips name="side" label="כיוון" options={SIDE_OPTIONS} value={side} onChange={setSide} />
            <span className="w-px h-5 bg-border-primary mx-1 hidden sm:block" />
            <Chips name="min" label="סכום מינימלי" options={MIN_VALUE_OPTIONS} value={min} onChange={setMin} />
          </div>
        )}
        {waiting ? (
          <div className="space-y-2 py-2">{[0, 1, 2].map((n) => <div key={n} className="h-10 rounded-lg bg-bg-tertiary animate-pulse" />)}</div>
        ) : unavailable ? (
          <p data-testid="insider-error" className="py-6 text-center text-xs text-text-muted">{errorText(error)}</p>
        ) : rows.length ? (
          <ul>{rows.map((t) => <TradeRow key={t.id} trade={t} />)}</ul>
        ) : (
          <p className="py-6 text-center text-xs text-text-muted">אין דיווחים שעונים על הסינון</p>
        )}
        <p className="mt-3 text-[11px] text-text-muted leading-relaxed">
          קנייה או מכירה בשוק הפתוח של מנהלים, דירקטורים ובעלי 10% ומעלה, כפי שדווחו ל-SEC. מענקים, מימוש אופציות ומכירה לתשלום מס לא נכללים.
        </p>
      </div>
    </section>
  );
}

// "כסף גדול": where the big money moves, in stocks and in crypto. The view
// lives in ?flow= so links land on it.
export default function BigMoney() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = isFlowView(searchParams.get('flow')) ? searchParams.get('flow') : 'all';
  const setView = (key) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev);
    if (key === 'all') next.delete('flow'); else next.set('flow', key);
    return next;
  }, { replace: true });

  return (
    <div data-testid="big-money" className="space-y-5">
      <Chips name="flow" label="שוק" options={FLOW_VIEWS} value={view} onChange={setView} />
      {view !== 'crypto' && <InsiderPanel compact={view === 'all'} />}
      {view !== 'stocks' && (
        <section data-testid="crypto-whales">
          {view === 'all' && <SectionTitle icon={Waves}>קריפטו: לווייתנים, עסקאות ענק וחיסולים</SectionTitle>}
          <WhalesPage embedded />
        </section>
      )}
    </div>
  );
}

