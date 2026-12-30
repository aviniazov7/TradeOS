import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import ConfirmDialog from '../../shared/ConfirmDialog';
import SelectDropdown from '../../shared/SelectDropdown';
import ResizableGrid from '../../terminal/ResizableGrid';
import { useMedia } from '../../terminal/terminalHooks';
import { MAX_TRADE_NEWS, readTradeNews, toggledNews } from '../../../utils/econNews';
import { formatDate } from '../../../utils/formatters';
import { MIN_RUN_TRADES } from '../../../utils/replayCoach';
import { changeAt, draftOrder, finishedTrade, moveDraft, startDraft, targetIndex, tradeView, withDrag } from '../../../utils/replayDraft';
import { ticketError } from '../../../utils/replayEngine';
import { levelLines, replayLevels } from '../../../utils/replayLevels';
import { TF_MS } from '../../../utils/replayMarket';
import { TIMEFRAME_OPTIONS, currentLayout, currentSizes, helperTimeframes, movedPrefs, planMove, shownTimeframes } from '../../../utils/replayPrefs';
import DisplayPanel from './DisplayPanel';
import DrawingTools from './DrawingTools';
import IndicatorPanel from './IndicatorPanel';
import NewsCard from './NewsCard';
import NewsToday from './NewsToday';
import QuickTrade from './QuickTrade';
import ReplayControls, { SimulatorBar } from './ReplayControls';
import ReplayGuide from './ReplayGuide';
import ReplayPane from './ReplayPane';
import SimulatorCoach from './SimulatorCoach';
import SimulatorToolbar from './SimulatorToolbar';
import ToolWindow from './ToolWindow';
import TradePanel, { TradeSummary } from './TradePanel';
import { PanelBar, Segments } from './fields';
import { tell, tellDone, tellProblem } from './tell';
import { useDrawings, useOnChange } from './useDrawings';
import { useFullScreen } from './useFullScreen';
import { useNewsCard } from './useNewsCard';
import { useReplayKeys } from './useReplayKeys';
import { useReplayPlayer } from './useReplayPlayer';
import { useReplayTrades } from './useReplayTrades';
import { useSimulatorCoach } from './useSimulatorCoach';
import { useSimulatorNews } from './useSimulatorNews';
import { useStableCallbacks } from './useStableCallbacks';
import { countText } from '../../../utils/hebrewCount';

const NONE = [];
const TABS = [
  { value: 'trade', guide: 'trade', label: 'עסקה' },
  { value: 'ai', guide: 'ai', label: <span className="inline-flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> AI</span> },
  { value: 'indicators', guide: 'indicators', label: 'אינדיקטורים' },
  { value: 'display', guide: 'display', label: 'הגדרות' },
];
// A phone has all of them in one panel. A computer has the first two at the
// side, and the others in a window over the charts.
const SIDE = { trade: 'עסקה', ai: 'AI' };
const OVER = { indicators: 'אינדיקטורים', display: 'הגדרות' };
const CLOSED = { tab: null, auto: false };
const say = (refused) => { if (refused) tellProblem(refused); };

function explain(err) {
  // A timeframe with no history here. The message holds the first day it has.
  if (err instanceof RangeError && Number(err.message)) return `לנרות האלה יש מחירים רק מ-${formatDate(new Date(Number(err.message)))}`;
  if (err?.code) return err.message;
  console.error('replay:', err);
  return 'משהו השתבש. נסה שוב';
}

/**
 * One running replay: the charts, the player and the trade. On a computer it
 * fills the window, and what is not a chart opens only when it is needed.
 * @param start   { drawings, tags, news } it opens with
 * @param onPlace ({ drawings, tags, news, timeframes }, urgent) the place to come back to changed
 * @param onNew   choose another symbol or date
 * @param onLeave go back to the trades of the journal
 */
export default function ReplayWorkspace({ replay, runId, start, prefs, setPrefs, trades, lists, onPlace, onSaveTrade, onUpdateTrade, onShowTrade, onNew, onLeave }) {
  const { market } = replay;
  const wide = useMedia('(min-width: 1024px)');
  const full = useFullScreen(wide);
  const [panel, setPanel] = useState(CLOSED); // `auto`: it opened by itself, and closes by itself
  const [over, setOver] = useState(null);
  const [guide, setGuide] = useState(null); // while the guide is open, the panel to go back to after it
  const [activeId, setActiveId] = useState(prefs.panes[0].id); // the chart being worked in. On a phone, the one on screen
  const [stepTf, setStepTf] = useState(null);
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null); // { id, price } of a line of a placed order or an open trade
  const [clearing, setClearing] = useState(false);
  const [tags, setTags] = useState(start.tags);
  const charts = useRef([]);
  const pointer = useRef(null); // the chart the pointer is on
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
    onError: (err) => tellProblem(explain(err)),
    onPause: () => { place(true); saver.settle(); },
  });
  const { view } = player;
  const { price, clock, decimals, ticket, position } = view;
  const newsCard = useNewsCard({ replay, playing: player.playing, pause: player.pause });

  const happened = useStableCallbacks({
    change: ({ type, events = NONE }) => {
      if (type !== 'timeframes') place(type === 'trade' || events.length > 0);
      for (const e of events) {
        if (e.type === 'partial') tellDone('חלק מהעסקה נסגר');
        if (e.type === 'cancelled') tell('הפקודה בוטלה: המחיר נפתח מעבר לסטופ או ליעד');
        if (e.type === 'closed') { setDrag(null); openTab('trade', true); }
      }
    },
  });
  useEffect(() => replay.onChange(happened.change), [replay, happened]);

  // ── The panels ────────────────────────────────────────────────────────
  function openTab(tab, auto = false) {
    if (wide && OVER[tab]) setOver(tab);
    else setPanel((p) => (p.tab === tab ? p : { tab, auto: auto && !p.tab }));
  }
  // What it opened for is over.
  const doneWithPanel = () => setPanel((p) => (p.auto ? CLOSED : p));
  const side = SIDE[panel.tab] ? panel.tab : null;
  const tab = panel.tab || 'trade';

  // ── The trade ─────────────────────────────────────────────────────────
  const begin = (direction) => {
    if (price == null || ticket || position) return;
    saver.clear();
    openTab('trade', true);
    // It is being prepared already: the button only brings it back to the panel.
    if (draft?.direction === direction) return;
    if (!draft) news.restart();
    setDraft(startDraft({ direction, price, decimals, order: prefs.order, candles: replay.candles(finest, clock - 40 * TF_MS[finest]) }));
  };
  const submit = (order) => {
    const refused = replay.place({ ...order, timeframe: finest });
    if (refused) tellProblem(refused);
    else setDraft(null);
  };
  const cancelDraft = () => { setDraft(null); doneWithPanel(); };
  const actions = {
    cancelOrder: () => { replay.cancelOrder(); doneWithPanel(); },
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
  const changePane = (id, patch) => changePanes({ panes: prefs.panes.map((p) => (p.id === id ? { ...p, ...patch(p) } : p)) });
  const setTimeframe = (tf) => changePane(panes[active].id, () => ({ tf }));
  // Every chart shows where the pointer is on one of them.
  const showPointer = (id, point) => {
    // The chart it left says so after the next one already took over.
    if (!point && pointer.current !== id) return;
    if (point && pointer.current !== id) charts.current[id]?.showHover(null);
    pointer.current = point ? id : null;
    charts.current.forEach((chart, i) => { if (i !== id) chart?.showHover(point); });
  };
  const on = useStableCallbacks({
    line: moveLine,
    drawn: pen.add,
    moved: pen.change,
    select: pen.select,
    remove: pen.remove,
    press: pen.press,
    activate: setActiveId,
    hover: showPointer,
    news: newsCard.show,
    indicator: (id, key, what) => {
      if (what === 'edit') openTab('indicators');
      else changePane(id, (p) => ({ indicators: p.indicators.filter((x) => x.key !== key) }));
    },
    register: (id, chart) => {
      charts.current[id] = chart;
      if (!chart) showPointer(id, null);
    },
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
  const askAi = (question) => { player.pause(); openTab('ai'); coach.ask(question); };
  const saveNote = (id, notes) => onUpdateTrade(id, { notes }).catch((err) => { tellProblem('ההערה לא נשמרה'); throw err; });
  const summing = Boolean(saver.last) && !order; // the trade that just closed is on the panel

  // ── The news of the trade: the one being taken, or the one that just closed ──
  const tradeNews = (order && news.during({ from: position?.entryAt ?? clock, to: clock })) || (summing && saver.saved ? readTradeNews(last) : null);
  const hasNews = (event) => tradeNews.some((e) => e.id === event.id);
  const newsTarget = tradeNews && {
    has: hasNews,
    full: tradeNews.length >= MAX_TRADE_NEWS,
    toggle: (event) => {
      if (order) news.pick(event, !hasNews(event));
      else onUpdateTrade(last.replayId, { news: toggledNews(last, event, clock) }).catch(() => tellProblem('העסקה לא עודכנה'));
    },
  };

  // ── Moving in time ────────────────────────────────────────────────────
  const goTo = (to) => player.run(async () => {
    const before = replay.state();
    await replay.goTo(to);
    if (to < before.clock && replay.state().clock > to + TF_MS[before.base]) tell('אי אפשר לחזור לפני העסקה האחרונה: כבר ראית מה קרה שם');
  });
  const jump = () => player.run(async () => {
    const at = await replay.nextTimeOfDay(prefs.jump);
    if (at) await replay.goTo(at);
    else tell('אין עדיין יום מסחר הבא');
  });

  useReplayKeys({
    toggle: player.toggle,
    forward: player.forward,
    back: player.back,
    erase: () => { if (pen.selected) pen.remove(pen.selected); },
    escape: () => {
      if (pen.tool) pen.pick(null);
      else if (over) setOver(null);
      else if (draft) cancelDraft();
      else if (!wide && full.on) full.toggle();
    },
  });

  const many = wide && panes.length > 1;
  const layout = currentLayout(prefs);
  const goNew = () => { player.pause(); onNew(); };
  const showGuide = () => { player.pause(); setOver(null); setGuide(panel); };
  const pane = (i) => {
    const { id, tf, indicators } = panes[i];
    return (
      <ReplayPane
        key={id} id={id} replay={replay} tf={tf} indicators={indicators} look={prefs.look} hasVolume={hasVolume}
        trade={trade} trades={marks} drawings={pen.drawings} levels={TF_MS[tf] <= TF_MS['1H'] ? levels : NONE} tool={pen.toolFor(id)}
        news={news.list} openNews={newsCard.card?.pane === id ? newsCard.card.key : null}
        active={many && i === active} movable={many} on={on}
      />
    );
  };
  const summary = summing && (
    <TradeSummary
      key={saver.last.replayId} record={last} saved={saver.saved} failed={saver.failed} onRetry={saver.retry} onDismiss={() => { saver.clear(); doneWithPanel(); }}
      onNote={(notes) => saveNote(last.replayId, notes).catch(() => {})} onShow={() => onShowTrade(last.replayId)} onAsk={() => askAi('trade')}
    />
  );

  const contents = {
    trade: () => (
      <TradePanel
        view={{ ...view, ...moving }} draft={draft} setDraft={setDraft} onStart={begin} onPlace={submit} onCancelDraft={cancelDraft}
        onOrderPrefs={(patch) => setPrefs((p) => ({ order: { ...p.order, ...patch } }))}
        tags={tags} onTags={(patch) => setTags((t) => ({ ...t, ...patch }))} lists={lists} runTrades={runTrades} actions={actions} summary={summary} onAsk={() => askAi('setup')}
        news={news.ready && <NewsToday list={news.today(clock)} covered={news.covered(clock)} clock={clock} trade={newsTarget} attach={prefs.news.attach} />}
      />
    ),
    ai: () => (
      <SimulatorCoach
        answer={coach.answer} can={can} clock={clock} onAsk={askAi}
        onSaveNote={(id, text) => saveNote(id, [trades.find((t) => t.replayId === id)?.notes, text].filter(Boolean).join('\n\n'))}
      />
    ),
    indicators: () => <IndicatorPanel prefs={prefs} index={active} onIndex={(i) => setActiveId(panes[i].id)} hasVolume={hasVolume} onPanes={(next) => changePanes({ panes: next })} />,
    display: () => <DisplayPanel prefs={prefs} setPrefs={setPrefs} onPanes={changePanes} />,
  };
  const time = { player, timeframes, step, onStep: setStepTf, prefs, setPrefs, onJump: jump, onGoTo: goTo, onNew: goNew };
  const tools = (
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
  );
  const dialogs = (
    <>
      {newsCard.card && <NewsCard key={newsCard.card.key} card={newsCard.card} clock={clock} trade={newsTarget} onHold={newsCard.hold} onLeave={newsCard.leave} onClose={newsCard.close} />}
      {guide && <ReplayGuide many={panes.length > 1} wide={wide} news={news.ready} onTab={openTab} onClose={() => { setPanel(guide); setGuide(null); }} />}
      <ConfirmDialog
        isOpen={clearing} onClose={() => setClearing(false)} onConfirm={pen.clear}
        title="למחוק את כל הציורים?" message={`${countText(pen.drawings.length, 'ציור אחד יימחק', 'ציורים יימחקו')} מהסימולציה הזו.`}
      />
    </>
  );

  if (wide) {
    return (
      // Laid out like a trading platform, from left to right. The words keep their own direction.
      <div data-testid="replay-workspace" dir="ltr" className="fixed inset-0 z-[45] grid grid-cols-[3rem_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_auto] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] bg-bg-primary">
        <SimulatorToolbar
          symbol={market.symbol} tf={panes[active].tf} onTimeframe={setTimeframe} prefs={prefs} setPrefs={setPrefs} onPanes={changePanes}
          panel={side} onPanel={(next) => setPanel(next === side ? CLOSED : { tab: next, auto: false })} tool={over} onTool={(next) => setOver(next === over ? null : next)}
          full={full.on} onFull={full.toggle} onGuide={showGuide} onNew={goNew} onLeave={() => { player.pause(); onLeave(); }}
        />
        {/* The accessibility button of the site floats over the bottom of this column. */}
        <div className="row-span-2 min-h-0 pb-14 border-r border-border-primary">{tools}</div>
        <div data-guide="charts" className="relative min-w-0 min-h-0 flex flex-col">
          <ResizableGrid
            layout={layout} sizes={currentSizes(prefs)} onChange={(sizes) => setPrefs({ sizes: { ...prefs.sizes, [layout.id]: sizes } })}
            planMove={(from, to) => planMove(prefs, from, to)} onMove={(plan) => setPrefs(movedPrefs(prefs, plan))}
            renderPane={pane} paneKey={(i) => panes[i].id} gap={4} className="flex-1 bg-border-primary"
          />
          {over && <ToolWindow key={over} title={OVER[over]} onClose={() => setOver(null)}>{contents[over]()}</ToolWindow>}
        </div>
        {side && (
          <aside dir="rtl" aria-label="פאנל הסימולטור" className="w-[19rem] min-h-0 flex flex-col border-l border-border-primary">
            <PanelBar title={SIDE[side]} onClose={() => setPanel(CLOSED)} />
            <div className="flex-1 min-h-0 overflow-y-auto p-3">{contents[side]()}</div>
          </aside>
        )}
        <div className="col-start-2 col-span-2 min-w-0 border-t border-border-primary">
          <SimulatorBar {...time} trade={<QuickTrade view={view} draft={draft} onStart={begin} onCancelDraft={cancelDraft} onCancelOrder={actions.cancelOrder} onClose={actions.close} onShow={() => openTab('trade')} />} />
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div
      data-testid="replay-workspace"
      className={`grid gap-2 grid-cols-[minmax(0,1fr)] auto-rows-max ${full.covers ? 'fixed inset-0 z-[45] content-start overflow-y-auto bg-bg-primary p-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-[calc(env(safe-area-inset-bottom,0px)+4rem)]' : ''}`}
    >
      <div data-guide="charts" className="min-w-0 flex flex-col gap-2">
        <div data-guide="window" className="flex items-center gap-2">
          {panes.length > 1
            ? <Segments label="חלון" value={active} onChange={(i) => setActiveId(panes[i].id)} options={timeframes.map((tf, i) => ({ value: i, label: <span dir="ltr">{tf}</span> }))} className="flex-1" />
            : <span dir="ltr" className="flex-1 text-right text-sm font-bold text-text-primary">{market.symbol}</span>}
          <SelectDropdown compact ariaLabel="טווח הזמן של הגרף" value={panes[active].tf} onChange={setTimeframe} options={TIMEFRAME_OPTIONS} className="w-[4.75rem] shrink-0" triggerClassName="h-9" />
        </div>
        <div className={`min-h-[19rem] rounded-xl border border-border-primary overflow-hidden ${full.covers ? 'h-[62dvh]' : 'h-[54dvh]'}`}>{pane(active)}</div>
      </div>
      <div className="min-w-0 rounded-xl border border-border-primary p-2">
        <ReplayControls {...time} full={full.on} onFull={full.toggle} onGuide={showGuide} />
      </div>
      <div className="min-w-0">{tools}</div>
      <aside aria-label="פאנל הסימולטור" data-guide={tab} className="min-w-0 rounded-xl border border-border-primary overflow-hidden">
        <div className="p-3 border-b border-border-primary">
          <Segments label="פאנל" value={tab} onChange={openTab} options={TABS} className="[&>button]:flex-auto" />
        </div>
        <div className="p-3">{contents[tab]()}</div>
      </aside>
      {dialogs}
    </div>
  );
}
