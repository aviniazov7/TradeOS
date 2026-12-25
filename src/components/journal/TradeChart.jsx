import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import { createReplayChart } from '../backtest/replay/replayChart';
import { followCandles } from '../../services/liveCandles';
import { chartRange, openTradeChart } from '../../services/openTradeChart';
import { chartNote, freshness, tradeDrawing, waitsForEntry } from '../../utils/tradeChart';

const LOOK = { up: null, down: null, background: null, grid: true, candles: 'candle_solid', mark: false };
const isTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches);
const HEIGHT = 'h-[260px] sm:h-[320px]';

/**
 * Inside the window, a finger that goes up or down and the wheel scroll the
 * window. Sideways they move the chart, and a pinch zooms it. Over the whole
 * screen everything is the chart's.
 */
function useSharedScroll(ref, shared) {
  useEffect(() => {
    const el = ref.current;
    let start = null;
    let scrolls = null;
    const down = (e) => {
      // The app's pull-to-refresh listens on the document.
      e.stopPropagation();
      const [finger] = e.touches;
      start = shared && e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
      scrolls = null;
    };
    const move = (e) => {
      if (!start) return;
      const [finger] = e.touches;
      const [x, y] = [Math.abs(finger.clientX - start.x), Math.abs(finger.clientY - start.y)];
      if (scrolls === null && x + y >= 6) scrolls = y > x;
      // The chart takes what it hears of. The browser scrolls the rest.
      if (scrolls !== false) e.stopPropagation();
    };
    const wheel = (e) => {
      if (shared && !e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) e.stopPropagation();
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    el.addEventListener('wheel', wheel, { passive: true, capture: true });
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('wheel', wheel, { capture: true });
    };
  }, [ref, shared]);
}

/**
 * One element that keeps its place on the page or covers the screen. It is
 * moved and not made again, so the chart in it goes on as it was. (A window of
 * glass holds a fixed element inside itself, so a class is not enough.)
 */
function useStage() {
  const [host] = useState(() => Object.assign(document.createElement('div'), { className: 'h-full' }));
  const [full, setFull] = useState(false);
  const slot = useRef(null);
  const stage = useRef(null);
  useLayoutEffect(() => { (full ? stage.current : slot.current).append(host); }, [full, host]);
  useEffect(() => {
    if (!full) return undefined;
    // `data-popover` on the stage keeps Escape from closing the window under it.
    const onKey = (e) => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [full]);
  return { host, full, setFull, slot, stage };
}

function Timeframes({ list, value, busy, onChange }) {
  if (list.length < 2) return null;
  return (
    <div role="group" aria-label="טווח הזמן של הגרף" dir="ltr" className="flex items-center gap-0.5 min-w-0 overflow-x-auto no-scrollbar">
      {list.map((tf) => (
        <button
          key={tf}
          type="button"
          aria-pressed={tf === value}
          onClick={() => onChange(tf)}
          className={`h-8 min-w-9 px-1.5 shrink-0 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            tf === (busy || value) ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
          } ${tf === busy ? 'animate-pulse' : ''}`}
        >
          {tf}
        </button>
      ))}
    </div>
  );
}

/**
 * The market around one trade: its entry, stop, targets and exits on candles,
 * and what came after. While the trade is open the chart moves with the price.
 *
 * @param market, times from tradeMarket and tradeTimes
 * @param onPrice ({ price, waits }) the price of now, for an open trade. `waits`: its order was not filled yet
 */
function TradeChart({ trade, market, times, onPrice }) {
  const [session, setSession] = useState(null);
  const [problem, setProblem] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [tf, setTf] = useState(null);
  const [busy, setBusy] = useState(null);
  const [missing, setMissing] = useState(false);
  const [waits, setWaits] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const { host, full, setFull, slot, stage } = useStage();
  const box = useRef(null);
  const chart = useRef(null);
  useSharedScroll(box, !full);

  useEffect(() => {
    let gone = false;
    // Between the axis and the labels of the lines, with some of the market around the trade.
    const fits = Math.max(20, Math.round((box.current.clientWidth - 145) / 5.6));
    openTradeChart({ trade, market, times, fits }).then((opened) => {
      if (gone) return;
      setTf(opened.tf);
      setWaits(opened.waits);
      setSession(opened);
    }, (err) => { if (!gone) setProblem(err); });
    return () => { gone = true; };
  }, [trade, market, times, attempt]);

  // Over the whole screen there is room for the numbers of the last candle, when it is the one of now.
  useEffect(() => { chart.current?.setBrief(!full || !times.open); }, [full, times]);

  const drawing = useMemo(() => tradeDrawing(trade, times, { waits }), [trade, times, waits]);
  const home = useMemo(() => ({ from: times.entryAt, to: times.open ? null : times.closedAt ?? times.entryAt }), [times]);

  useEffect(() => {
    if (!session) return undefined;
    const made = createReplayChart(box.current, {
      replay: session.feed, timeframe: session.tf, look: LOOK, reach: isTouch() ? 16 : 7, over: !times.open, brief: true,
    });
    chart.current = made;
    made.show(home);
    return () => {
      chart.current = null;
      made.dispose();
    };
  }, [session, times, home]);

  useEffect(() => {
    if (!session) return;
    chart.current.setTrade({ lines: drawing.lines, box: drawing.box });
    chart.current.setFills({ ...drawing.marks, long: trade.direction !== 'short' });
  }, [session, drawing, trade.direction]);

  // ── The present ───────────────────────────────────────────────────────

  useEffect(() => {
    if (!session || !times.open) return undefined;
    const { feed } = session;
    const tell = () => {
      const { price } = feed.state();
      if (price !== null) onPrice?.({ price, waits });
    };
    tell();
    return feed.onChange(() => {
      chart.current?.tick();
      if (waits && !waitsForEntry({ trade, times, candles: feed.candles(tf).slice(-2), tf })) setWaits(false);
      tell();
    });
  }, [session, trade, times, tf, waits, onPrice]);

  useEffect(() => {
    if (!session || !times.open) return undefined;
    const { feed } = session;
    const base = feed.following();
    return followCandles({
      source: feed.source,
      tf: base,
      onCandle: (candle) => feed.push(candle, base),
      onMissed: () => { feed.refresh().catch(() => { /* the next time will do */ }); },
      onLive: setStreaming,
    });
  }, [session, times, tf]);

  async function change(next) {
    if (busy || next === tf) return;
    setBusy(next);
    setMissing(false);
    try {
      await session.feed.open(next, chartRange({ times, tf: next }));
      if (!chart.current) return;
      chart.current.setTimeframe(next);
      chart.current.show(home);
      setTf(next);
    } catch {
      setMissing(true);
    }
    setBusy(null);
  }

  const retry = () => { setProblem(null); setAttempt((n) => n + 1); };

  if (problem && !problem.again) {
    return <p data-testid="trade-chart-none" className="mb-3 rounded-xl border border-border-primary/60 bg-bg-tertiary/60 px-4 py-2.5 text-xs text-text-muted">{problem.message}</p>;
  }

  const state = session && times.open ? freshness({ source: session.feed.source, kind: market.kind, streaming }) : null;
  const note = missing ? 'טווח הזמן הזה לא נטען. נסה שוב בעוד רגע.' : session && chartNote({ market, source: session.feed.source, times, fit: session.fit });
  const name = `גרף ${market.symbol}${tf ? ` ${tf}` : ''}`;

  return (
    <>
      <div ref={slot} className="mb-3 -mx-2.5 sm:mx-0" />
      {full && createPortal(
        <div ref={stage} data-popover data-testid="trade-chart-full" className="fixed inset-0 z-[95] bg-bg-primary pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]" />,
        document.body,
      )}
      {createPortal(
        <section dir="rtl" data-testid="trade-chart" aria-label={name} className={`flex flex-col overflow-hidden ${full ? 'h-full' : 'rounded-xl border border-border-primary/60 bg-bg-tertiary/60'}`}>
          <div className={`shrink-0 h-11 flex items-center gap-2 border-b border-border-primary/60 ${full ? 'px-3' : 'px-1.5'}`}>
            {full && <bdi className="shrink-0 text-sm font-bold text-text-primary" dir="ltr">{market.symbol}</bdi>}
            {session && <Timeframes list={session.timeframes} value={tf} busy={busy} onChange={change} />}
            {state && (
              <span className={`ms-auto shrink-0 inline-flex items-center gap-1.5 text-[11px] ${state === 'live' ? 'font-semibold text-profit' : 'text-text-muted'}`}>
                {state === 'live' && <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-profit animate-pulse" />}
                {state === 'live' ? 'חי' : 'השוק סגור'}
              </span>
            )}
            {session && (
              <button
                type="button"
                onClick={() => setFull(!full)}
                title={full ? 'חזרה לחלון העסקה' : 'הגדלה לכל המסך'}
                aria-label={full ? 'חזרה לחלון העסקה' : 'הגדלה לכל המסך'}
                className={`${state ? '' : 'ms-auto'} w-9 h-9 shrink-0 grid place-items-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer`}
              >
                {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            )}
          </div>
          <div className={`relative ${full ? 'flex-1 min-h-0' : HEIGHT}`}>
            {/* The box KLineChart makes for itself keeps every scroll. In the window it has to let go of them. */}
            <div ref={box} dir="ltr" data-testid="trade-chart-box" className={`h-full ${full ? 'touch-none' : 'touch-pan-y *:touch-pan-y! *:overscroll-auto!'}`} />
            {!session && (
              <div className="absolute inset-0 grid place-items-center text-xs text-text-muted" role="status">
                {problem ? (
                  <span className="flex flex-col items-center gap-2">
                    {problem.message}
                    <button type="button" onClick={retry} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border-primary bg-bg-secondary font-semibold text-text-primary hover:border-accent-primary/50 transition-colors cursor-pointer">
                      <RefreshCw className="w-3.5 h-3.5" /> נסה שוב
                    </button>
                  </span>
                ) : <span className="inline-flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5 animate-spin" /> טוען גרף</span>}
              </div>
            )}
          </div>
          {note && <p className="shrink-0 px-3 py-2 text-[11px] text-text-muted border-t border-border-primary/60">{note}</p>}
        </section>,
        host,
      )}
    </>
  );
}

export default memo(TradeChart);
