import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCloseOnEscape } from '../../../hooks/useCloseOnEscape';
import { UI_TOUR_SHADE, isTourTargetVisible, tourCardPosition, tourTargetRect } from '../../../utils/uiTour';
import Spotlight from '../../shared/Spotlight';
import { guideSteps } from './guideSteps';

const EDGE = 4;
const CARD = 200; // px, until the card is measured
const partOf = (id) => document.querySelector(`[data-guide="${id}"]`);

/** The part of the simulator under a point of the dark layer. */
function partAt(layer, x, y) {
  const el = document.elementsFromPoint(x, y).find((e) => !layer.contains(e));
  return el?.closest('[data-guide]') || null;
}

/** Where a part is, as much of it as is on the screen. */
function rectOf(el) {
  const rect = tourTargetRect(el);
  if (!rect) return null;
  const top = Math.max(EDGE, rect.top);
  const left = Math.max(EDGE, rect.left);
  const bottom = Math.min(window.innerHeight - EDGE, rect.bottom);
  return { top, left, bottom, height: bottom - top, width: Math.min(window.innerWidth - EDGE, rect.left + rect.width) - left };
}

/**
 * The guide of the simulator: a light goes over the screen, part by part, and
 * says what each one does. A click on any part goes straight to it.
 * @param news    the news of the day are in the panel
 * @param onTab   (tab) open a tab of the panel, for a step that is in it
 */
export default function ReplayGuide({ many, wide, news, onTab, onClose }) {
  const [steps] = useState(() => guideSteps({ many, touch: !wide, news }).filter(({ id, tab }) => tab || isTourTargetVisible(partOf(id))));
  const [index, setIndex] = useState(0);
  const [frame, setFrame] = useState(null);
  const [hover, setHover] = useState(null); // the part under the mouse: { id, rect }
  const card = useRef(null);
  const layer = useRef(null);
  const { id } = steps[index];

  const go = (to) => {
    if (to < 0 || to >= steps.length) return;
    setHover(null);
    if (steps[to].tab) onTab(steps[to].tab);
    setIndex(to);
  };

  useLayoutEffect(() => {
    const part = partOf(id);
    // A phone shows one part at a time: near the top, with the card under it.
    part?.scrollIntoView?.({ block: wide ? 'nearest' : 'start' });
    const measure = () => {
      const rect = rectOf(part);
      setFrame({
        rect,
        card: tourCardPosition(rect, { width: window.innerWidth, height: window.innerHeight }, card.current?.offsetHeight || CARD),
        shade: document.documentElement.classList.contains('light') ? UI_TOUR_SHADE.light : UI_TOUR_SHADE.dark,
      });
    };
    measure();
    // The card has its real height once it is on the screen, and a tab may still be filling up.
    const sizes = new ResizeObserver(measure);
    for (const el of [part, card.current]) if (el) sizes.observe(el);
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', measure, true);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', measure, true);
    };
  }, [id, wide]);

  // The focus stays in the card, on "next" to begin with, and goes back to the
  // question mark at the end.
  const shown = Boolean(frame);
  useEffect(() => {
    if (shown && !card.current.contains(document.activeElement)) card.current.querySelector('[data-next]').focus({ preventScroll: true });
  }, [shown, index]);
  useEffect(() => {
    const from = document.activeElement;
    return () => from?.focus?.({ preventScroll: true });
  }, []);
  useCloseOnEscape(true, onClose);

  const onKeyDown = (e) => {
    // "Next" is to the left, the way Hebrew is read.
    if (e.key === 'ArrowLeft') go(index + 1);
    else if (e.key === 'ArrowRight') go(index - 1);
    else if (e.key === 'Tab') {
      const buttons = [...card.current.querySelectorAll('button')];
      buttons[(buttons.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    } else return;
    e.preventDefault();
  };
  const onPart = (e) => (card.current.contains(e.target) ? null : partAt(layer.current, e.clientX, e.clientY));
  const onPointerMove = (e) => {
    const part = e.pointerType === 'mouse' ? onPart(e) : null;
    const over = part?.dataset.guide;
    if (over !== hover?.id) setHover(over && over !== id ? { id: over, rect: rectOf(part) } : null);
  };
  const onClick = (e) => {
    const part = onPart(e);
    if (part) go(steps.findIndex((s) => s.id === part.dataset.guide));
  };

  if (!frame) return null;
  return createPortal(
    // It can hold the focus, so the keys go on working after a click outside the card.
    <div ref={layer} tabIndex={-1} onKeyDown={onKeyDown} className="outline-none">
      <Spotlight
        id="replay-guide" glide frame={frame} cardRef={card} steps={steps} index={index} onIndex={go} onClose={onClose}
        onPointerMove={onPointerMove} onClick={onClick} style={{ cursor: hover ? 'pointer' : 'default' }}
      >
        {hover?.rect && <div aria-hidden data-testid="replay-guide-hover" className="absolute rounded-2xl border-2 border-dashed border-white/60 bg-white/10 pointer-events-none" style={{ top: hover.rect.top, left: hover.rect.left, width: hover.rect.width, height: hover.rect.height }} />}
      </Spotlight>
    </div>,
    document.body,
  );
}
