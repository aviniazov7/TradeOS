import { useState } from 'react';
import { ArrowLeftRight, Check, Sparkles, TrendingDown, TrendingUp, X } from 'lucide-react';
import StrategySelector from '../../shared/StrategySelector';
import { calculateWinRate } from '../../../utils/calculations';
import { bestR, stopKind, ticketError, totalR, worstR } from '../../../utils/replayEngine';
import { ORDER_LABEL, draftOrder, draftTargets, exitRows, inR, moveDraft, placedTargets, shortR } from '../../../utils/replayDraft';
import { EXIT_REASONS } from '../../../utils/replaySession';
import { formatDuration } from '../../../utils/formatters';
import TradePlan from './TradePlan';
import { priceText } from './chartTheme';
import { fieldBox, panelTitle } from './fields';
import { NewsChips } from '../TradeNews';

const primary = 'w-full h-10 rounded-lg text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';
const quiet = 'h-9 px-2 rounded-lg border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';
const toneOf = (r) => (r > 0 ? 'text-profit' : r < 0 ? 'text-loss' : 'text-text-secondary');
const side = (direction) => (direction === 'long'
  ? { name: 'לונג', Icon: TrendingUp, tint: 'bg-long/15 text-long', solid: 'bg-long text-white hover:bg-long/85' }
  : { name: 'שורט', Icon: TrendingDown, tint: 'bg-short/15 text-short', solid: 'bg-short text-white hover:bg-short/85' });

function R({ value, className = '' }) {
  return <span dir="ltr" className={`num-ltr ${toneOf(value)} ${className}`}>{shortR(value)}</span>;
}

const Fact = ({ label, children }) => (
  <div className="min-w-0 rounded-lg bg-bg-tertiary/60 px-2 py-1.5">
    <div className="text-[10px] text-text-muted">{label}</div>
    <div className="text-sm font-bold text-text-primary truncate">{children}</div>
  </div>
);

const Side = ({ direction }) => {
  const { name, Icon, tint } = side(direction);
  return <span className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-bold ${tint}`}><Icon className="w-3.5 h-3.5" />{name}</span>;
};

const AskAi = ({ children, ...rest }) => (
  <button type="button" className={`${quiet} w-full inline-flex items-center justify-center gap-1.5`} {...rest}><Sparkles className="w-3.5 h-3.5 text-accent-primary" /> {children}</button>
);

// ── The order being prepared ────────────────────────────────────────────

function Draft({ draft, setDraft, view, onOrderPrefs, missingTag, onPlace, onCancel, onFlip, onAsk }) {
  const { price, decimals } = view;
  const order = draftOrder(draft, price, decimals);
  const problem = ticketError(order);
  const { name, solid } = side(draft.direction);
  const move = (line) => (value) => setDraft(moveDraft(draft, line, value, price, decimals));
  // A typed plan is where the next trade starts from. A dragged line is not.
  const setRows = (rows) => {
    const targets = draftTargets(order, rows);
    setDraft({ ...draft, targets });
    if (targets.every((t) => t.r > 0)) onOrderPrefs({ targets });
  };

  return (
    <div className="space-y-3" data-testid="replay-draft">
      <div className="flex items-center justify-between">
        <Side direction={draft.direction} />
        <div className="flex items-center gap-1">
          <button type="button" className={`${quiet} inline-flex items-center gap-1`} onClick={onFlip}><ArrowLeftRight className="w-3.5 h-3.5" /> הפוך כיוון</button>
          <button type="button" className={`${quiet} w-9 grid place-items-center`} onClick={onCancel} aria-label="ביטול" title="ביטול (Esc)"><X className="w-4 h-4" /></button>
        </div>
      </div>
      <TradePlan
        trade={order} risk={order.risk} decimals={decimals} rows={exitRows(order)} toEntry={draft.toEntry} entryHint={ORDER_LABEL[order.type]}
        onEntry={move('entry')} onStop={move('stop')} onRows={setRows}
        onToEntry={(toEntry) => { setDraft({ ...draft, toEntry }); onOrderPrefs({ toEntry }); }}
      />
      {problem ? <p role="alert" className="text-xs text-loss">{problem}</p> : (
        <p className="text-xs text-text-muted">{missingTag ? 'בחר למטה אסטרטגיה או טריגר, כדי שהעסקה תיכנס לסטטיסטיקה.' : 'אפשר גם לגרור את הקווים על הגרף.'}</p>
      )}
      <button type="button" className={`${primary} ${solid}`} disabled={Boolean(problem) || missingTag} onClick={() => onPlace(order)}>
        {order.type === 'market' ? `פתח ${name}` : `שים ${name}: ${ORDER_LABEL[order.type]}`}
      </button>
      <AskAi disabled={Boolean(problem)} onClick={onAsk}>בדיקת AI לפני הכניסה</AskAi>
    </div>
  );
}

// ── A waiting order, an open trade ──────────────────────────────────────

const plan = (trade, decimals, onChange) => ({
  decimals,
  rows: exitRows(trade),
  toEntry: trade.targets.some((t) => t.toEntry),
  onRows: (rows) => onChange({ targets: placedTargets(trade, rows, decimals) }),
  onStop: (stop) => onChange({ stop }),
  onToEntry: (toEntry) => onChange({ targets: trade.targets.map((t) => ({ ...t, toEntry })) }),
});

function Waiting({ ticket, decimals, onChange, onCancel, onAsk }) {
  return (
    <div className="space-y-3" data-testid="replay-waiting">
      <div className="flex items-center justify-between"><Side direction={ticket.direction} /><span className="text-xs text-text-muted">ממתין לכניסה</span></div>
      <TradePlan {...plan(ticket, decimals, onChange)} trade={ticket} risk={Math.abs(ticket.entry - ticket.stop)} entryHint={ORDER_LABEL[ticket.type]} onEntry={(entry) => onChange({ entry })} />
      <button type="button" className={`${quiet} w-full`} onClick={onCancel}>בטל את הפקודה</button>
      <AskAi onClick={onAsk}>בדיקת AI לפני הכניסה</AskAi>
    </div>
  );
}

function OpenTrade({ position, view, onChange, onClose, onAsk }) {
  const { price, clock, decimals } = view;
  const { onToEntry, ...fields } = plan(position, decimals, onChange);
  const guarding = stopKind(position); // 'stop' until it reaches the entry
  return (
    <div className="space-y-3" data-testid="replay-open-trade">
      <div className="flex items-center justify-between">
        <Side direction={position.direction} />
        <R value={totalR(position, price)} className="text-2xl font-extrabold num-mono" />
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <Fact label="הכי רחוק"><R value={bestR(position)} /></Fact>
        <Fact label="הכי נגדך"><R value={-worstR(position)} /></Fact>
        <Fact label="זמן בעסקה">{formatDuration((clock - position.entryAt) / 3600000)}</Fact>
      </div>
      <TradePlan
        {...fields} onToEntry={guarding === 'stop' ? onToEntry : null} trade={{ entry: position.entry, stop: Number(position.stop.toFixed(decimals)) }} risk={position.risk}
        done={position.exits.map((x) => ({ price: x.price, percent: Math.round(x.fraction * 100), r: inR(position, x.price) }))} left={Math.round(position.left * 100)} now={inR(position, price)}
        stopAside={(
          <button type="button" disabled={guarding === 'breakeven'} onClick={() => onChange({ stop: position.entry })} title="הזזת הסטופ למחיר הכניסה (הסטופ המקורי נשמר לחישוב ה-R)"
            className="text-[10px] font-semibold leading-none px-1.5 py-0.5 rounded-md border border-accent-primary/30 text-accent-primary bg-accent-primary/10 hover:bg-accent-primary/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default">
            SL→BE
          </button>
        )}
      />
      <div>
        <div className={`${panelTitle} mb-1.5 flex items-center justify-between`}>
          סגירה עכשיו <span className="font-normal text-text-muted">במחיר <span dir="ltr" className="num-mono">{priceText(price, decimals)}</span></span>
        </div>
        <div dir="ltr" className="grid grid-cols-4 gap-1.5">
          {[25, 50, 75, 100].map((n) => <button key={n} type="button" className={quiet} onClick={() => onClose(n / 100)} aria-label={n === 100 ? 'סגור את כל מה שפתוח' : `סגור ${n} אחוז ממה שפתוח`}>{n}%</button>)}
        </div>
      </div>
      <AskAi onClick={onAsk}>בדיקת AI לעסקה הפתוחה</AskAi>
    </div>
  );
}

// ── The trade that just closed ──────────────────────────────────────────

function Summary({ record, saved, failed, onRetry, onNote, onShow, onDismiss, onAsk }) {
  const before = record.notes || '';
  const [note, setNote] = useState(before);
  return (
    <div className="space-y-2.5 rounded-xl border border-border-primary p-3" data-testid="replay-summary">
      <div className="flex items-center justify-between gap-2">
        <Side direction={record.direction} />
        <span className="text-xs text-text-muted">{EXIT_REASONS[record.exitReason]}</span>
        <R value={record.rResult} className="ms-auto text-xl font-extrabold num-mono" />
        <button type="button" onClick={onDismiss} aria-label="סגור את הסיכום" className="text-text-muted hover:text-text-primary cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <Fact label="הגיע עד"><R value={record.maxR} /></Fact>
        <Fact label="הכי נגדך"><R value={-record.maeR} /></Fact>
        <Fact label="משך">{formatDuration((Date.parse(record.exitDate) - Date.parse(record.date)) / 3600000)}</Fact>
      </div>
      <NewsChips trade={record} max={6} />
      {failed ? (
        <button type="button" className={`${quiet} w-full !text-loss`} onClick={onRetry}>העסקה לא נשמרה. נסה שוב</button>
      ) : (
        <>
          <textarea
            aria-label="הערה לעסקה" rows={2} value={note} placeholder="מה למדת מהעסקה?"
            onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== before && onNote(note.trim())}
            className={`${fieldBox} !h-auto py-2 resize-none text-right`}
          />
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1 text-text-muted">{saved ? <><Check className="w-3.5 h-3.5 text-profit" /> נשמר ביומן</> : 'שומר...'}</span>
            {saved && <button type="button" className="text-accent-primary hover:underline cursor-pointer" onClick={onShow}>לפרטי העסקה</button>}
          </div>
          <AskAi onClick={onAsk}>תחקור AI לעסקה</AskAi>
        </>
      )}
    </div>
  );
}

function RunStats({ trades }) {
  if (!trades.length) return null;
  const total = trades.reduce((sum, t) => sum + (Number(t.rResult) || 0), 0);
  return (
    <div className="grid grid-cols-3 gap-1.5" data-testid="replay-run-stats">
      <Fact label="עסקאות בסימולציה">{trades.length}</Fact>
      <Fact label="הצלחה"><span dir="ltr">{Math.round(calculateWinRate(trades))}%</span></Fact>
      <Fact label="סך הכל"><R value={total} /></Fact>
    </div>
  );
}

/** Everything about the trade: open it, manage it, close it, sum it up. `news` is the list of today. */
export default function TradePanel({ view, draft, setDraft, onStart, onPlace, onCancelDraft, onOrderPrefs, tags, onTags, lists, runTrades, actions, summary, news, onAsk }) {
  const { ticket, position, price } = view;
  const idle = !draft && !ticket && !position;
  return (
    <div className="space-y-3">
      {idle && (
        <div className="grid grid-cols-2 gap-2">
          {['long', 'short'].map((direction) => {
            const { name, Icon, solid } = side(direction);
            return (
              <button key={direction} type="button" disabled={price == null} onClick={() => onStart(direction)} className={`${primary} ${solid} inline-flex items-center justify-center gap-1.5`}>
                <Icon className="w-4 h-4" /> {name}
              </button>
            );
          })}
        </div>
      )}
      {draft && !ticket && !position && (
        <Draft draft={draft} setDraft={setDraft} view={view} onOrderPrefs={onOrderPrefs}
          missingTag={!tags.strategy && !tags.trigger} onPlace={onPlace} onCancel={onCancelDraft} onFlip={() => onStart(draft.direction === 'long' ? 'short' : 'long')} onAsk={onAsk} />
      )}
      {ticket && <Waiting ticket={ticket} decimals={view.decimals} onChange={actions.change} onCancel={actions.cancelOrder} onAsk={onAsk} />}
      {position && <OpenTrade position={position} view={view} onChange={actions.change} onClose={actions.close} onAsk={onAsk} />}
      {summary}
      <div className="space-y-2">
        <StrategySelector label="אסטרטגיה" value={tags.strategy} onChange={(strategy) => onTags({ strategy })} strategies={lists.strategies.all} onAdd={lists.strategies.add} onRemove={lists.strategies.remove} />
        <StrategySelector label="טריגר כניסה" value={tags.trigger} onChange={(trigger) => onTags({ trigger })} strategies={lists.triggers.all} onAdd={lists.triggers.add} onRemove={lists.triggers.remove}
          addLabel="טריגר מותאם" inputPlaceholder="שם טריגר..." emptyText="אין טריגרים" placeholder="בחר טריגר..." />
      </div>
      {news}
      <RunStats trades={runTrades} />
    </div>
  );
}

export { Summary as TradeSummary };
