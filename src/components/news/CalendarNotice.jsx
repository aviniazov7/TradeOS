import { CalendarDays, ExternalLink } from 'lucide-react';
import { CALENDAR_FULL_NOTICE, tradingViewCalendarUrl } from '../../utils/econCalendarLoad';

const MAIN = 'bg-accent-primary text-white hover:bg-accent-primary/90';
const QUIET = 'border border-border-primary text-text-primary hover:bg-bg-tertiary/60';
const BUTTON = 'inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-60';

// Why the list is not the usual one, with a retry. When the list is only the
// big releases (`partial`), TradingView's free calendar, with every event and
// its forecast, can be opened in place of it. `frame` is its address while it
// is open. It loads only then.
export default function CalendarNotice({ text, partial = false, frame = null, onFrame, asking = false, onRetry }) {
  const toggle = () => onFrame(
    frame ? null : tradingViewCalendarUrl({ dark: !document.documentElement.classList.contains('light') }),
  );

  return (
    <div className="mb-4 rounded-xl border border-border-primary bg-bg-secondary overflow-hidden">
      <div className="px-4 py-3">
        <p role="status" className="text-sm text-text-secondary">{frame ? CALENDAR_FULL_NOTICE : text}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {partial && (
            <button type="button" aria-expanded={!!frame} onClick={toggle} className={`${BUTTON} ${frame ? QUIET : MAIN}`}>
              <CalendarDays className="w-4 h-4" aria-hidden />
              {frame ? 'חזרה לרשימה הקצרה' : 'היומן המלא של TradingView'}
            </button>
          )}
          {!frame && (
            <button type="button" onClick={onRetry} disabled={asking} className={`${BUTTON} ${partial ? QUIET : MAIN}`}>
              {asking ? 'בודק...' : 'נסה שוב'}
            </button>
          )}
        </div>
      </div>
      {frame && (
        <>
          <iframe
            title="היומן הכלכלי של TradingView"
            src={frame}
            className="block w-full h-[70vh] min-h-[420px] border-0 border-t border-border-primary"
          />
          <a
            href="https://www.tradingview.com/economic-calendar/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 min-h-11 px-4 text-xs text-text-muted hover:text-text-primary border-t border-border-primary"
          >
            היומן מוצג מ-TradingView. לפתיחה באתר שלהם
            <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
        </>
      )}
    </div>
  );
}
