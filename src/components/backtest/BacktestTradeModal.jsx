import { useState } from 'react';
import { ExternalLink, Pencil, Trash2, TrendingUp, TrendingDown } from 'lucide-react';
import Modal from '../shared/Modal';
import MarketContextLine from '../shared/MarketContextLine';
import CoinIcon from '../shared/CoinIcon';
import TradeChart from './TradeChart';
import { TradeNewsList } from './TradeNews';
import { formatDateTime, formatDuration } from '../../utils/formatters';
import { EXIT_REASONS } from '../../utils/replaySession';
import { shortR } from '../../utils/replayDraft';
import { safeHttpUrl } from '../../utils/urls';
import { formatRText } from '../../utils/signedNumbers';
import { readTradeNews } from '../../utils/econNews';
import { PRICE_FIELDS, measuredExits, readPrices } from '../../utils/backtestPrices';

// A TradingView snapshot short-link (tradingview.com/x/SLUG) exposes its image
// at s3.tradingview.com/snapshots/<first-char-lowercase>/SLUG.png — derive it so
// we can show a real preview, and fall back to a plain link if it doesn't load.
function tvSnapshotImg(url) {
  const m = String(url || '').match(/tradingview\.com\/x\/([A-Za-z0-9]+)/);
  if (!m) return null;
  const slug = m[1];
  return `https://s3.tradingview.com/snapshots/${slug[0].toLowerCase()}/${slug}.png`;
}

function ChartPreview({ url, label, accent, maxImgHeight }) {
  const [failed, setFailed] = useState(false);
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  const img = tvSnapshotImg(safe);
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className={`text-xs font-semibold ${accent}`}>{label}</span>
        <a href={safe} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[11px] text-text-muted hover:text-accent-primary transition-colors">
          <ExternalLink className="w-3 h-3" /> פתח ב-TradingView
        </a>
      </div>
      {img && !failed ? (
        // The frame hugs the picture: when the height cap makes it narrower
        // than the column, it is centred instead of letterboxed.
        <a href={safe} target="_blank" rel="noopener noreferrer" className="block w-fit max-w-full mx-auto rounded-xl overflow-hidden border border-border-primary hover:border-accent-primary/40 transition-colors">
          <img src={img} alt={label} loading="lazy" onError={() => setFailed(true)}
            className="block max-w-full h-auto"
            style={maxImgHeight ? { maxHeight: maxImgHeight } : undefined} />
        </a>
      ) : (
        <a href={safe} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 h-24 rounded-xl border border-dashed border-border-primary text-sm text-text-muted hover:text-accent-primary hover:border-accent-primary/40 transition-colors">
          <ExternalLink className="w-4 h-4" /> צפה בצ׳ארט
        </a>
      )}
    </div>
  );
}

// One metric cell in the modal's grid (module-level so it isn't recreated on render).
function Cell({ label, value }) {
  return (
    <div className="bg-bg-tertiary/50 rounded-lg p-2.5 min-w-0">
      <div className="text-[10px] text-text-muted">{label}</div>
      {/* A long name goes on to a second line. It is never cut. */}
      <div dir="auto" className="text-sm font-bold leading-snug text-text-primary text-right mt-0.5 break-words">{value || '–'}</div>
    </div>
  );
}

const ENTRY_KIND = { market: 'במחיר השוק', stop: 'פריצה', limit: 'לימיט' };
const Price = ({ value }) => (Number.isFinite(value) ? <span dir="ltr">{value.toLocaleString('en-US', { maximumFractionDigits: 8 })}</span> : '-');
const RText = ({ value }) => (Number.isFinite(value) ? <span dir="ltr" className={`num-ltr ${value > 0 ? 'text-profit' : value < 0 ? 'text-loss' : ''}`}>{shortR(value)}</span> : '-');

/** A trade that was closed in parts: how much, why (the simulator knows), where, and the R of each. */
function ExitList({ exits }) {
  if (exits.length < 2) return null;
  return (
    <ul className="rounded-lg bg-bg-tertiary/50 divide-y divide-border-primary text-xs" aria-label="יציאות">
      {exits.map((x, i) => (
        <li key={i} className="flex items-center gap-2 px-2.5 py-2">
          <span dir="ltr" className="font-bold text-text-primary min-w-10 text-right">{x.percent}%</span>
          <span className="text-text-muted">{EXIT_REASONS[x.reason] || `יציאה ${i + 1}`}</span>
          <span className="ms-auto text-text-secondary"><Price value={x.price} /></span>
          <span className="font-bold w-14 text-left"><RText value={x.r} /></span>
        </li>
      ))}
    </ul>
  );
}

// What only a replay knows about a trade: its prices, how long it was held, and
// how far it went for and against, during it and after it was closed.
function ReplayCells({ trade }) {
  const hours = (Date.parse(trade.exitDate) - Date.parse(trade.date)) / 3600000;
  return (
    <>
      <div className="grid grid-cols-3 gap-2" data-testid="backtest-replay-cells">
        <Cell label="כניסה" value={<Price value={trade.entryPrice} />} />
        <Cell label="סטופ" value={<Price value={trade.stopLoss} />} />
        <Cell label="יעד" value={<Price value={trade.takeProfit} />} />
        <Cell label="יציאה" value={<Price value={trade.exitPrice} />} />
        <Cell label="איך נסגרה" value={EXIT_REASONS[trade.exitReason]} />
        <Cell label="זמן בעסקה" value={formatDuration(hours)} />
        <Cell label="הכי רחוק לטובתך" value={<RText value={trade.maxR} />} />
        <Cell label="הכי רחוק נגדך" value={<RText value={Number.isFinite(trade.maeR) ? -trade.maeR : null} />} />
        <Cell label="אם היית מחזיק" value={<RText value={trade.potentialR} />} />
      </div>
      <ExitList exits={trade.exits || []} />
    </>
  );
}

// The numbers of a trade that was typed in by hand. Only what was filled in.
function HandCells({ trade }) {
  const prices = readPrices(trade);
  const exits = measuredExits(trade);
  const cells = [
    ...PRICE_FIELDS.filter(({ key }) => prices[key]).map(({ key, label }) => ({ label: key === 'exitPrice' && exits.length ? 'יציאה ממוצעת' : label, value: <Price value={prices[key]} /> })),
    { label: 'Stop %', value: trade.stopDistancePct ? `${trade.stopDistancePct.toFixed(2)}%` : null },
    { label: 'Max R', value: trade.maxR ? trade.maxR.toFixed(1) : null },
  ];
  return (
    <>
      <div className={`grid gap-2 ${cells.length > 2 && cells.length !== 4 ? 'grid-cols-3' : 'grid-cols-2'}`} data-testid="backtest-hand-cells">
        {cells.map((c) => <Cell key={c.label} {...c} />)}
      </div>
      <ExitList exits={exits} />
    </>
  );
}

// Detail modal for a single backtest record — mirrors the journal's trade modal:
// header + a metrics grid + notes + chart previews, with edit / delete actions.
export default function BacktestTradeModal({ trade, isOpen, onClose, onEdit, onDelete }) {
  if (!trade) return null;
  const bt = trade;
  const isLong = bt.direction === 'long';
  const resultCls = bt.result === 'win' ? 'text-profit bg-profit/15' : bt.result === 'breakeven' ? 'text-yellow-400 bg-yellow-500/15' : 'text-loss bg-loss/15';
  const resultLabel = bt.result === 'win' ? 'Win' : bt.result === 'breakeven' ? 'BE' : 'Loss';
  const rr = bt.rResult;

  const charts = [
    { url: bt.entryChartUrl, label: 'צ׳ארט כניסה', accent: 'text-accent-primary' },
    { url: bt.managementChartUrl, label: 'צ׳ארט ניהול', accent: 'text-purple-400' },
  ].filter((c) => safeHttpUrl(c.url));
  const fromReplay = bt.source === 'replay';
  const hasDate = Number.isFinite(Date.parse(bt.date));
  const hasCharts = charts.length > 0 || Boolean(bt.chart);
  // On desktop the charts share the window height so nothing scrolls:
  // the space left after the modal header, padding and each chart's label.
  // With news under it, the chart leaves them room.
  // The news go under a chart of the simulator, which marks them. Next to
  // pictures they are with the details, where there is room.
  const newsUnderChart = Boolean(bt.chart);
  const chartHeight = charts.length ? 'h-64 lg:h-[22rem]' : readTradeNews(bt).length ? 'h-72 lg:h-[clamp(18rem,calc(100dvh-27rem),34rem)]' : 'h-72 lg:h-[min(34rem,calc(100dvh-12rem))]';
  const maxImgHeight = charts.length > 1 ? 'calc((100dvh - 15rem) / 2)' : 'calc(100dvh - 12rem)';

  const details = (
    // On desktop only the notes give way when there is a lot to show, so the
    // window does not scroll.
    <div className={`min-w-0 flex flex-col gap-3 ${hasCharts ? 'lg:max-h-[calc(100dvh-11rem)]' : ''}`}>
      {/* Header */}
      <div className="flex items-center gap-2 flex-wrap">
        <CoinIcon pair={bt.pair} className="w-7 h-7 shrink-0" />
        <span className="text-base font-bold text-text-primary">{bt.pair}</span>
        <span className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded ${isLong ? 'bg-long/10 text-long' : 'bg-short/10 text-short'}`}>
          {isLong ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}{isLong ? 'Long' : 'Short'}
        </span>
        <span className={`text-xs font-bold px-2 py-0.5 rounded ${resultCls}`}>{resultLabel}</span>
        <span dir="ltr" className={`num-ltr ms-auto text-lg font-extrabold num-mono ${(rr || 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
          {rr != null ? formatRText(rr) : '–'}
        </span>
      </div>
      {hasDate && <p className="-mt-1 text-xs text-text-muted">{fromReplay && 'מהסימולטור · '}נכנסת ב-<span dir="ltr">{formatDateTime(bt.date)}</span>{fromReplay && bt.feed ? ` · מחירים מ-${bt.feed}` : ''}</p>}

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-2">
        <Cell label="אסטרטגיה" value={bt.strategy} />
        <Cell label="טריגר" value={bt.trigger} />
        <Cell label="סשן" value={bt.session} />
        <Cell label="TF" value={bt.timeframe} />
        {fromReplay && <Cell label="Stop %" value={bt.stopDistancePct != null ? `${bt.stopDistancePct.toFixed(2)}%` : null} />}
        {fromReplay && <Cell label="סוג כניסה" value={ENTRY_KIND[bt.orderType]} />}
      </div>
      {fromReplay ? <ReplayCells trade={bt} /> : <HandCells trade={bt} />}

      <MarketContextLine trade={bt} />

      {/* Notes. Long notes scroll inside their box on desktop, not the window. */}
      {bt.notes && (
        <div data-testid="backtest-notes"
          className={`bg-bg-tertiary/40 rounded-lg p-3 text-sm text-text-secondary leading-relaxed whitespace-pre-wrap ${hasCharts ? `${bt.notes.length > 80 ? 'lg:min-h-20' : 'lg:min-h-12'} lg:overflow-y-auto` : ''}`}>
          {bt.notes}
        </div>
      )}
      {!newsUnderChart && <TradeNewsList trade={bt} />}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1 border-t border-border-primary">
        <button onClick={() => { onEdit(bt); onClose(); }} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-accent-primary/10 text-accent-primary text-sm font-semibold hover:bg-accent-primary/20 transition-colors cursor-pointer">
          <Pencil className="w-4 h-4" /> עריכה
        </button>
        <button onClick={() => { onDelete(bt); onClose(); }} className="p-2 rounded-lg text-text-muted hover:text-loss hover:bg-bg-tertiary transition-colors cursor-pointer" title="מחיקה">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${bt.pair} · בקטסט`} maxWidth={hasCharts ? 'max-w-lg lg:max-w-6xl' : 'max-w-lg'}>
      {hasCharts ? (
        // Mobile: details, then charts, stacked. Desktop: details beside charts.
        <div data-testid="backtest-detail-layout"
          className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-5 lg:items-start">
          {details}
          <div data-testid="backtest-charts" className="space-y-3 min-w-0">
            {bt.chart && <TradeChart trade={bt} className={chartHeight} />}
            {charts.map((c) => (
              <ChartPreview key={c.label} url={c.url} label={c.label} accent={c.accent} maxImgHeight={maxImgHeight} />
            ))}
            {newsUnderChart && <TradeNewsList trade={bt} wide />}
          </div>
        </div>
      ) : details}
    </Modal>
  );
}
