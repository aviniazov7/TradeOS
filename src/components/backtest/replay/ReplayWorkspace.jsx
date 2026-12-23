import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Sparkles } from 'lucide-react';
import ConfirmDialog from '../../shared/ConfirmDialog';
import ResizableGrid from '../../terminal/ResizableGrid';
import { useMedia } from '../../terminal/terminalHooks';
import { MAX_TRADE_NEWS, readTradeNews, toggledNews } from '../../../utils/econNews';
import { formatDate } from '../../../utils/formatters';
import { MIN_RUN_TRADES } from '../../../utils/replayCoach';
import { changeAt, draftOrder, finishedTrade, moveDraft, startDraft, targetIndex, tradeView, withDrag } from '../../../utils/replayDraft';
import { ticketError } from '../../../utils/replayEngine';
import { levelLines, replayLevels } from '../../../utils/replayLevels';
import { TF_MS } from '../../../utils/replayMarket';
import { currentLayout, currentSizes, helperTimeframes, movedPrefs, planMove, shownTimeframes } from '../../../utils/replayPrefs';
import DisplayPanel from './DisplayPanel';
import DrawingTools from './DrawingTools';
import IndicatorPanel from './IndicatorPanel';
import NewsCard from './NewsCard';
import NewsToday from './NewsToday';
import ReplayControls from './ReplayControls';
import ReplayGuide from './ReplayGuide';
import ReplayPane from './ReplayPane';
import SimulatorCoach from './SimulatorCoach';
import TradePanel, { TradeSummary } from './TradePanel';
import { Segments } from './fields';
import { useDrawings, useOnChange } from './useDrawings';
import { useNewsCard } from './useNewsCard';
import { useReplayKeys } from './useReplayKeys';
import { useReplayPlayer } from './useReplayPlayer';
import { useReplayTrades } from './useReplayTrades';
import { useSimulatorCoach } from './useSimulatorCoach';
import { useSimulatorNews } from './useSimulatorNews';
import { useStableCallbacks } from './useStableCallbacks';

const NONE = [];
const PANELS = [
  { value: 'trade', guide: 'trade', label: 'עסקה' },
  { value: 'ai', guide: 'ai', label: <span className="inline-flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> AI</span> },
  { value: 'indicators', guide: 'indicators', label: 'אינדיקטורים' },
  { value: 'display', guide: 'display', label: 'תצוגה' },
];
const say = (refused) => { if (refused) toast.error(refused); };

function explain(err) {
  // A timeframe with no history here. The message holds the first day it has.
  if (err instanceof RangeError && Number(err.message)) return `לנרות האלה יש מחירים רק מ-${formatDate(new Date(Number(err.message)))}`;
  if (err?.code) return err.message;
  console.error('replay:', err);
  return 'משהו השתבש. נסה שוב';
}

/**
 * One running replay: the charts, the player and the trade.
 * @param start   { drawings, tags, news } it opens with
 * @param onPlace ({ drawings, tags, news, timeframes }, urgent) the place to come back to changed
 */
export default function ReplayWorkspace({ replay, runId, start, prefs, setPrefs, trades, lists, onPlace, onSaveTrade, onUpdateTrade, onShowTrade, onNew }) {
  const { market } = replay;
  const wide = useMedia('(min-width: 1024px)');
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState('trade');
  const [guide, setGuide] = useState(null); // while the guide is open, the tab to go back to after it
  const [activeId, setActiveId] = useState(prefs.panes[0].id); // the chart being worked in. On a phone, the one on screen
  const [stepTf, setStepTf] = useState(null);
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null); // { id, price } of a line of a placed order or an open trade
  const [clearing, setClearing] = useState(false);
  const [tags, setTags] = useState(start.tags);
  const charts = useRef([]);
  const pen = useDrawings(start.drawings, prefs.draw);
  const news = useSimulatorNews({ symbol: market.symbol, prefs: prefs.news, start: start.news });

  const panes = prefs.panes.slice(0, prefs.layout);
  const active = Math.max(0, panes.findIndex((p) => p.id === activeId));
  const timeframes = shownTimeframes(prefs);
  const finest = [...timeframes].sort((a, b) => TF_MS[a] - TF_MS[b])[0];
  const step = timeframes.includes(stepTf) ? stepTf : finest;

  // ── Saving ────────────────────────────────────────────────────────────
  // A step only marks the place as changed. An order, a trade, a drawing or a
  // pause is sent within a second.
  const saver = useReplayTrades({ replay, runId, tags, newsOf: news.during, trades, onSave: onSaveTrade, onUpdate: onUpdateTrade });
  const place = (urgent) => onPlace({ drawings: pen.drawings, tags, news: news.picks, timeframes }, urgent);
  useOnChange(pen.drawings, () => place(true));
  useOnChange(tags, () => place(true));
  useOnChange(news.picks, () => place(true));
  useOnChange(timeframes.join(), () => place(true));

  const player = useReplayPlayer(replay, {
    speed: prefs.speed,
    stepTf: step,
    onError: (err) => toast.error(explain(err)),
    onPause: () => { place(true); saver.settle(); },
  });
  const { view } = player;
  const { price, clock, decimals, ticket, position } = view;
  const newsCard = useNewsCard({ replay, playing: player.playing, pause: player.pause });

  const happened = useStableCallbacks({
    change: ({ type, events = NONE }) => {
      if (type !== 'timeframes') place(type === 'trade' || events.length > 0);
      for (const e of events) {
        if (e.type === 'partial') toast.success('חלק מהעסקה נסגר');
        if (e.type === 'cancelled') toast('הפקודה בוטלה: המחיר נפתח מעבר לסטופ או ליעד');
        if (e.type === 'closed') { setDrag(null); setPanel('trade'); }
      }
    },
  });
  useEffect(() => replay.onChange(happened.change), [replay, happened]);

  // ── The trade ─────────────────────────────────────────────────────────
  const begin = (direction) => {
    if (price == null || ticket || position) return;
    saver.clear();
    if (!draft) news.restart();
    setDraft(startDraft({ direction, price, decimals, order: prefs.order, candles: replay.candles(finest, clock - 40 * TF_MS[finest]) }));
  };
  const submit = (order) => {
    const refused = replay.place({ ...order, timeframe: finest });
    if (refused) toast.error(refused);
    else setDraft(null);
  };
  const actions = {
    cancelOrder: replay.cancelOrder,
    close: replay.close,
    change: (patch) => say(replay.change(patch)),
  };
  const editing = Boolean(draft) && !ticket && !position;

  function moveLine(id, to, final) {
    if (editing) { setDraft(moveDraft(draft, id, to, price, decimals)); return; }
    if (!final) { setDrag({ id, price: to }); return; }
    setDrag(null);
    const index = targetIndex(id);
    actions.change(index === null ? { [id]: to } : { targets: changeAt((position || ticket).targets, index, { price: to }) });
  }

  // ── Charts ────────────────────────────────────────────────────────────
  // New candles are loaded first, so a pane never opens empty.
  const changePanes = async (patch) => {
    const next = { ...prefs, ...patch };
    const wanted = [shownTimeframes(next), helperTimeframes(next)];
    if (JSON.stringify(wanted) !== JSON.stringify([timeframes, helperTimeframes(prefs)])) {
      const done = await player.run(async () => { await replay.setTimeframes(...wanted); return true; });
      if (!done) return;
    }
    setPrefs(patch);
  };
  const on = useStableCallbacks({
    line: moveLine,
    drawn: pen.add,
    moved: pen.change,
    select: pen.select,
    remove: pen.remove,
    press: pen.press,
    activate: setActiveId,
    hover: (id, point) => charts.current.forEach((chart, i) => { if (i !== id) chart?.showHover(point); }),
    news: newsCard.show,
    timeframe: (id, tf) => changePanes({ panes: prefs.panes.map((p) => (p.id === id ? { ...p, tf } : p)) }),
    register: (id, chart) => { charts.current[id] = chart; },
  });

  // An open trade does not depend on the clock, so the panes are not handed a
  // new view on every candle.
  const livePrice = editing ? price : null;
  const boxClock = position ? 0 : clock;
  const moving = useMemo(() => ({ ticket: withDrag(ticket, drag), position: withDrag(position, drag) }), [ticket, position, drag]);
  const trade = useMemo(
    () => tradeView({ draft, ...moving, price: livePrice, clock: boxClock, decimals }),
    [draft, moving, livePrice, boxClock, decimals],
  );
  const runTrades = useMemo(() => trades.filter((t) => t.source === 'replay' && t.replayRun === runId), [trades, runId]);
  const marks = useMemo(() => runTrades.map(finishedTrade), [runTrades]);
  const levelText = JSON.stringify(levelLines(replayLevels(replay.levelCandles(), clock, market.kind, prefs.levels.until), prefs.levels));
  const levels = useMemo(() => JSON.parse(levelText), [levelText]);
  const hasVolume = useMemo(() => replay.candles(replay.state().base).slice(-20).some((c) => c.v > 0), [replay]);

  // ── The AI ────────────────────────────────────────────────────────────
  const order = (editing && { stage: 'preparing', trade: draftOrder(draft, price, decimals) })
    || (position && { stage: 'open', trade: position }) || (ticket && { stage: 'waiting', trade: ticket }) || null;
  // The one that just closed, with what the account knows about it by now.
  const newest = useMemo(() => runTrades.reduce((a, b) => (a && Date.parse(a.exitDate) >= Date.parse(b.exitDate) ? a : b), null), [runTrades]);
  const last = saver.last ? trades.find((t) => t.replayId === saver.last.replayId) || saver.last : newest;
  const coach = useSimulatorCoach({ replay, price, clock, timeframes, until: prefs.levels.until, drawings: pen.drawings, tags, order, trades, runTrades, last });
  const can = { market: price != null, setup: Boolean(order) && !ticketError(order.trade), trade: Boolean(last), run: runTrades.length >= MIN_RUN_TRADES };
  const askAi = (question) => { player.pause(); setPanel('ai'); coach.ask(question); };
  const saveNote = (id, notes) => onUpdateTrade(id, { notes }).catch((err) => { toast.error('ההערה לא נשמרה'); throw err; });
  const summing = Boolean(saver.last) && !order; // the trade that just closed is on the panel

  // ── The news of the trade: the one being taken, or the one that just closed ──
  const tradeNews = (order && news.during({ from: position?.entryAt ?? clock, to: clock })) || (summing && saver.saved ? readTradeNews(last) : null);
  const hasNews = (event) => tradeNews.some((e) => e.id === event.id);
  const newsTarget = tradeNews && {
    has: hasNews,
    full: tradeNews.length >= MAX_TRADE_NEWS,
    toggle: (event) => {
      if (order) news.pick(event, !hasNews(event));
      else onUpdateTrade(last.replayId, { news: toggledNews(last, event, clock) }).catch(() => toast.error('העסקה לא עודכנה'));
    },
  };

  // ── Moving in time ────────────────────────────────────────────────────
  const goTo = (to) => player.run(async () => {
    const before = replay.state();
    await replay.goTo(to);
    if (to < before.clock && replay.state().clock > to + TF_MS[before.base]) toast('אי אפשר לחזור לפני העסקה האחרונה: כבר ראית מה קרה שם');
  });
  const jump = () => player.run(async () => {
    const at = await replay.nextTimeOfDay(prefs.jump);
    if (at) await replay.goTo(at);
    else toast('אין עדיין יום מסחר הבא');
  });

  useEffect(() => {
    document.documentElement.toggleAttribute('data-replay-full', full);
    return () => document.documentElement.removeAttribute('data-replay-full');
  }, [full]);
  useReplayKeys({
    toggle: player.toggle,
    forward: player.forward,
    back: player.back,
    erase: () => { if (pen.selected) pen.remove(pen.selected); },
    escape: () => {
      if (pen.tool) pen.pick(null);
      else if (draft) setDraft(null);
      else setFull(false);
    },
  });

  const many = wide && panes.length > 1;
  const layout = currentLayout(prefs);
  const pane = (i) => {
    const { id, tf, indicators } = panes[i];
    return (
      <ReplayPane
        key={id} id={id} replay={replay} tf={tf} indicators={indicators} look={prefs.look} hasVolume={hasVolume}
        trade={trade} trades={marks} drawings={pen.drawings} levels={TF_MS[tf] <= TF_MS['1H'] ? levels : NONE} tool={pen.toolFor(id)}
        news={news.list} openNews={newsCard.card?.pane === id ? newsCard.card.key : null}
        title={i === 0 || !wide ? `${market.symbol} · ${replay.source.label}` : ''} active={many && i === active} movable={many} on={on}
      />
    );
  };
  const summary = summing && (
    <TradeSummary
      key={saver.last.replayId} record={last} saved={saver.saved} failed={saver.failed} onRetry={saver.retry} onDismiss={saver.clear}
      onNote={(notes) => saveNote(last.replayId, notes).catch(() => {})} onShow={() => onShowTrade(last.replayId)} onAsk={() => askAi('trade')}
    />
  );

  return (
    <div
      data-testid="replay-workspace"
      className={`grid gap-2 grid-cols-[minmax(0,1fr)] lg:grid-cols-[19rem_minmax(0,1fr)_auto] lg:grid-rows-[minmax(0,1fr)_auto] ${full
        ? 'fixed inset-0 z-[45] content-start lg:content-stretch overflow-y-auto bg-bg-primary p-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-[calc(env(safe-area-inset-bottom,0px)+4rem)] lg:pb-2'
        : 'lg:h-[calc(100dvh-13.5rem)] lg:min-h-[36rem]'}`}
    >
      <div data-guide="charts" className="order-1 lg:order-2 min-w-0 lg:min-h-0 flex flex-col gap-2">
        {!wide && panes.length > 1 && (
          <Segments label="חלון" value={active} onChange={(i) => setActiveId(panes[i].id)} options={timeframes.map((tf, i) => ({ value: i, label: <span dir="ltr">{tf}</span> }))} />
        )}
        {wide ? (
          <ResizableGrid
            layout={layout} sizes={currentSizes(prefs)} onChange={(sizes) => setPrefs({ sizes: { ...prefs.sizes, [layout.id]: sizes } })}
            planMove={(from, to) => planMove(prefs, from, to)} onMove={(plan) => setPrefs(movedPrefs(prefs, plan))}
            renderPane={pane} paneKey={(i) => panes[i].id} handles className="flex-1"
          />
        ) : <div className={`min-h-[19rem] ${full ? 'h-[62dvh]' : 'h-[54dvh]'}`}>{pane(active)}</div>}
      </div>

      {/* On a computer the accessibility button floats over the left end of this bar. */}
      <div className="order-2 lg:order-4 lg:col-span-3 min-w-0 rounded-xl border border-border-primary p-2 lg:pl-11">
        <ReplayControls
          player={player} timeframes={timeframes} step={step} onStep={setStepTf} prefs={prefs} setPrefs={setPrefs}
          onJump={jump} onGoTo={goTo} full={full} onFull={() => setFull((v) => !v)} onNew={() => { player.pause(); onNew(); }}
          onGuide={() => { player.pause(); setGuide(panel); }}
        />
      </div>

      <div className="order-3 min-w-0">
        <DrawingTools
          active={pen.tool} onPick={pen.pick} selected={pen.selected} count={pen.drawings.length}
          color={prefs.draw.color} magnet={prefs.draw.magnet}
          onColor={(color) => {
            setPrefs({ draw: { ...prefs.draw, color } });
            if (pen.selected) pen.change({ id: pen.selected, color });
          }}
          onMagnet={(magnet) => setPrefs({ draw: { ...prefs.draw, magnet } })}
          onDelete={() => (pen.selected ? pen.remove(pen.selected) : setClearing(true))}
        />
      </div>

      {/* The tabs stay in sight while what is under them scrolls. */}
      <aside aria-label="פאנל הסימולטור" data-guide={panel} className="order-4 lg:order-1 min-w-0 lg:min-h-0 flex flex-col rounded-xl border border-border-primary overflow-hidden">
        <div className="shrink-0 p-3 border-b border-border-primary">
          <Segments label="פאנל" value={panel} onChange={setPanel} options={PANELS} className="[&>button]:flex-auto" />
        </div>
        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto p-3">
          {panel === 'trade' && (
            <TradePanel
              view={{ ...view, ...moving }} draft={draft} setDraft={setDraft} onStart={begin} onPlace={submit} onCancelDraft={() => setDraft(null)}
              onOrderPrefs={(patch) => setPrefs((p) => ({ order: { ...p.order, ...patch } }))}
              tags={tags} onTags={(patch) => setTags((t) => ({ ...t, ...patch }))} lists={lists} runTrades={runTrades} actions={actions} summary={summary} onAsk={() => askAi('setup')}
              news={news.ready && <NewsToday list={news.today(clock)} covered={news.covered(clock)} clock={clock} trade={newsTarget} attach={prefs.news.attach} />}
            />
          )}
          {panel === 'ai' && (
            <SimulatorCoach
              answer={coach.answer} can={can} clock={clock} onAsk={askAi}
              onSaveNote={(id, text) => saveNote(id, [trades.find((t) => t.replayId === id)?.notes, text].filter(Boolean).join('\n\n'))}
            />
          )}
          {panel === 'indicators' && <IndicatorPanel prefs={prefs} index={active} onIndex={(i) => setActiveId(panes[i].id)} hasVolume={hasVolume} onPanes={(next) => changePanes({ panes: next })} />}
          {panel === 'display' && <DisplayPanel prefs={prefs} setPrefs={setPrefs} onPanes={changePanes} />}
        </div>
      </aside>

      {newsCard.card && <NewsCard key={newsCard.card.key} card={newsCard.card} clock={clock} trade={newsTarget} onHold={newsCard.hold} onLeave={newsCard.leave} onClose={newsCard.close} />}
      {guide && <ReplayGuide many={many} wide={wide} news={news.ready} onTab={setPanel} onClose={() => { setPanel(guide); setGuide(null); }} />}
      <ConfirmDialog
        isOpen={clearing} onClose={() => setClearing(false)} onConfirm={pen.clear}
        title="למחוק את כל הציורים?" message={`${pen.drawings.length} ציורים יימחקו מהסימולציה הזו.`}
      />
    </div>
  );
}
