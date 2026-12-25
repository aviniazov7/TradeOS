import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useCloseOnEscape } from '../../../hooks/useCloseOnEscape';
import { isOut, spanText } from '../../../utils/econNews';
import { NewsDetails, NewsToggle } from '../TradeNews';
import { useStableCallbacks } from './useStableCallbacks';

const WIDTH = 288;
const EDGE = 8; // px from the sides of the screen, and from the mark

/**
 * What a news mark on the chart is about, right above it.
 * @param card  see useNewsCard
 * @param trade { has(event), toggle(event), full } when there is a trade to add them to
 */
export default function NewsCard({ card, clock, trade, onHold, onLeave, onClose }) {
  const box = useRef(null);
  const { x, top, bottom, pressed, events } = card;
  const on = useStableCallbacks({ close: onClose });
  useCloseOnEscape(true, onClose);

  // The mark moves with the chart, so the card does not outlive a drag, a zoom or a scroll.
  useEffect(() => {
    const outside = (e) => { if (!box.current?.contains(e.target)) on.close(); };
    const press = (e) => { if (Math.abs(e.clientX - x) > 40 || e.clientY < top - EDGE || e.clientY > bottom + EDGE) outside(e); };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', on.close);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('wheel', outside, { capture: true });
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', on.close);
    };
  }, [on, x, top, bottom]);

  const { innerWidth, innerHeight } = window;
  const width = Math.min(WIDTH, innerWidth - 2 * EDGE);
  const [above, below] = [top - 2 * EDGE, innerHeight - bottom - 2 * EDGE];
  const up = above >= 280 || above >= below;
  return createPortal(
    <div
      ref={box} role="group" aria-label="חדשות כלכליות" data-testid="news-card"
      onPointerEnter={onHold} onPointerLeave={onLeave}
      className="fixed z-[46] overflow-y-auto overscroll-contain rounded-xl border border-border-hover bg-bg-overlay shadow-xl divide-y divide-border-primary animate-[coach-in_0.16s_ease-out]"
      style={{
        width, left: Math.max(EDGE, Math.min(innerWidth - width - EDGE, x - width / 2)), maxHeight: up ? above : below,
        ...(up ? { bottom: innerHeight - top + EDGE } : { top: bottom + EDGE }),
      }}
    >
      {events.map((event, i) => {
        const out = isOut(event, clock);
        const close = pressed && i === 0 && (
          <button type="button" onClick={onClose} aria-label="סגירה" className="shrink-0 w-7 h-7 -my-1 -ml-1.5 grid place-items-center rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        );
        return (
          <div key={event.id} className="p-3">
            <NewsDetails event={event} out={out} corner={close} note={out ? null : `יוצא בעוד ${spanText(event.at - clock)}`}>
              {trade && <NewsToggle event={event} trade={trade} className="w-full !h-8" />}
            </NewsDetails>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
