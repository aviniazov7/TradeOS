import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { useReplaySession } from '../../../hooks/useReplaySession';
import { openReplay } from '../../../services/openReplay';
import { fitTimeframes, resolveReplayMarket } from '../../../utils/replayMarket';
import { helperTimeframes, shownTimeframes, withTimeframes } from '../../../utils/replayPrefs';
import { readSavedReplay } from '../../../utils/replaySession';
import { defaultStart } from '../../../utils/replayStart';
import ReplaySetup from './ReplaySetup';
import ReplayWorkspace from './ReplayWorkspace';
import { tell } from './tell';
import { useStableCallbacks } from './useStableCallbacks';

// The last replay stays in memory, so coming back from another tab of the page
// does not load its prices again.
const memory = { runId: null, replay: null };
const keep = (runId, replay) => Object.assign(memory, { runId, replay });

const Loading = ({ text }) => (
  <div role="status" className="flex items-center justify-center gap-2 py-24 text-sm text-text-muted">
    <Loader2 className="w-5 h-5 animate-spin text-accent-primary" /> {text}
  </div>
);

/** What is saved so a replay can be opened again at the same candle. */
const placeOf = (replay, runId, { drawings, tags, news, timeframes }) => ({
  symbol: replay.market.symbol,
  source: { id: replay.source.id, symbol: replay.source.symbol, category: replay.source.category || null },
  runId,
  timeframes,
  ...replay.snapshot(),
  drawings,
  news,
  ...tags,
});

/** Carry on from a saved place. */
async function reopen(saved, prefs) {
  const { market, source, clock, runId } = saved;
  const timeframes = fitTimeframes(saved.timeframes, source, market.kind, clock);
  const helpers = helperTimeframes(withTimeframes(prefs, timeframes));
  const { replay: kept } = memory;
  if (memory.runId === runId && kept.state().clock === clock && (kept.state().position?.id || null) === (saved.position?.id || null)) {
    await kept.setTimeframes(timeframes, helpers);
    return { replay: kept, timeframes };
  }
  const [base] = fitTimeframes([saved.base], source, market.kind, clock);
  return { replay: await openReplay({ market, sources: [source], clock, timeframes, helpers, saved: { ...saved, base } }), timeframes };
}

const reason = (err, otherwise) => {
  if (err?.code) return err.message;
  console.error('replay:', err);
  return otherwise;
};

function Replay({ session, trades, savedPairs, firstPair, lists, onSaveTrade, onUpdateTrade, onShowTrade, onLeave }) {
  const { prefs, setPrefs, savePlace } = session;
  const [saved] = useState(() => readSavedReplay(session.place));
  const savedTags = { strategy: saved?.strategy || '', trigger: saved?.trigger || '' };
  // { replay, runId, start: { drawings, tags, news, timeframes } }
  const [running, setRunning] = useState(null);
  const [choosing, setChoosing] = useState(!saved);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [lost, setLost] = useState(null); // why the saved replay did not open
  const [attempt, setAttempt] = useState(0);
  const newest = useRef(null); // the running replay's own { drawings, tags, news, timeframes }

  const show = (timeframes) => {
    if (shownTimeframes(prefs).join() === timeframes.join()) return;
    const { layout, panes } = withTimeframes(prefs, timeframes);
    setPrefs({ layout, panes });
  };

  // ── Where it stopped last time ────────────────────────────────────────
  const opened = useStableCallbacks({
    prefs: () => prefs,
    done: ({ replay, timeframes }) => {
      keep(saved.runId, replay);
      show(timeframes);
      if (timeframes.join() !== saved.timeframes.join()) tell('לתאריך הזה כבר אין מחירים בטווח הזמן הנמוך, אז עלינו לטווח גבוה יותר');
      setRunning({ replay, runId: saved.runId, start: { drawings: saved.drawings, tags: savedTags, news: saved.news, timeframes } });
    },
    failed: (err) => setLost(reason(err, 'משהו השתבש')),
  });
  useEffect(() => {
    if (!saved) return undefined;
    let left = false;
    reopen(saved, opened.prefs()).then((result) => { if (!left) opened.done(result); }, (err) => { if (!left) opened.failed(err); });
    return () => { left = true; };
  }, [saved, attempt, opened]);

  // ── A new one ─────────────────────────────────────────────────────────
  const begin = async ({ market, sources, clock }) => {
    setBusy(true);
    setProblem(null);
    try {
      const timeframes = shownTimeframes(prefs);
      const replay = await openReplay({ market, sources, clock, timeframes, helpers: helperTimeframes(prefs) });
      const runId = crypto.randomUUID();
      const start = { drawings: [], tags: running?.start.tags || savedTags, timeframes };
      keep(runId, replay);
      // From the first moment, not only from the first candle.
      savePlace(placeOf(replay, runId, start), true);
      setRunning({ replay, runId, start });
      setLost(null);
      setChoosing(false);
    } catch (err) {
      setProblem({ message: reason(err, 'משהו השתבש. נסה שוב'), start: err?.start, timeframe: err?.timeframe });
    } finally {
      setBusy(false);
    }
  };

  const { replay, runId } = running || {};
  const onPlace = useCallback((marks, urgent) => {
    newest.current = marks;
    savePlace(placeOf(replay, runId, marks), urgent);
  }, [replay, runId, savePlace]);

  if (saved && !running && !choosing && !lost) return <Loading text="פותח את הסימולטור מאיפה שעצרת" />;
  if (running && !choosing) {
    return (
      <ReplayWorkspace
        key={runId} replay={replay} runId={runId} start={running.start} prefs={prefs} setPrefs={setPrefs} trades={trades} lists={lists}
        onPlace={onPlace} onSaveTrade={onSaveTrade} onUpdateTrade={onUpdateTrade} onShowTrade={onShowTrade} onLeave={onLeave}
        onNew={() => {
          setRunning((r) => ({ ...r, start: newest.current || r.start }));
          setChoosing(true);
        }}
      />
    );
  }

  const market = resolveReplayMarket(firstPair) || resolveReplayMarket('BTCUSDT');
  const last = replay ? { symbol: replay.market.symbol, ...replay.state() } : saved;
  const back = () => {
    if (running) show(running.start.timeframes);
    else setAttempt((n) => n + 1);
    setLost(null);
    setChoosing(false);
  };
  return (
    <div className="max-w-2xl mx-auto rounded-xl border border-border-primary p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-text-primary">סימולטור מסחר</h2>
          <p className="text-sm text-text-muted">בוחרים נכס ותאריך, מתקדמים נר אחרי נר, וכל עסקה שנסגרת נשמרת לבד ביומן.</p>
        </div>
        {(running || lost) && (
          <button type="button" onClick={back} className="shrink-0 h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors cursor-pointer">
            <RotateCcw className="w-4 h-4" /> {lost ? 'נסה לפתוח שוב' : 'חזרה לסימולציה'}
          </button>
        )}
      </div>
      <ReplaySetup
        initial={last ? { symbol: last.symbol, clock: last.clock } : { symbol: market.symbol, clock: defaultStart(market, prefs.jump) }}
        prefs={prefs} setPrefs={setPrefs} savedPairs={savedPairs} busy={busy} error={problem} onStart={begin}
        warning={(lost && `הסימולציה הקודמת לא נפתחה: ${lost}. היא עדיין שמורה.`)
          || (last?.position && 'בסימולציה הקודמת נשארה עסקה פתוחה. אם תתחיל סימולציה חדשה היא לא תישמר ביומן.')}
      />
    </div>
  );
}

/** The backtest page's replay tab: opens where this journal's replay stopped, or asks what to replay. */
export default function ReplayTab({ journalId, ...props }) {
  const session = useReplaySession(journalId);
  if (session.loading || !session.prefs) return <Loading text="טוען" />;
  return <Replay key={journalId} session={session} {...props} />;
}
