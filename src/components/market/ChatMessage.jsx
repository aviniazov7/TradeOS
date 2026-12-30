import { memo, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Image as ImageIcon, Sparkles } from 'lucide-react';
import { useJournalContext } from '../../contexts/JournalContext';
import { lazyWithChunkReload as lazy } from '../../utils/chunkReload';
import { formatAIText } from '../../utils/aiChatHelpers';
import { CHART_NOTE } from '../../utils/chartPrompt';
import { dayText } from '../../utils/dataChat/periods';
import { journalText } from '../../utils/journalBooks';
import DataAnswer from './DataAnswer';

const ChatChart = lazy(() => import('./ChatChart'));
const AnalystInsights = lazy(() => import('../journal/AnalystInsights'));

const waiting = <div className="h-32 animate-pulse rounded-2xl bg-bg-tertiary" />;

function Question({ message }) {
  return (
    <div className="flex justify-end" data-question>
      <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-accent-primary/15 px-4 py-2.5 text-[15px] leading-relaxed text-text-primary sm:max-w-[75%]">
        {message.image && <img src={message.image} alt="הגרף שצורף" className="mb-2 max-h-56 w-auto rounded-xl" />}
        {!message.image && message.hadImage && (
          <span className="mb-1 flex items-center gap-1.5 text-xs text-text-secondary"><ImageIcon className="h-3.5 w-3.5" aria-hidden /> צורף צילום גרף</span>
        )}
        {message.text && <p dir="auto" className="whitespace-pre-line break-words">{message.text}</p>}
      </div>
    </div>
  );
}

/** Which journals an answer is about. An answer from the data says it with its numbers. */
function About({ name }) {
  return (
    <p className="mt-2.5 border-t border-border-primary/60 pt-2 text-[11px] leading-relaxed text-text-muted">
      <span className="font-semibold text-text-secondary">מבוסס על: </span><bdi>{journalText(name)}</bdi>
    </p>
  );
}

/** The open risk and the plan, as they are now. The code works them out, without the AI. */
function CheckAnswer({ book: { name, journals, trades } }) {
  const { activeJournal, setActiveJournalId } = useJournalContext();
  if (!trades.length) return <p>אין עדיין עסקאות {journals.length > 1 ? 'ביומנים שלך' : 'ביומן הזה'}, ולכן אין מה לבדוק. אחרי העסקה הראשונה אפשר לבקש שוב.</p>;
  // The full report is about one journal, and it opens in the journal page.
  const report = journals.length === 1 ? journals[0] : activeJournal;
  return (
    <>
      <Suspense fallback={waiting}><AnalystInsights trades={trades} journals={journals} /></Suspense>
      {name && <About name={name} />}
      <Link to="/journal?ai=1" onClick={() => { if (report) setActiveJournalId(report.id); }} className="mt-4 inline-flex h-10 max-w-full items-center gap-2 rounded-xl border border-accent-primary/30 bg-accent-primary/12 px-4 text-sm font-semibold text-accent-hover transition-colors hover:bg-accent-primary/20">
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">דוח AI מלא על {report?.name ? <bdi>{journalText(report.name)}</bdi> : 'היומן'}</span>
      </Link>
    </>
  );
}

function Words({ message, book }) {
  if (message.check) return <CheckAnswer book={book} />;
  if (message.data) return <DataAnswer item={{ ...message.data, a: message.text }} />;
  return (
    <>
      {message.chart && (
        <Suspense fallback={<div className="mb-2 h-40 animate-pulse rounded-xl bg-bg-tertiary" />}>
          <ChatChart prices={message.chart.prices} coinSymbol={message.chart.symbol} />
        </Suspense>
      )}
      {formatAIText(message.text)}
      {message.about && <About name={message.about} />}
      {message.picture && <p className="mt-3 text-[11px] leading-relaxed text-text-muted">{CHART_NOTE}</p>}
    </>
  );
}

/** One question, or one answer. An answer has the whole width, so a table has room on a phone. */
function ChatMessage({ message, book, copied, onCopy, today }) {
  if (message.role === 'user') return <Question message={message} />;
  const day = message.timestamp ? dayText(new Date(message.timestamp)) : '';
  return (
    <div className="group min-w-0 text-[15px] leading-relaxed text-text-primary/90" data-answer>
      <Words message={message} book={book} />
      {/* The numbers of an old answer are the ones of its day. */}
      {message.data && day && day !== today && <p className="mt-1 text-[11px] text-text-muted">התשובה מ-<bdi dir="ltr">{day}</bdi>.</p>}
      {!message.check && (
        <button
          type="button"
          onClick={() => onCopy(message)}
          title="העתקת התשובה"
          className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-lg text-[11px] text-text-muted transition-colors hover:text-text-primary cursor-pointer"
        >
          {copied ? <><Check className="h-3.5 w-3.5 text-profit" aria-hidden /> הועתק</> : <><Copy className="h-3.5 w-3.5" aria-hidden /> העתקה</>}
        </button>
      )}
    </div>
  );
}

// The answer above does not change while a new one is being written.
export default memo(ChatMessage);
