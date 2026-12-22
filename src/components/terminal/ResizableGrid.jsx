import { useMemo, useRef, useState } from 'react';
import {
  areaRects, layoutDividers, gridTemplateAreas, gridTemplate, trackOffset, resizeTracks, minFraction, defaultSizes,
} from '../../utils/terminalLayout';
import LayoutIcon from './LayoutIcon';
import { useMovePane } from './useMovePane';

// A split-screen grid with draggable dividers, driven by a terminalLayout
// definition (named grid areas + track fractions).
//   sizes      { cols, rows } fractions (controlled)
//   onChange   (next sizes) — called when a drag ends / a key moves a divider /
//              a divider is double-clicked (reset). The live drag stays local so
//              the parent (and localStorage) only see the final value.
//   maximized  pane index shown alone, the others hidden (not unmounted, so
//              their iframes keep their state) — or null
//   renderPane (index) → the pane's content
//   planMove   (from, to) → what moving a pane does, and
//   onMove     (plan) — a pane was moved. See useMovePane. Without onMove the
//              panes stay put.
//   paneKey    (index) → a key that goes with the content when panes move, so
//              it is moved and not built again
//   handles    show a handle on every divider, not only under the pointer
// Dividers: pointer drag (with a transparent shield over the panes so the
// iframes don't swallow the pointer), arrow keys (Shift = bigger step),
// Home/End, Enter or double-click resets the axis. The grid is laid out LTR.

const KEY_STEP = 0.02;
const KEY_STEP_BIG = 0.1;

// Where a dragged pane can be put to get a whole side of the grid.
const SIDES = [
  ['left', 'left-3 top-1/2 -translate-y-1/2'], ['right', 'right-3 top-1/2 -translate-y-1/2'],
  ['top', 'top-3 left-1/2 -translate-x-1/2'], ['bottom', 'bottom-3 left-1/2 -translate-x-1/2'],
];

export default function ResizableGrid({
  layout: chosen, sizes, onChange, maximized = null, renderPane, planMove, onMove, paneKey = (index) => index, handles = false, gap = 6, minPanePx = 160, className = '',
}) {
  const ref = useRef(null);
  const dragRef = useRef(null);
  const frameRef = useRef(0);
  const [live, setLive] = useState(null); // { axis, index, cols?, rows? } while dragging
  const isMax = maximized != null && maximized < areaRects(chosen).length;
  const { held, handlers } = useMovePane({ grid: ref, layout: chosen, planMove, onMove, off: !onMove || isMax });

  // While a pane is dragged the grid is already as it will be when it is let go.
  const layout = held?.plan?.layout || chosen;
  const rects = useMemo(() => areaRects(layout), [layout]);
  const dividers = useMemo(() => layoutDividers(layout), [layout]);
  // Always in the order of their keys: a pane that moves in the document loses the focus.
  const panes = rects.map((r) => ({ index: held?.plan ? held.plan.order[r.index] : r.index, area: r.area }))
    .sort((a, b) => (paneKey(a.index) < paneKey(b.index) ? -1 : 1));

  const cur = held?.plan?.sizes || (live ? { cols: live.cols || sizes.cols, rows: live.rows || sizes.rows } : sizes);
  const nCols = cur.cols.length;
  const nRows = cur.rows.length;

  const measure = (axis) => {
    const rect = ref.current?.getBoundingClientRect();
    const n = axis === 'x' ? nCols : nRows;
    const total = rect ? (axis === 'x' ? rect.width : rect.height) - (n - 1) * gap : 0;
    return { total, min: minFraction(minPanePx, total, n) };
  };
  const tracksKey = (axis) => (axis === 'x' ? 'cols' : 'rows');

  const onPointerDown = (e, d) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const { total, min } = measure(d.axis);
    if (!(total > 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
    dragRef.current = {
      axis: d.axis, index: d.index, total, min,
      start: d.axis === 'x' ? e.clientX : e.clientY,
      startSizes: sizes[tracksKey(d.axis)],
      next: null,
    };
    setLive({ axis: d.axis, index: d.index });
  };

  const onPointerMove = (e) => {
    const s = dragRef.current;
    if (!s) return;
    const pos = s.axis === 'x' ? e.clientX : e.clientY;
    s.next = resizeTracks(s.startSizes, s.index, (pos - s.start) / s.total, s.min);
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      const d = dragRef.current;
      if (d?.next) setLive({ axis: d.axis, index: d.index, [tracksKey(d.axis)]: d.next });
    });
  };

  const endDrag = () => {
    const s = dragRef.current;
    if (!s) return;
    dragRef.current = null;
    if (frameRef.current) { cancelAnimationFrame(frameRef.current); frameRef.current = 0; }
    setLive(null);
    if (s.next) onChange?.({ ...sizes, [tracksKey(s.axis)]: s.next });
  };

  const reset = (axis) => {
    const k = tracksKey(axis);
    onChange?.({ ...sizes, [k]: defaultSizes(layout)[k] });
  };

  const onKeyDown = (e, d) => {
    const k = tracksKey(d.axis);
    const back = d.axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const fwd = d.axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    const { min } = measure(d.axis);
    let delta = null;
    if (e.key === back) delta = -(e.shiftKey ? KEY_STEP_BIG : KEY_STEP);
    else if (e.key === fwd) delta = e.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    else if (e.key === 'Home') delta = -1;
    else if (e.key === 'End') delta = 1;
    else if (e.key === 'Enter') { e.preventDefault(); reset(d.axis); return; }
    if (delta == null) return;
    e.preventDefault();
    const next = resizeTracks(sizes[k], d.index, delta, min);
    if (next !== sizes[k]) onChange?.({ ...sizes, [k]: next });
  };

  // Where a boundary sits, as CSS: the fraction of the track space (container
  // minus the gaps) plus the gaps before it, centred in its gap.
  const along = (tracks, n, i) => `calc(${trackOffset(tracks, i).toFixed(5)} * (100% - ${(n - 1) * gap}px) + ${i * gap + gap / 2}px)`;
  const spanStart = (tracks, n, start) => (start === 0 ? '0px' : `calc(${trackOffset(tracks, start - 1).toFixed(5)} * (100% - ${(n - 1) * gap}px) + ${start * gap}px)`);
  const spanEnd = (tracks, n, end) => (end === n ? '0px' : `calc(${(1 - trackOffset(tracks, end - 1)).toFixed(5)} * (100% - ${(n - 1) * gap}px) + ${(n - end) * gap}px)`);

  const gridStyle = isMax
    ? { gridTemplateColumns: '1fr', gridTemplateRows: '1fr', gap }
    : {
      gridTemplateAreas: gridTemplateAreas(layout),
      gridTemplateColumns: gridTemplate(cur.cols),
      gridTemplateRows: gridTemplate(cur.rows),
      gap,
    };

  return (
    <div
      ref={ref}
      dir="ltr"
      className={`relative grid min-h-0 min-w-0 ${className}`}
      style={gridStyle}
      {...handlers}
    >
      {panes.map(({ index, area }) => {
        const hidden = isMax && maximized !== index;
        return (
          <div
            key={paneKey(index)}
            data-pane={index}
            className="relative min-w-0 min-h-0"
            style={{ gridArea: isMax ? '1 / 1 / 2 / 2' : area, display: hidden ? 'none' : undefined }}
          >
            {renderPane(index)}
            {held?.from === index && <div aria-hidden data-testid="pane-held" className="absolute inset-0 z-10 rounded-xl border-2 border-accent-primary bg-accent-primary/15 pointer-events-none" />}
          </div>
        );
      })}

      {/* Shield over the iframes while dragging (they'd eat pointermove). */}
      {(live || held) && (
        <div aria-hidden className="absolute inset-0 z-20" style={{ cursor: held ? 'grabbing' : live.axis === 'x' ? 'col-resize' : 'row-resize' }} />
      )}
      {held && SIDES.map(([side, at]) => {
        const plan = planMove(held.from, side);
        return plan && (
          <div key={side} data-side={side} aria-hidden className={`absolute z-40 w-14 h-12 grid place-items-center rounded-xl border shadow-xl pointer-events-none ${at} ${held.to === side ? 'bg-accent-primary border-accent-primary text-white' : 'bg-bg-overlay border-border-hover text-text-secondary'}`}>
            <LayoutIcon layout={plan.layout} filled={plan.order.indexOf(held.from)} className="w-7 h-6" />
          </div>
        );
      })}

      {!isMax && dividers.map((d) => {
        const x = d.axis === 'x';
        const tracks = x ? cur.cols : cur.rows;
        const n = x ? nCols : nRows;
        const cross = x ? cur.rows : cur.cols;
        const nCross = x ? nRows : nCols;
        const active = live && live.axis === d.axis && live.index === d.index;
        const pos = along(tracks, n, d.index);
        const style = x
          ? { left: pos, top: spanStart(cross, nCross, d.start), bottom: spanEnd(cross, nCross, d.end), width: 12, transform: 'translateX(-50%)', cursor: 'col-resize' }
          : { top: pos, left: spanStart(cross, nCross, d.start), right: spanEnd(cross, nCross, d.end), height: 12, transform: 'translateY(-50%)', cursor: 'row-resize' };
        return (
          <div
            key={`${d.axis}${d.index}-${d.start}`}
            role="separator"
            tabIndex={0}
            aria-orientation={x ? 'vertical' : 'horizontal'}
            aria-label={x ? 'שינוי רוחב הגרפים' : 'שינוי גובה הגרפים'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(trackOffset(tracks, d.index) * 100)}
            title="גרירה לשינוי גודל · לחיצה כפולה לאיפוס"
            onPointerDown={(e) => onPointerDown(e, d)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onDoubleClick={() => reset(d.axis)}
            onKeyDown={(e) => onKeyDown(e, d)}
            className="group absolute z-30 touch-none select-none outline-none"
            style={style}
          >
            <span
              aria-hidden
              className={`absolute rounded-full transition-colors ${
                active ? 'bg-accent-primary' : 'bg-transparent group-hover:bg-accent-primary/60 group-focus-visible:bg-accent-primary'
              } ${x ? 'inset-y-0 left-1/2 w-[2px] -translate-x-1/2' : 'inset-x-0 top-1/2 h-[2px] -translate-y-1/2'}`}
            />
            {handles && <span aria-hidden className={`absolute inset-0 m-auto rounded-full transition-colors ${active ? 'bg-accent-primary' : 'bg-border-hover group-hover:bg-accent-primary'} ${x ? 'w-1 h-10' : 'h-1 w-10'}`} />}
          </div>
        );
      })}
    </div>
  );
}
