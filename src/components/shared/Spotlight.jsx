import { ChevronLeft, ChevronRight } from 'lucide-react';

const GLIDE = 'top 0.3s ease, left 0.3s ease, width 0.3s ease, height 0.3s ease';

/**
 * One stop of a tour: the page goes dark around a part of it, and a card says
 * what the part is for.
 * @param frame   { rect, card, shade } the part, where the card goes (tourCardPosition) and the dark color
 * @param steps   [{ id, title, body, note }], of which `index` is shown
 * @param glide   the light moves from part to part instead of jumping
 * @param overlay the rest goes on the dark layer that covers the page
 */
export default function Spotlight({ id, frame, cardRef, steps, index, onIndex, onClose, glide = false, children, ...overlay }) {
  const { title, body, note } = steps[index];
  const last = index >= steps.length - 1;
  const transition = glide ? GLIDE : undefined;
  return (
    <div className="fixed inset-0 z-[120]" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} dir="rtl" data-testid={id} {...overlay}>
      {frame.rect && (
        <div
          className="absolute z-0 rounded-2xl border-2 border-accent-primary pointer-events-none"
          data-testid={`${id}-ring`}
          style={{
            top: frame.rect.top,
            left: frame.rect.left,
            width: frame.rect.width,
            height: frame.rect.height,
            boxShadow: `0 0 0 9999px ${frame.shade}`,
            transition,
          }}
        />
      )}
      {children}
      <div
        ref={cardRef}
        data-testid={`${id}-card`}
        className="absolute z-10 rounded-2xl border border-border-primary p-4 text-text-primary"
        style={{
          top: frame.card.top,
          left: frame.card.left,
          width: frame.card.width,
          background: 'var(--modal-header-solid)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
          transition,
        }}
      >
        <div className="flex items-center gap-2 mb-2">
          <div className="flex-1 flex gap-1" aria-hidden="true">
            {steps.map((item, i) => (
              <span key={item.id} className={`h-1 flex-1 rounded-full ${i <= index ? 'bg-accent-primary' : 'bg-bg-tertiary'}`} />
            ))}
          </div>
          <span className="text-[11px] text-text-muted num-mono" dir="ltr">{index + 1}/{steps.length}</span>
        </div>
        <div aria-live="polite">
          <h2 id={`${id}-title`} className="text-base font-bold">{title}</h2>
          <p className="text-sm text-text-secondary leading-relaxed mt-1">{body}</p>
          {note && <p className="text-xs text-text-muted leading-relaxed mt-1.5">{note}</p>}
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="h-10 px-2 text-sm text-text-muted hover:text-text-primary cursor-pointer">
            דלג
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => onIndex(index - 1)}
                aria-label="הקודם"
                className="w-10 h-10 grid place-items-center rounded-xl border border-border-primary text-text-secondary hover:text-text-primary hover:bg-bg-tertiary cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              data-next
              onClick={() => (last ? onClose() : onIndex(index + 1))}
              className="h-10 inline-flex items-center gap-1 px-4 rounded-xl bg-accent-muted hover:bg-accent-primary text-white text-sm font-bold cursor-pointer"
            >
              {last ? 'סיום' : 'הבא'}
              {!last && <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
