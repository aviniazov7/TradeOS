import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ImagePlus, X } from 'lucide-react';

const MAX_HEIGHT = 128;
/** The longest question that the server reads. */
const QUESTION_MAX = 2000;

/** The question, a picture beside it, and what stands in the way of sending it. */
export default function ChatComposer({ inputRef, fileRef, value, onChange, picture, onPicture, onSend, ready, loading, notice, left }) {
  const own = useRef(null);
  const box = inputRef || own;
  const whole = useRef(null);

  // On a phone the accessibility button is in the same corner as "send". It sits right above
  // this box, however tall the box is (html[data-chat-box] in index.css).
  useLayoutEffect(() => {
    const html = document.documentElement;
    const tell = () => html.style.setProperty('--chat-box', `${whole.current.offsetHeight}px`);
    html.dataset.chatBox = '';
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(whole.current);
    return () => {
      watch.disconnect();
      delete html.dataset.chatBox;
      html.style.removeProperty('--chat-box');
    };
  }, []);

  // The box grows with the question, up to a few lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [box, value]);

  const canSend = ready && (value.trim() || picture);
  return (
    <div ref={whole} className="shrink-0 px-3 pb-1 pt-2 md:px-4 md:pb-3">
      <div className="mx-auto max-w-3xl">
        {notice && (
          <div role="alert" className={`mb-2 rounded-xl border px-3 py-2 text-[13px] ${
            notice.premium ? 'border-accent-primary/30 bg-accent-primary/10 text-text-primary' : 'border-loss/25 bg-loss/10 text-loss'}`}>
            {notice.text}
            {notice.premium && <Link to="/premium" className="ms-2 whitespace-nowrap font-semibold text-accent-primary underline">לשדרוג Premium</Link>}
            {notice.onRetry && <button type="button" onClick={notice.onRetry} className="ms-2 whitespace-nowrap font-semibold underline cursor-pointer">נסה שוב</button>}
          </div>
        )}
        <div className="rounded-3xl border border-border-primary bg-bg-tertiary p-1.5 transition-colors focus-within:border-accent-primary/60">
          {picture && (
            <div className="relative m-1.5 inline-block">
              <img src={picture} alt="הגרף שיישלח" className="h-20 w-auto rounded-xl border border-border-primary" />
              <button type="button" onClick={() => onPicture(null)} aria-label="הסרת הצילום"
                className="absolute -left-2 -top-2 grid h-6 w-6 place-items-center rounded-full border border-border-primary bg-bg-secondary text-text-secondary hover:text-text-primary cursor-pointer">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          )}
          <div className="flex items-end gap-1">
            <button type="button" onClick={() => onPicture('pick')} aria-label="צירוף צילום גרף" title="צירוף צילום גרף"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary cursor-pointer">
              <ImagePlus className="h-5 w-5" aria-hidden />
            </button>
            <textarea
              ref={box}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                onSend();
              }}
              onPaste={(e) => {
                const file = [...(e.clipboardData?.files || [])].find((one) => one.type.startsWith('image/'));
                if (!file) return;
                e.preventDefault();
                onPicture(file);
              }}
              placeholder={loading ? 'טוען את העסקאות שלך…' : picture ? 'מה תרצה לדעת על הגרף?' : 'שאל על המסחר שלך…'}
              aria-label="שאלה"
              maxLength={QUESTION_MAX}
              rows={1}
              className="min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-base text-text-primary outline-none placeholder:text-text-muted lg:text-[15px]"
            />
            <button type="button" onClick={onSend} disabled={!canSend} aria-label="שליחה"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-muted text-white transition-colors hover:bg-accent-primary disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer">
              <ArrowUp className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { const [file] = e.target.files; e.target.value = ''; if (file) onPicture(file); }} />
        {/* A phone shows the count only when it matters. */}
        {left && (
          <p className={`mt-1.5 text-center text-[11px] ${left.few ? 'font-semibold text-loss' : 'text-text-muted max-md:hidden'}`}>{left.text}</p>
        )}
      </div>
    </div>
  );
}
