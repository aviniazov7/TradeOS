import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Lightbulb, NotebookPen, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import ThinkingIndicator from '../../shared/ThinkingIndicator';
import { useAiUsage } from '../../../hooks/useAiUsage';
import { dailyAiQuotaMessage, isDailyAiQuotaExhausted } from '../../../utils/aiQuotaGate';
import { formatTime } from '../../../utils/formatters';
import { renderBulletHtml } from '../../../utils/renderBulletHtml';
import { COACH_QUESTIONS, MIN_RUN_TRADES, coachNote, coachSections } from '../../../utils/replayCoach';
import { useOnChange } from './useDrawings';

const TONES = {
  good: { Icon: TrendingUp, text: 'text-profit', dot: 'bg-profit' },
  bad: { Icon: TrendingDown, text: 'text-loss', dot: 'bg-loss' },
  next: { Icon: Lightbulb, text: 'text-accent-primary', dot: 'bg-accent-primary' },
};
// Why a question cannot be asked yet.
const WAITS = {
  market: 'כשיהיו מספיק נרות על הגרף',
  setup: 'אחרי שבוחרים לונג או שורט',
  trade: 'אחרי שעסקה נסגרת',
  run: `אחרי ${MIN_RUN_TRADES} עסקאות`,
};
const STEPS = ['קורא את הגרפים', 'בודק מגמה ורמות', 'משווה ליומן שלך', 'כותב לך תשובה'];

function Answer({ answer, moved, onSaveNote }) {
  const [saved, setSaved] = useState(null); // null | 'saving' | 'saved'
  const sections = coachSections(answer.question, answer.text);
  const save = () => {
    setSaved('saving');
    onSaveNote(answer.tradeId, coachNote(sections)).then(() => setSaved('saved'), () => setSaved(null));
  };
  return (
    <div className="space-y-2.5" data-testid="simulator-answer">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-text-primary">{COACH_QUESTIONS.find((q) => q.id === answer.question).label}</h3>
        {answer.question !== 'run' && <span className="shrink-0 text-[11px] text-text-muted">{answer.tradeId ? 'הכניסה של' : 'לפי'} <span dir="ltr">{formatTime(new Date(answer.at))}</span></span>}
      </div>
      {moved && <p className="text-[11px] text-text-muted">הגרף התקדם מאז התשובה.</p>}
      {sections.map(({ title, tone, bullets }) => {
        const { Icon, text, dot } = TONES[tone];
        return (
          <section key={title} className="rounded-xl bg-bg-tertiary/60 p-3 space-y-1.5">
            {title && <h4 className={`flex items-center gap-1.5 text-xs font-bold ${text}`}><Icon className="w-3.5 h-3.5" /> {title}</h4>}
            <ul className="space-y-1.5">
              {bullets.map((b, i) => (
                <li key={i} className="flex gap-2 text-[13px] text-text-primary leading-relaxed">
                  <span className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                  <span className="min-w-0" dangerouslySetInnerHTML={{ __html: renderBulletHtml(b) }} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {answer.tradeId && (saved === 'saved' ? (
        <p className="inline-flex items-center gap-1 text-xs text-text-muted"><Check className="w-3.5 h-3.5 text-profit" /> נשמר בהערות של העסקה</p>
      ) : (
        <button type="button" disabled={saved === 'saving'} onClick={save} className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer disabled:opacity-40">
          <NotebookPen className="w-3.5 h-3.5" /> שמור בהערות של העסקה
        </button>
      ))}
    </div>
  );
}

/**
 * The AI inside the simulator: four questions about what is on the screen.
 * @param can   which questions can be asked now: { market, setup, trade, run }
 * @param clock where the simulator stands, to tell when an answer is behind it
 */
export default function SimulatorCoach({ answer, can, clock, onAsk, onSaveNote }) {
  const usage = useAiUsage();
  const spent = isDailyAiQuotaExhausted(usage) ? dailyAiQuotaMessage(usage) : '';
  const left = Math.max(0, usage.limit - usage.used);
  const loading = Boolean(answer?.loading);
  useOnChange(loading, () => { if (!loading) usage.refresh(); });
  const problem = !loading && (answer?.error || spent);

  // The questions fill the panel: bring in what the AI is doing, and then as
  // much of its answer as fits.
  const result = useRef(null);
  const asking = useRef(false);
  useEffect(() => {
    if (loading || asking.current) result.current?.scrollIntoView({ block: 'nearest' });
    asking.current = loading;
  }, [loading]);

  return (
    <div className="space-y-3" data-testid="simulator-coach">
      <div className="space-y-1.5">
        {COACH_QUESTIONS.map(({ id, label, gives }) => (
          <button
            key={id} type="button" disabled={!can[id] || loading || Boolean(spent)} onClick={() => onAsk(id)}
            className={`w-full min-h-10 px-3 py-1.5 flex items-center gap-2 rounded-lg border text-right transition-colors cursor-pointer disabled:cursor-default ${can[id] ? 'border-accent-primary/30 bg-accent-primary/10 text-text-primary hover:bg-accent-primary/20 disabled:opacity-50' : 'border-border-primary text-text-muted'}`}
          >
            <Sparkles className={`w-4 h-4 shrink-0 ${can[id] ? 'text-accent-primary' : ''}`} />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold">{label}</span>
              <span className="block text-[11px] text-text-muted">{gives}</span>
              {!can[id] && <span className="block text-[11px] text-text-muted">נפתח {WAITS[id]}</span>}
            </span>
          </button>
        ))}
      </div>
      <div ref={result} className="space-y-3 empty:hidden scroll-mt-24 scroll-mb-28 lg:scroll-m-3">
        {loading && <ThinkingIndicator steps={STEPS} />}
        {problem && <p role="alert" className="flex items-start gap-2 rounded-lg border border-loss/30 bg-loss/10 p-2.5 text-xs text-loss"><AlertCircle className="w-4 h-4 shrink-0" /> {problem}</p>}
        {answer?.text && <Answer key={`${answer.question}:${answer.text}`} answer={answer} moved={!answer.tradeId && clock !== answer.at} onSaveNote={onSaveNote} />}
      </div>
      <p className="text-[11px] leading-relaxed text-text-muted">
        ה-AI לא מקבל תאריך ולא מחירים, רק את מה שכבר רואים על הגרף. ככה הוא לא יכול לדעת מה קרה אחר כך.
        {!usage.loading && !usage.unlimited && !spent && ` ${left === 1 ? 'נשארה לך שאלה אחת' : `נשארו לך ${left} שאלות`} היום.`}
      </p>
    </div>
  );
}
