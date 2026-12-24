import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { m } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import AgentAvatar from '../shared/AgentAvatar';

// What the two chats of TradeAI share: the agent's mark beside its messages, the dots while
// it thinks, and the list that opens under "היסטוריה".

// The assistant's avatar beside its messages: still on past answers, and
// looking around while it thinks or writes the current one.
export function BotMark({ thinking = false }) {
  return <AgentAvatar size="w-8 h-8" thinking={thinking} still={!thinking} />;
}

export function TypingIndicator() {
  return (
    <div className="flex items-start gap-2.5 flex-row-reverse">
      <BotMark thinking />
      <div className="bg-bg-tertiary rounded-2xl rounded-tl-md px-4 py-3">
        <div className="flex items-center gap-1">
          {[0, 1, 2].map((i) => (
            <m.div
              key={i}
              animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
              transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }}
              className="w-1.5 h-1.5 rounded-full bg-accent-primary"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// The history list, open under its button (`anchor`). We render it in a portal
// at document.body so no parent stacking context, transform, or overflow can
// ever hide it or leak content through it, and place it again on every resize
// and scroll.
export function HistoryMenu({ anchor, title, onClose, children }) {
  const [position, setPosition] = useState(null); // { top, left, width }
  useEffect(() => {
    const place = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const W = 288; // w-72
      setPosition({
        top: r.bottom + 8,
        left: Math.max(8, Math.min(window.innerWidth - W - 8, r.left)),
        width: W,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!position) return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-[9998] bg-black/50" onClick={onClose} />
      <div
        className="fixed z-[9999] border border-border-primary rounded-xl shadow-2xl overflow-hidden"
        style={{ top: position.top, left: position.left, width: position.width, backgroundColor: 'var(--color-bg-overlay)' }}
      >
        <div className="px-3 py-2 text-xs text-text-secondary border-b border-border-primary/50">{title}</div>
        <div className="max-h-80 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </>,
    document.body,
  );
}

export function HistoryRow({ title, at, active = false, onOpen, onDelete, deleteLabel }) {
  return (
    <div className={`group flex items-center gap-2 pe-3 hover:bg-bg-tertiary transition-colors ${active ? 'bg-accent-primary/10' : ''}`}>
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 ps-3 py-2.5 text-right cursor-pointer">
        <span className="block text-sm text-text-primary truncate">{title}</span>
        <span className="block text-[11px] text-text-secondary">
          {new Date(at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
        </span>
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="p-1.5 rounded-lg text-text-muted hover:text-loss sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
        title={deleteLabel}
        aria-label={deleteLabel}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
