import { useMemo } from 'react';
import { TrendingUp, TrendingDown, Landmark, Gem, LineChart, Coins, Grid3X3 } from 'lucide-react';
import { LRM } from '../../utils/formatters';
import { useMarketQuotes } from '../../hooks/useMarketQuotes';
import {
  CAPITAL_MARKETS_STRIP,
  COMMODITIES,
  FOREX,
  INDICES,
  MARKET_CLASSES,
  MOVER_STOCKS,
  SECTORS,
  YIELD_CURVE,
  formatQuotePrice,
  quoteChange,
  splitMovers,
  symbolsOf,
  yieldSpread,
} from '../../utils/marketAssets';

const card = 'bg-bg-secondary border border-border-primary rounded-2xl';

function changeClass(change) {
  if (!change) return 'text-text-muted';
  if (change.value > 0) return 'text-profit';
  if (change.value < 0) return 'text-loss';
  return 'text-text-muted';
}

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

// Asset-class filter for the overview. "הכל" keeps today's crypto overview and
// adds the capital-markets strip above it.
export function MarketClassFilter({ value, onChange }) {
  return (
    <div
      role="radiogroup"
      aria-label="סוג נכס"
      data-testid="market-class-filter"
      className="flex gap-2 overflow-x-auto pb-1 mb-4 -mx-1 px-1 scrollbar-none"
    >
      {MARKET_CLASSES.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            data-class={option.key}
            onClick={() => onChange(option.key)}
            className={`shrink-0 px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-accent-primary/15 border-accent-primary/40 text-accent-hover'
                : 'bg-bg-secondary border-border-primary text-text-secondary hover:border-border-hover hover:text-text-primary'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function ClosedBadge({ quote }) {
  if (quote?.marketState !== 'CLOSED') return null;
  return <span className="text-[10px] text-text-muted">סגור</span>;
}

// One instrument as a card: name, price, daily change.
function QuoteTile({ instrument, quote, loading }) {
  const change = quoteChange(instrument, quote);
  return (
    <div data-testid="quote-tile" data-symbol={instrument.symbol} className={`${card} p-3.5 min-w-0`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-text-primary truncate">{instrument.label}</span>
        <span className="text-[10px] text-text-muted truncate" dir="ltr">{instrument.sub}</span>
      </div>
      {loading && !quote ? (
        <div className="h-6 mt-2 rounded bg-bg-tertiary animate-pulse" />
      ) : (
        <>
          <p className="mt-2 text-xl font-bold num-mono text-text-primary leading-none" dir="ltr" style={{ textAlign: 'right' }}>
            {formatQuotePrice(instrument, quote?.price)}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold num-mono ${changeClass(change)}`}>{change ? `${LRM}${change.text}` : '—'}</span>
            <ClosedBadge quote={quote} />
          </div>
        </>
      )}
    </div>
  );
}

function QuoteGrid({ instruments, quotes, loading, className = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' }) {
  return (
    <div className={`grid gap-3 ${className}`}>
      {instruments.map((instrument) => (
        <QuoteTile key={instrument.symbol} instrument={instrument} quote={quotes[instrument.symbol]} loading={loading} />
      ))}
    </div>
  );
}

// ---- "הכל": the capital-markets strip ---------------------------------------

// Dividers between the strip's groups: two columns on tablets, four on desktop.
const STRIP_GROUP_EDGES = [
  'sm:pe-4 lg:pe-4',
  'sm:border-s sm:ps-4 lg:pe-4',
  'sm:pe-4 lg:border-s lg:ps-4',
  'sm:border-s sm:ps-4',
];

const STRIP_SYMBOLS = symbolsOf(...CAPITAL_MARKETS_STRIP.map((group) => group.items));

export function CapitalMarketsStrip() {
  const { quotes, loading } = useMarketQuotes(STRIP_SYMBOLS);
  return (
    <section data-testid="capital-markets-strip" className={`${card} p-4 mb-5`}>
      <SectionTitle icon={Landmark} aside="מחיר ושינוי יומי">שוק ההון</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-4">
        {CAPITAL_MARKETS_STRIP.map((group, index) => (
          <div
            key={group.key}
            className={`min-w-0 border-border-primary ${STRIP_GROUP_EDGES[index]}`}
          >
            <p className="text-[11px] font-semibold text-text-muted mb-1.5">{group.label}</p>
            <ul className="space-y-1">
              {group.items.map((instrument) => {
                const quote = quotes[instrument.symbol];
                const change = quoteChange(instrument, quote);
                return (
                  <li key={instrument.symbol} data-symbol={instrument.symbol} className="flex items-center gap-2 text-xs py-1">
                    <span className="text-text-secondary truncate">{instrument.label}</span>
                    {loading && !quote ? (
                      <span className="ms-auto h-3 w-24 rounded bg-bg-tertiary animate-pulse" />
                    ) : (
                      <>
                        <span className="ms-auto num-mono text-text-primary" dir="ltr">{formatQuotePrice(instrument, quote?.price)}</span>
                        <span className={`num-mono font-semibold w-16 text-left ${changeClass(change)}`} dir="ltr">{change ? change.text : '—'}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---- מניות --------------------------------------------------------------------

const STOCK_SYMBOLS = symbolsOf(INDICES, SECTORS, MOVER_STOCKS);

// Green or red by the size of the move, capped at ±3%.
function heat(change) {
  if (!change) return undefined;
  const strength = Math.min(Math.abs(change.value) / 3, 1);
  const alpha = (0.08 + strength * 0.32).toFixed(2);
  return { backgroundColor: change.value >= 0 ? `rgba(34,197,94,${alpha})` : `rgba(239,68,68,${alpha})` };
}

function MoverList({ title, icon, rows, tone, quotes }) {
  const Icon = icon;
  return (
    <div className="min-w-0">
      <p className={`flex items-center gap-1.5 text-xs font-semibold mb-2 ${tone}`}>
        <Icon className="w-3.5 h-3.5" /> {title}
      </p>
      {rows.length ? (
        <ul className="space-y-1">
          {rows.map(({ instrument, change }) => (
            <li key={instrument.symbol} className="flex items-center gap-2 text-xs py-1">
              <span className="font-semibold text-text-primary" dir="ltr">{instrument.symbol}</span>
              <span className="ms-auto num-mono text-text-secondary" dir="ltr">{formatQuotePrice(instrument, quotes[instrument.symbol]?.price)}</span>
              <span className={`num-mono font-semibold w-16 text-left ${changeClass(change)}`} dir="ltr">{change.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-text-muted">אין כרגע</p>
      )}
    </div>
  );
}

function StocksView() {
  const { quotes, loading } = useMarketQuotes(STOCK_SYMBOLS);
  const { gainers, losers } = useMemo(() => splitMovers(MOVER_STOCKS, quotes), [quotes]);
  return (
    <div data-testid="market-view-stocks" className="space-y-5 mb-5">
      <section>
        <SectionTitle icon={LineChart}>מדדים</SectionTitle>
        <QuoteGrid instruments={INDICES} quotes={quotes} loading={loading} className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" />
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className={`${card} p-4 lg:col-span-2`}>
          <SectionTitle icon={Grid3X3} aside="קרנות הסקטורים של S&P 500">מפת סקטורים</SectionTitle>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {SECTORS.map((sector) => {
              const change = quoteChange(sector, quotes[sector.symbol]);
              return (
                <div key={sector.symbol} data-symbol={sector.symbol} style={heat(change)}
                  className="rounded-xl border border-border-primary px-3 py-2.5 bg-bg-tertiary/40">
                  <p className="text-xs font-semibold text-text-primary truncate">{sector.label}</p>
                  <p className={`mt-1 text-sm font-bold num-mono ${changeClass(change)}`} dir="ltr" style={{ textAlign: 'right' }}>
                    {change ? change.text : (loading ? '…' : '—')}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
        <section className={`${card} p-4`}>
          <SectionTitle icon={TrendingUp} aside={`מתוך ${MOVER_STOCKS.length} מניות גדולות`}>עולות ויורדות</SectionTitle>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
            <MoverList title="עולות" icon={TrendingUp} rows={gainers} tone="text-profit" quotes={quotes} />
            <MoverList title="יורדות" icon={TrendingDown} rows={losers} tone="text-loss" quotes={quotes} />
          </div>
        </section>
      </div>
    </div>
  );
}

// ---- סחורות -------------------------------------------------------------------

const COMMODITY_SYMBOLS = symbolsOf(COMMODITIES);

function CommoditiesView() {
  const { quotes, loading } = useMarketQuotes(COMMODITY_SYMBOLS);
  return (
    <section data-testid="market-view-commodities" className="mb-5">
      <SectionTitle icon={Gem} aside="חוזים עתידיים, בדולר">סחורות</SectionTitle>
      <QuoteGrid instruments={COMMODITIES} quotes={quotes} loading={loading} />
    </section>
  );
}

// ---- אג"ח ---------------------------------------------------------------------

const BOND_SYMBOLS = symbolsOf(YIELD_CURVE);

// US Treasury curve: today (solid) against the previous close (dashed). The
// lines stretch to the card in SVG; the dots and labels are HTML placed in
// percent, so the text keeps its size on any screen.
function YieldCurveChart({ quotes }) {
  const points = YIELD_CURVE.map((instrument) => ({
    instrument,
    now: quotes[instrument.symbol]?.price,
    prev: quotes[instrument.symbol]?.prevClose,
  }));
  const values = points.flatMap((p) => [p.now, p.prev]).filter((v) => typeof v === 'number');
  if (values.length < 2) {
    return <div className="h-48 grid place-items-center text-xs text-text-muted">טוען את עקום התשואות…</div>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.25, 0.05);
  const lo = min - pad;
  const hi = max + pad;
  const xPct = (i) => 6 + (i * 88) / (points.length - 1);
  const yPct = (v) => ((hi - v) / (hi - lo)) * 100;
  const path = (key) => points
    .map((p, i) => (typeof p[key] === 'number' ? `${xPct(i).toFixed(2)},${yPct(p[key]).toFixed(2)}` : null))
    .filter(Boolean)
    .map((xy, n) => `${n ? 'L' : 'M'}${xy}`)
    .join(' ');
  return (
    <div dir="ltr" role="img" aria-label="עקום התשואות של אג&quot;ח ארה&quot;ב">
      <div className="relative h-44 sm:h-52 mt-6">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
          <path d={path('prev')} fill="none" stroke="currentColor" className="text-text-muted" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
          <path d={path('now')} fill="none" stroke="currentColor" className="text-accent-primary" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {points.map((p, i) => (typeof p.now === 'number' ? (
          <div key={p.instrument.symbol} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${xPct(i)}%`, top: `${yPct(p.now)}%` }}>
            <span className="block w-2.5 h-2.5 rounded-full bg-accent-primary ring-2 ring-bg-primary" />
            <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 text-xs font-semibold num-mono text-text-primary whitespace-nowrap">
              {p.now.toFixed(2)}%
            </span>
          </div>
        ) : null))}
      </div>
      <div className="relative h-5 mt-2">
        {points.map((p, i) => (
          <span key={p.instrument.symbol} className="absolute -translate-x-1/2 text-[11px] text-text-muted whitespace-nowrap" style={{ left: `${xPct(i)}%` }}>
            {p.instrument.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function SpreadCard({ label, spread }) {
  const inverted = spread != null && spread < 0;
  return (
    <div data-testid="yield-spread" className={`${card} p-3.5`}>
      <p className="text-xs text-text-muted">{label}</p>
      <p className={`mt-1.5 text-xl font-bold num-mono ${spread == null ? 'text-text-muted' : inverted ? 'text-loss' : 'text-profit'}`} dir="ltr" style={{ textAlign: 'right' }}>
        {spread == null ? '—' : `${spread > 0 ? '+' : ''}${spread} bp`}
      </p>
      <p className="mt-1 text-[11px] text-text-muted">
        {spread == null ? '' : inverted ? 'עקום הפוך: התשואה הקצרה גבוהה מהארוכה' : 'עקום חיובי'}
      </p>
    </div>
  );
}

function BondsView() {
  const { quotes, loading } = useMarketQuotes(BOND_SYMBOLS);
  return (
    <div data-testid="market-view-bonds" className="space-y-4 mb-5">
      <section className={`${card} p-4`}>
        <SectionTitle icon={LineChart} aside="היום מול הסגירה הקודמת (מקווקו)">עקום התשואות, אג"ח ארה"ב</SectionTitle>
        <YieldCurveChart quotes={quotes} />
      </section>
      <div className="grid grid-cols-2 gap-3">
        <SpreadCard label="פער 10 שנים - 2 שנים" spread={yieldSpread(quotes, '^TNX', '2YY=F')} />
        <SpreadCard label="פער 10 שנים - 3 חודשים" spread={yieldSpread(quotes, '^TNX', '^IRX')} />
      </div>
      <QuoteGrid instruments={YIELD_CURVE} quotes={quotes} loading={loading} className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" />
    </div>
  );
}

// ---- מט"ח ---------------------------------------------------------------------

const FOREX_SYMBOLS = symbolsOf(FOREX);

function ForexView() {
  const { quotes, loading } = useMarketQuotes(FOREX_SYMBOLS);
  return (
    <section data-testid="market-view-forex" className="mb-5">
      <SectionTitle icon={Coins} aside="שערים חיים, לא שער יציג">מט"ח</SectionTitle>
      <QuoteGrid instruments={FOREX} quotes={quotes} loading={loading} />
    </section>
  );
}

const VIEWS = {
  stocks: StocksView,
  commodities: CommoditiesView,
  bonds: BondsView,
  forex: ForexView,
};

// The view for a non-crypto asset class; null for "הכל" and "קריפטו".
export function CapitalMarketsView({ assetClass }) {
  const View = VIEWS[assetClass];
  return View ? <View /> : null;
}
