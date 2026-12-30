import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, History, SquarePen } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAiUsage } from '../../hooks/useAiUsage';
import { useChatHistory } from '../../hooks/useChatHistory';
import { useUserStrategies } from '../../hooks/useUserStrategies';
import { fetchCoinChart } from '../../services/coingeckoApi';
import { explainAnswer } from '../../services/dataChatApi';
import { sendMessageStream } from '../../services/groqApi';
import { fileToCompressedDataUrl, formatAIText } from '../../utils/aiChatHelpers';
import { chartQuotaBlock, dailyAiQuotaMessage, isDailyAiQuotaExhausted } from '../../utils/aiQuotaGate';
import { chartPrompt } from '../../utils/chartPrompt';
import { answerFromData } from '../../utils/dataChat/facts';
import { newEntryId } from '../../utils/dataChat/log';
import { knownNames } from '../../utils/dataChat/names';
import { dayText } from '../../utils/dataChat/periods';
import { routeQuestion } from '../../utils/dataChat/route';
import { readRows } from '../../utils/dataChat/rows';
import { namesInText } from '../../utils/dataChat/textParts';
import { buildChatJournalContext, chatRowHint } from '../../utils/recentTradesContext';
import { detectCoinFromText } from '../../utils/technicals';
import AgentAvatar from '../shared/AgentAvatar';
import ConfirmDialog from '../shared/ConfirmDialog';
import SelectDropdown from '../shared/SelectDropdown';
import ChatComposer from './ChatComposer';
import ChatMessage from './ChatMessage';
import ChatWelcome from './ChatWelcome';
import { HistoryMenu, HistoryRow, Waiting } from './chatParts';

/** Between two questions to the AI, so that the shared limits of the providers hold. */
const PAUSE_MS = 6_000;
/** Coming back within this time goes on with the conversation, and later starts a new one. */
const RESUME_MS = 30 * 60_000;
/** What the AI reads of the conversation, from a question on. The server reads 8 messages. */
const REMEMBERED = 6;
const MAX_PICTURE = 10 * 1024 * 1024;
const CHECK = 'בדיקת הסיכון והתוכנית שלי';
const WAITING = { data: 'בודק את העסקאות שלך', picture: 'קורא את הגרף', talk: 'חושב' };

const rowsText = ({ head, rows }) => [head, ...rows.map((row) => row.map(({ text }) => text))].map((row) => row.join(' | ')).join('\n');

/** What the AI reads of the conversation so far. A picture goes only with its own question. */
function said({ role, text, image, hadImage, data, check }) {
  if (role === 'user') return { role, text: image || hadImage ? `[צילום גרף] ${text}` : text };
  if (check) return { role, text: 'לסוחר הוצגה בדיקה של הסיכון הפתוח ושל העמידה בתוכנית המסחר שלו.' };
  return { role, text: data?.table ? `${text}\n${rowsText(data.table)}`.slice(0, 2000) : text };
}

function resumed({ items, open }) {
  const [latest] = items;
  return latest && !latest.elsewhere && Date.now() - latest.at < RESUME_MS ? { id: latest.id, messages: open(latest.id) } : { id: null, messages: [] };
}

/**
 * TradeAI: one box for everything. A question about the trader's own trades is worked out in
 * code, and the AI only puts the result into words. A picture of a chart is analyzed, the open
 * risk and the plan are checked in place, and the rest is a conversation with the AI.
 *
 * `books` are the journals to ask about (see journalBooks), and `bookId` is the chosen one.
 */
export default function AIChat({ heightClass = '', uid, books, bookId = null, onBook, loading = false }) {
  const book = books.find(({ id }) => id === bookId) || books[0];
  const { trades } = book;
  const { isPremium } = useAuth();
  const usage = useAiUsage();
  const { refresh } = usage;
  const history = useChatHistory(uid);
  const { allStrategies } = useUserStrategies('journal');
  const known = useMemo(() => knownNames(readRows(trades), allStrategies), [trades, allStrategies]);

  const [start] = useState(() => resumed(history));
  const [messages, setMessages] = useState(start.messages);
  const [openId, setOpenId] = useState(start.id);
  const [input, setInput] = useState('');
  const [picture, setPicture] = useState(null);
  const [busy, setBusy] = useState('');
  const [writing, setWriting] = useState('');
  const [notice, setNotice] = useState(null);
  const [copied, setCopied] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [away, setAway] = useState(false);

  const live = useRef(start);
  // The last question about the trades, for "ומה עם ETH?" and "ולמה?".
  const last = useRef(null);
  const talked = useRef(false);
  const askedAt = useRef(0);
  const copyTimer = useRef(null);
  const batch = useRef(null);
  const boxRef = useRef(null);
  const contentRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const historyBtn = useRef(null);
  useEffect(() => () => { clearTimeout(copyTimer.current); clearTimeout(batch.current); }, []);

  /** Changes the open conversation, and keeps it. */
  const { save } = history;
  const put = useCallback((update) => {
    const next = update(live.current.messages);
    const id = live.current.id || newEntryId(Date.now());
    live.current = { id, messages: next };
    setMessages(next);
    setOpenId(id);
    // A question alone is not a conversation yet: its answer can still fail.
    if (next.length && next[next.length - 1].role !== 'user') save(id, next);
  }, [save]);

  // The newest question goes to the top and its answer is read from the start. A reader who
  // scrolls is left where they are.
  const follow = useRef(true);
  const free = () => { follow.current = false; };
  const toNewest = useCallback((behavior) => {
    const box = boxRef.current;
    const questions = box?.querySelectorAll('[data-question]');
    const newest = questions?.[questions.length - 1];
    if (newest && follow.current) box.scrollTo?.({ top: newest.offsetTop - 12, behavior });
  }, []);
  const moves = writing ? 'auto' : 'smooth';
  useEffect(() => { toNewest(moves); }, [messages, writing, busy, moves, toNewest]);
  // Part of an answer can come after it, like the risk check or the chart of a coin.
  useEffect(() => {
    const watch = new ResizeObserver(() => toNewest(moves));
    watch.observe(contentRef.current);
    return () => watch.disconnect();
  }, [moves, toNewest]);
  const toEnd = () => {
    free();
    boxRef.current?.scrollTo?.({ top: boxRef.current.scrollHeight, behavior: 'smooth' });
  };

  const switchTo = (id, list) => {
    live.current = { id, messages: list };
    last.current = null;
    talked.current = false;
    follow.current = true;
    setMessages(list);
    setOpenId(id);
    setNotice(null);
    setAway(false);
    setHistoryOpen(false);
  };
  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  const spent = isDailyAiQuotaExhausted(usage);
  const pause = async () => {
    const wait = askedAt.current + PAUSE_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait); });
    askedAt.current = Date.now();
  };
  const taken = () => {
    follow.current = true;
    setInput('');
    setPicture(null);
    setNotice(null);
    // On a phone the keyboard closes, and leaves its room to the answer.
    if (window.matchMedia?.('(pointer: coarse)').matches) inputRef.current?.blur();
    else inputRef.current?.focus();
  };

  const showCheck = (question) => {
    const at = Date.now();
    taken();
    last.current = null;
    talked.current = false;
    put((list) => [...list, { role: 'user', text: question, timestamp: at }, { role: 'model', text: CHECK, timestamp: at + 1, check: true, book: book.id }]);
  };

  const answerFromTrades = async (question, plan, now) => {
    const pack = answerFromData(trades, plan, { now, journalName: book.name, many: book.journals.length > 1 });
    const previous = plan.goesOn ? last.current?.question || '' : '';
    const at = now.getTime();
    const id = newEntryId(at);
    const answered = (text, by, why = '') => {
      const data = {
        id, by, why, names: namesInText([text, ...pack.basis, ...pack.caveats].join('\n'), pack.entities),
        table: pack.table, basis: pack.basis, caveats: pack.caveats,
      };
      last.current = { bookId: book.id, question, plan: { ...plan, focus: pack.focus } };
      talked.current = false;
      put((list) => [...list, { role: 'model', text, timestamp: Date.now(), data }]);
      history.addToLog({ ...data, at, q: question, a: text });
    };
    taken();
    put((list) => [...list, { role: 'user', text: question, timestamp: at }]);
    if (!pack.ai || spent) {
      answered(pack.answer, 'code', pack.ai ? 'limit' : '');
      return;
    }
    setBusy('data');
    await pause();
    const { answer, why, limit } = await explainAnswer({ question, previous, pack });
    if (answer) answered(answer, 'ai');
    else answered(pack.answer, 'code', limit ? 'limit' : why);
    setBusy('');
    refresh();
  };

  const talk = async (question, { image = null, personal = false, now }) => {
    if (image && !isPremium) {
      setNotice({ text: 'ניתוח של צילום גרף פתוח למנויי Premium.', premium: true });
      return;
    }
    const blocked = image ? chartQuotaBlock(usage) : spent && dailyAiQuotaMessage(usage);
    if (blocked) {
      setNotice({ text: blocked, premium: !isPremium });
      return;
    }
    const mine = { role: 'user', text: question, timestamp: now.getTime(), ...(image ? { image } : {}) };
    // The trades go along only when the question speaks of the trader. A picture goes alone:
    // it fills most of what the vision model reads.
    const context = personal && trades.length ? buildChatJournalContext(trades, question, { journalName: book.name }) : null;
    const outgoing = image ? [{ role: 'user', text: chartPrompt(question), image }] : [
      ...live.current.messages.map(said).slice(-REMEMBERED),
      { role: 'user', text: `${question}${context ? chatRowHint(question) : ''}` },
    ];
    const coin = image ? null : detectCoinFromText(question);
    const chart = coin && fetchCoinChart(coin.coingeckoId, 30, coin.symbol)
      .then((found) => (found?.prices ? { prices: found.prices, symbol: coin.symbol } : null))
      .catch(() => null);
    taken();
    put((list) => [...list, mine]);
    last.current = null;
    talked.current = true;
    setBusy(image ? 'picture' : 'talk');
    let words = '';
    const answered = () => {
      const timestamp = Date.now();
      put((list) => [...list, { role: 'model', text: words, timestamp, ...(image ? { picture: true } : {}), ...(context ? { about: book.name } : {}) }]);
      // The answer never waits for the chart of the coin. It joins when it comes.
      chart?.then((found) => found && put((list) => list.map((one) => (one.timestamp === timestamp ? { ...one, chart: found } : one))));
    };
    try {
      await pause();
      await sendMessageStream(outgoing, (chunk) => {
        words += chunk;
        batch.current ??= setTimeout(() => { batch.current = null; setWriting(words); }, 30);
      }, 2, context);
      answered();
    } catch (error) {
      if (words) answered();
      else {
        // Nothing came back: the question returns to the box, ready to be sent again.
        put((list) => list.filter((one) => one !== mine));
        setInput((typed) => typed || question);
        setPicture(image);
      }
      setNotice({ text: error?.message || 'שגיאה בתקשורת עם ה-AI', retry: !words });
    } finally {
      clearTimeout(batch.current);
      batch.current = null;
      setWriting('');
      setBusy('');
      refresh();
    }
  };

  const ready = !loading && !busy;
  const send = () => {
    const question = input.trim();
    if (!ready || (!question && !picture)) return;
    const now = new Date();
    if (picture) {
      talk(question, { image: picture, now });
      return;
    }
    const previous = last.current?.bookId === book.id ? last.current.plan : null;
    const { way, plan, personal } = routeQuestion(question, { now, known, previous, talked: talked.current });
    if (way === 'check') showCheck(question);
    else if (way === 'data') answerFromTrades(question, plan, now);
    else talk(question, { personal, now });
  };

  /** 'pick' opens the files, a file is read, and null takes the picture away. */
  const attach = async (file) => {
    if (!file) {
      setPicture(null);
      return;
    }
    if (!isPremium) {
      setNotice({ text: 'ניתוח של צילום גרף פתוח למנויי Premium.', premium: true });
      return;
    }
    if (file === 'pick') {
      fileRef.current?.click();
      return;
    }
    if (!file.type.startsWith('image/') || file.size > MAX_PICTURE) {
      setNotice({ text: file.size > MAX_PICTURE ? 'התמונה גדולה מדי (עד 10MB)' : 'יש לבחור קובץ תמונה' });
      return;
    }
    try {
      setPicture(await fileToCompressedDataUrl(file));
      setNotice(null);
      inputRef.current?.focus();
    } catch (error) {
      setNotice({ text: error?.message || 'טעינת התמונה נכשלה' });
    }
  };

  // Lands in the box and is not sent: it can be edited, and a stray tap costs no question.
  const pick = (question) => {
    setInput(question);
    inputRef.current?.focus();
  };
  const copy = useCallback(async ({ text, timestamp }) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(timestamp);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch {
      setNotice({ text: 'ההעתקה נכשלה' });
    }
  }, []);

  const count = !usage.loading && usage.limit ? Math.max(0, usage.limit - usage.used) : null;
  const pictures = picture && usage.imageLimit > 0 ? Math.max(0, usage.imageLimit - usage.imageUsed) : null;
  const left = count === null ? null : {
    text: pictures === null ? `${count === 1 ? 'נשארה שאלה אחת' : `נשארו ${count}`} מתוך ${usage.limit}${count === 1 ? '' : ' שאלות'} היום` : `${pictures === 1 ? 'נשאר ניתוח גרף אחד' : `נשארו ${pictures} ניתוחי גרף`} היום`,
    few: (pictures ?? count) <= 3,
  };
  const today = dayText(new Date());
  const tool = 'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-30';

  return (
    <section
      aria-label="TradeAI"
      className={`relative flex flex-col overflow-hidden md:rounded-2xl md:border md:border-border-primary md:bg-bg-secondary ${heightClass}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) attach(e.dataTransfer.files[0]); }}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border-primary px-3 md:h-14 md:px-4">
        <AgentAvatar size="w-7 h-7" thinking={!!busy} />
        <h1 className="text-base font-bold text-text-primary">TradeAI</h1>
        {books.length > 1 ? (
          <SelectDropdown
            compact
            dim={false}
            value={book.id}
            onChange={onBook}
            options={books.map(({ id, name }) => ({ value: id, label: name }))}
            ariaLabel={`על איזה יומן לשאול: ${book.name}`}
            className="min-w-0 max-w-60"
            triggerClassName="h-9"
            menuMinWidth={224}
            disabled={!!busy}
          />
        ) : book.name && <span className="min-w-0 truncate text-xs text-text-muted"><bdi>{book.name}</bdi></span>}
        <span className="flex-1" />
        <button type="button" ref={historyBtn} onClick={() => setHistoryOpen(true)} disabled={!!busy} className={tool} aria-label="שיחות קודמות" title="שיחות קודמות" aria-expanded={historyOpen}>
          <History className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" onClick={() => switchTo(null, [])} disabled={!!busy || !messages.length} className={tool} aria-label="שיחה חדשה" title="שיחה חדשה">
          <SquarePen className="h-5 w-5" aria-hidden />
        </button>
      </header>

      {historyOpen && (
        <HistoryMenu
          anchor={historyBtn}
          onClose={closeHistory}
          title={history.items.length ? (
            <span className="flex items-center justify-between gap-2">
              <span>רק אתה רואה את השיחות שלך</span>
              <button type="button" onClick={() => { closeHistory(); setClearing(true); }} className="shrink-0 text-loss hover:underline cursor-pointer">מחק הכל</button>
            </span>
          ) : 'אין עדיין שיחות קודמות'}
        >
          {history.items.map(({ id, title, at }) => (
            <HistoryRow
              key={id}
              title={title}
              at={at}
              active={id === openId}
              onOpen={() => switchTo(id, history.open(id))}
              onDelete={() => { history.remove(id); if (id === openId) switchTo(null, []); }}
              deleteLabel="מחיקת השיחה"
            />
          ))}
        </HistoryMenu>
      )}
      <ConfirmDialog
        isOpen={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => { history.clear(); switchTo(null, []); }}
        title="למחוק את כל השיחות?"
        message="השיחות יימחקו מהמכשיר הזה, והשאלות על העסקאות גם מהחשבון שלך. העסקאות לא משתנות."
      />

      <div className="relative min-h-0 flex-1">
        <div
          ref={boxRef}
          aria-live="polite"
          className="relative h-full overflow-y-auto overscroll-contain px-3 py-3 md:px-5 md:py-5"
          onWheel={free}
          onTouchMove={free}
          onPointerDown={free}
          onKeyDown={free}
          onScroll={(e) => { const el = e.currentTarget; setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 160); }}
        >
          <div ref={contentRef} className={`mx-auto max-w-3xl ${messages.length ? 'space-y-5' : 'flex min-h-full'}`}>
            {!messages.length && <ChatWelcome onQuestion={pick} onCheck={() => showCheck(CHECK)} onPicture={() => attach('pick')} />}
            {messages.map((message, i) => (
              <ChatMessage
                key={`${message.timestamp ?? i}-${message.role}`}
                message={message}
                book={message.check ? books.find(({ id }) => id === message.book) || book : null}
                today={today}
                copied={!!copied && copied === message.timestamp}
                onCopy={copy}
              />
            ))}
            {busy && (writing
              ? <div className="text-[15px] leading-relaxed text-text-primary/90">{formatAIText(writing)}</div>
              : <Waiting text={WAITING[busy]} />)}
          </div>
        </div>
        {away && !busy && messages.length > 0 && (
          <button type="button" onClick={toEnd} aria-label="לסוף השיחה"
            className="absolute bottom-2 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-border-primary bg-bg-tertiary text-text-secondary shadow-lg hover:text-text-primary cursor-pointer">
            <ArrowDown className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <ChatComposer
        inputRef={inputRef}
        fileRef={fileRef}
        value={input}
        onChange={setInput}
        picture={picture}
        onPicture={attach}
        onSend={send}
        ready={ready}
        loading={loading}
        notice={notice && { ...notice, onRetry: notice.retry ? send : null }}
        left={left}
      />
    </section>
  );
}
