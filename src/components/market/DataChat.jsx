import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { m } from 'framer-motion';
import { Send, RotateCcw, History, Crown, Copy, Check, TrendingDown, Target, Clock, AlertTriangle, CalendarRange, Repeat } from 'lucide-react';
import { explainAnswer } from '../../services/dataChatApi';
import { useAiUsage } from '../../hooks/useAiUsage';
import { useDataChatLog } from '../../hooks/useDataChatLog';
import { useUserStrategies } from '../../hooks/useUserStrategies';
import { dailyAiQuotaMessage, isDailyAiQuotaExhausted } from '../../utils/aiQuotaGate';
import { answerFromData } from '../../utils/dataChat/facts';
import { LOG_SIZE, newEntryId } from '../../utils/dataChat/log';
import { knownNames } from '../../utils/dataChat/names';
import { planQuestion } from '../../utils/dataChat/question';
import { readRows } from '../../utils/dataChat/rows';
import { namesInText } from '../../utils/dataChat/textParts';
import ConfirmDialog from '../shared/ConfirmDialog';
import { BotMark, HistoryMenu, HistoryRow, TypingIndicator } from './chatParts';
import DataAnswer from './DataAnswer';

/** The longest question that the Worker reads. */
const QUESTION_MAX = 500;
/** The time between two questions to the AI, the same as in the chat next to this one. */
const PAUSE_MS = 6_000;

const QUICK_QUESTIONS = [
  { Icon: TrendingDown, text: 'איפה אני מפסיד הכי הרבה?' },
  { Icon: Target, text: 'איזו אסטרטגיה הכי טובה שלי?' },
  { Icon: CalendarRange, text: 'מה השתנה החודש?' },
  { Icon: Clock, text: 'באילו שעות אני סוחר הכי טוב?' },
  { Icon: AlertTriangle, text: 'איזו טעות עולה לי הכי הרבה?' },
  { Icon: Repeat, text: 'איך אני סוחר אחרי הפסד?' },
];

// Questions about the trader's own trades. The answer is found and worked out here, in
// code, from the trades of the signed-in user that the page already holds. The AI gets
// only that answer and the facts behind it, and puts them into simple words.
export default function DataChat({ heightClass, trades, loading, journalId, journalName = '', active = true }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { allStrategies } = useUserStrategies('journal');
  const log = useDataChatLog();
  const usage = useAiUsage();
  const { refresh } = usage;

  const cardRef = useRef(null);
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const historyBtnRef = useRef(null);
  const copiedTimer = useRef(null);
  const askedAt = useRef(0);
  // The last question and what it was about, for "ומה עם ETH?" and "ולמה?".
  const last = useRef(null);
  const known = useMemo(() => knownNames(readRows(trades || []), allStrategies), [trades, allStrategies]);

  // The questions that are left also go down in the chat next to this one.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) refresh();
    wasActive.current = active;
  }, [active, refresh]);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  // The newest question goes to the top, so that its answer is read from the start. When
  // the answer comes, a reader who went up to an older one is left there.
  const newest = items[items.length - 1];
  const newestId = newest?.id;
  const waiting = !!newest?.waiting;
  const seen = useRef('');
  useEffect(() => {
    const box = boxRef.current;
    const row = box?.querySelector('[data-question]:last-of-type');
    const asked = newestId !== seen.current;
    seen.current = newestId;
    // On a small phone the chat ends under the bottom bar. scroll-mb is the room of that bar.
    if (row && asked) cardRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    if (row && (asked || row.offsetTop < box.scrollTop + box.clientHeight)) {
      box.scrollTo?.({ top: row.offsetTop - 12, behavior: 'smooth' });
    }
  }, [newestId, waiting]);

  const closed = isDailyAiQuotaExhausted(usage) ? dailyAiQuotaMessage(usage) : '';
  const ready = !loading && !asking && !closed;

  const ask = async () => {
    const question = input.trim();
    if (!question || !ready) return;
    const now = new Date();
    const previous = last.current?.journalId === journalId ? last.current : null;
    const plan = planQuestion(question, { now, known, previous: previous?.plan });
    const pack = answerFromData(trades || [], plan, { now, journalName });
    const before = plan.goesOn ? previous?.question : '';
    setInput('');
    setNotice('');
    // On a phone the keyboard closes, and leaves its room to the answer.
    if (window.matchMedia?.('(pointer: coarse)').matches) inputRef.current?.blur();
    else inputRef.current?.focus();
    const item = {
      id: newEntryId(now.getTime()), at: now.getTime(), q: question, a: pack.answer, by: 'code', why: '',
      names: namesInText([pack.answer, ...pack.basis, ...pack.caveats].join('\n'), pack.entities),
      table: pack.table, basis: pack.basis, caveats: pack.caveats,
    };
    const answered = (done) => {
      last.current = { journalId, question, plan: { ...plan, focus: pack.focus } };
      setItems((list) => [...list.filter(({ id }) => id !== done.id), done]);
      log.add(done);
    };
    if (!pack.ai) {
      answered(item);
      return;
    }

    setAsking(true);
    setItems((list) => [...list, { ...item, waiting: true }]);
    const pause = askedAt.current + PAUSE_MS - Date.now();
    if (pause > 0) await new Promise((resolve) => { setTimeout(resolve, pause); });
    askedAt.current = Date.now();
    const { answer, why = '', limit } = await explainAnswer({ question, previous: before, pack });
    if (limit) {
      setItems((list) => list.filter(({ id }) => id !== item.id));
      setInput((typed) => typed || question);
      setNotice(limit);
    } else {
      answered(answer ? { ...item, a: answer, by: 'ai', names: namesInText([answer, ...pack.basis, ...pack.caveats].join('\n'), pack.entities) } : { ...item, why });
    }
    setAsking(false);
    refresh();
  };

  const startOver = () => {
    setItems([]);
    setNotice('');
    last.current = null;
  };
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const openEntry = (entry) => {
    startOver();
    setItems([{ ...entry, old: true }]);
    closeHistory();
  };
  const removeEntries = (ids) => {
    log.remove(ids);
    setItems((list) => list.filter(({ id }) => !ids.includes(id)));
  };
  const pick = (text) => {
    // Lands in the box, never auto-sent: the user can edit it, and a stray
    // tap must not spend one of their daily questions.
    setInput(text);
    inputRef.current?.focus();
  };
  const copy = async (item) => {
    try {
      await navigator.clipboard.writeText(item.a);
      setCopied(item.id);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch {
      setNotice('ההעתקה נכשלה');
    }
  };

  const remaining = !usage.loading && usage.limit ? Math.max(0, usage.limit - usage.used) : null;
  const message = closed || notice;
  const toolBtn = 'h-8 sm:h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 text-text-secondary hover:text-text-primary bg-bg-tertiary border border-border-primary hover:border-border-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div ref={cardRef} className="w-full max-lg:scroll-mb-[calc(env(safe-area-inset-bottom,0px)+5.5rem)]">
      <div className={`relative flex flex-col bg-bg-secondary border border-border-primary rounded-2xl overflow-hidden ${heightClass}`}>
        {/* Toolbar: whose trades the answers are from + history / start over. */}
        <div className="flex items-center justify-between gap-3 px-4 py-1.5 sm:py-2.5 border-b border-border-primary">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-profit shrink-0" style={{ boxShadow: '0 0 8px var(--color-profit)' }} />
            <span className="text-sm font-semibold text-text-primary truncate">{journalName ? <>התשובות מתוך <bdi>{journalName}</bdi></> : 'התשובות מהעסקאות שלך'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" ref={historyBtnRef} onClick={() => setHistoryOpen((open) => !open)} className={toolBtn} title="השאלות ששאלת" aria-expanded={historyOpen}>
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">היסטוריה</span>
              {log.entries.length > 0 && (
                <span className="num-mono text-[10px] px-1.5 rounded-full bg-accent-primary/15 text-accent-hover">{log.entries.length}</span>
              )}
            </button>
            <button type="button" onClick={startOver} disabled={asking} className={toolBtn} title="שיחה חדשה">
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">שיחה חדשה</span>
            </button>
          </div>
        </div>

        {historyOpen && (
          <HistoryMenu
            anchor={historyBtnRef}
            onClose={closeHistory}
            title={log.entries.length === 0 ? 'עוד לא שאלת כאן שאלות' : (
              <span className="flex items-center justify-between gap-2">
                <span>{LOG_SIZE} השאלות האחרונות. רק אתה רואה אותן.</span>
                <button type="button" onClick={() => { closeHistory(); setClearing(true); }} className="shrink-0 text-loss hover:underline cursor-pointer">מחק הכל</button>
              </span>
            )}
          >
            {log.entries.map((entry) => (
              <HistoryRow
                key={entry.id}
                title={entry.q}
                at={entry.at}
                active={items.some(({ id }) => id === entry.id)}
                onOpen={() => openEntry(entry)}
                onDelete={() => removeEntries([entry.id])}
                deleteLabel="מחק שאלה"
              />
            ))}
          </HistoryMenu>
        )}
        <ConfirmDialog
          isOpen={clearing}
          onClose={() => setClearing(false)}
          onConfirm={() => removeEntries(log.entries.map(({ id }) => id))}
          title="למחוק את כל השאלות?"
          message="השאלות והתשובות יימחקו מהחשבון שלך. העסקאות לא משתנות."
        />

        {/* Questions with their answers / welcome */}
        <div ref={boxRef} aria-live="polite" className={`flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5 py-3 space-y-4 sm:py-5 sm:space-y-5 relative ${items.length ? '' : 'flex flex-col'}`}>
          {items.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-5">
              <div className="space-y-1.5">
                <h2 className="text-xl md:text-2xl font-bold text-text-primary">שאל על המסחר שלך</h2>
                <p className="text-sm text-text-secondary max-w-md mx-auto leading-relaxed">
                  כל מספר מחושב מהעסקאות שלך, וה-AI רק מסביר אותו במילים פשוטות. מתחת לכל תשובה רואים על מה היא מבוססת.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl">
                {QUICK_QUESTIONS.map(({ Icon, text }) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => pick(text)}
                    disabled={!!closed}
                    className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-right bg-bg-tertiary border border-border-primary hover:border-accent-primary/40 hover:bg-accent-primary/5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span className="w-8 h-8 rounded-lg bg-accent-primary/12 text-accent-hover grid place-items-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-sm text-text-primary">{text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {items.map((item) => (
            <m.div key={item.id} data-question initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-5">
              <div className="flex flex-col items-start gap-1">
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed bg-accent-primary/15 border border-accent-primary/25 text-text-primary rounded-tr-md">
                  <p dir="auto" className="whitespace-pre-line break-words">{item.q}</p>
                </div>
                {item.old && (
                  <span className="px-1 text-[11px] text-text-muted">
                    התשובה מ-<bdi dir="ltr">{new Date(item.at).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}</bdi>
                  </span>
                )}
              </div>
              {item.waiting ? <TypingIndicator /> : (
                <div className="group flex items-start gap-2.5 flex-row-reverse">
                  <BotMark />
                  <div className="flex flex-col gap-1 min-w-0 max-w-[92%] sm:max-w-[85%]">
                    <div className="rounded-2xl px-4 py-3 text-[15px] leading-relaxed bg-bg-tertiary text-text-primary/90 rounded-tl-md">
                      <DataAnswer item={item} />
                    </div>
                    <button
                      type="button"
                      onClick={() => copy(item)}
                      className="self-end inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-text-primary transition-opacity cursor-pointer px-1 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      title="העתק תשובה"
                    >
                      {copied === item.id ? <><Check className="w-3 h-3 text-profit" /> הועתק</> : <><Copy className="w-3 h-3" /> העתק</>}
                    </button>
                  </div>
                </div>
              )}
            </m.div>
          ))}
        </div>

        {/* Input: one box with the send button inside, the questions that are left underneath. */}
        <div className="border-t border-border-primary px-3 sm:px-4 pt-3 pb-2.5">
          {message && (
            <div role="alert" className="mb-2 rounded-xl bg-loss/10 border border-loss/25 px-3 py-2 text-xs text-loss">
              {message}
              {message.includes('שדרג ל-Premium') && (
                <button type="button" onClick={() => navigate('/premium')} className="ms-2 underline text-accent-primary cursor-pointer">לשדרוג Premium</button>
              )}
            </div>
          )}
          <div className="flex items-end gap-2 rounded-2xl bg-bg-tertiary border border-border-primary focus-within:border-accent-primary/60 transition-colors p-1.5 ps-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                ask();
              }}
              placeholder={loading ? 'טוען את העסקאות שלך…' : 'שאל על העסקאות שלך…'}
              aria-label="שאלה על העסקאות שלך"
              maxLength={QUESTION_MAX}
              disabled={!!closed}
              rows={1}
              className="flex-1 bg-transparent py-2 text-[15px] text-text-primary placeholder-text-muted outline-none resize-none field-sizing-content"
              style={{ maxHeight: '120px' }}
            />
            <button
              type="button"
              onClick={ask}
              disabled={!input.trim() || !ready}
              aria-label="שליחה"
              className="w-10 h-10 rounded-xl bg-accent-muted hover:bg-accent-primary text-white grid place-items-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          {remaining != null && (
            <div className="flex items-center justify-between gap-2 mt-1.5 px-1 text-[11px] text-text-muted">
              <span className="inline-flex items-center gap-1">
                {usage.premium && <Crown className="w-3 h-3 text-accent-hover" />}
                {usage.premium ? 'Premium' : 'מסלול חינמי'}
              </span>
              <span className={remaining <= 3 ? 'text-loss font-semibold' : ''}>נשארו {remaining} מתוך {usage.limit} שאלות היום</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
