import { useRef } from 'react';
import { PANE_SIZES, paneShare } from '../../../utils/replayPrefs';

const GAP = 8;
const STEP = 0.02;
const KEYS = { x: { ArrowLeft: -STEP, ArrowRight: STEP }, y: { ArrowUp: -STEP, ArrowDown: STEP } };
const NAME = { x: 'גבול בין הגרפים, רוחב', y: 'גבול בין הגרפים, גובה' };
const part = (axis) => `calc((100% - ${GAP}px) * var(--${axis}))`;
const tracks = (axis, axes) => `${axes.includes(axis) ? `${part(axis)} ` : ''}minmax(0, 1fr)`;
// Where each border sits. With three charts the second one only cuts the right side.
const PLACE = {
  x: { left: part('x'), top: 0, bottom: 0, width: GAP },
  y: { left: 0, right: 0, top: part('y'), height: GAP },
};

/**
 * One to four charts, with borders the user drags to resize them.
 * @param sizes   { x, y }: the share of the left charts and of the top ones. Missing for one chart.
 * @param onSizes called once, when a border is let go
 */
export default function PaneGrid({ count, sizes, onSizes, children }) {
  const grid = useRef(null);
  const axes = Object.keys(PANE_SIZES[count] || {});
  const set = (axis, share) => onSizes({ ...sizes, [axis]: paneShare(share) });

  // Only a CSS variable changes during a drag, so nothing renders until it ends.
  const drag = (axis) => (e) => {
    if (e.button) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const box = grid.current.getBoundingClientRect();
    let share = null;
    const move = (ev) => {
      share = paneShare(axis === 'x' ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height);
      grid.current.style.setProperty(`--${axis}`, share);
    };
    const end = (ev) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      if (share === null) return;
      if (ev.type === 'pointerup') set(axis, share);
      else grid.current.style.setProperty(`--${axis}`, sizes[axis]);
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };
  const press = (axis) => (e) => {
    const by = KEYS[axis][e.key];
    if (!by) return;
    e.preventDefault(); // also keeps the arrows from moving the simulation
    set(axis, sizes[axis] + by);
  };

  return (
    <div
      ref={grid}
      dir="ltr"
      className="relative grid flex-1 min-h-0"
      style={{
        gap: GAP,
        '--x': sizes?.x,
        '--y': sizes?.y,
        gridTemplateColumns: tracks('x', axes),
        gridTemplateRows: tracks('y', axes),
      }}
    >
      {children}
      {axes.map((axis) => (
        <div
          key={axis}
          role="separator"
          tabIndex={0}
          aria-label={NAME[axis]}
          aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
          aria-valuenow={Math.round(sizes[axis] * 100)}
          aria-valuemin={Math.round(paneShare(0) * 100)}
          aria-valuemax={Math.round(paneShare(1) * 100)}
          title="גרירה משנה את הגודל, לחיצה כפולה מחזירה"
          onPointerDown={drag(axis)}
          onDoubleClick={() => set(axis, PANE_SIZES[count][axis])}
          onKeyDown={press(axis)}
          style={{ ...PLACE[axis], ...(axis === 'y' && count === 3 ? { left: `calc(${part('x')} + ${GAP}px)` } : {}) }}
          className={`group absolute z-10 grid place-items-center touch-none outline-none ${axis === 'x' ? 'cursor-col-resize' : 'cursor-row-resize'}`}
        >
          <span className={`rounded-full bg-border-hover group-hover:bg-accent-primary group-focus-visible:bg-accent-primary group-active:bg-accent-primary transition-colors ${axis === 'x' ? 'w-1 h-10' : 'h-1 w-10'}`} />
        </div>
      ))}
    </div>
  );
}
