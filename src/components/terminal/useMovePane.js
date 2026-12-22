import { useRef, useState } from 'react';
import { useCloseOnEscape } from '../../hooks/useCloseOnEscape';
import { paneBeside } from '../../utils/terminalLayout';

const MOVE_FROM_PX = 6; // a shorter pull on a grip is a click
const SIDE = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'top', ArrowDown: 'bottom' };

const paneOf = (grip) => Number(grip.closest('[data-pane]').dataset.pane);
/** How far a point is from a box. 0 inside it. */
const distance = (box, x, y) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

/**
 * Moving a pane of ResizableGrid to another place: by what carries `data-grip`
 * in it, with a pointer or, when it has the focus, with the arrow keys. The
 * grid shows the plan while the pane is held, so letting go changes nothing on
 * screen. Escape puts everything back.
 *
 * @param grid     ref of the grid. Its panes carry `data-pane`, and the places on its sides `data-side`
 * @param planMove (from, to) the layout after the move, or null when it changes nothing. See movePane
 * @param onMove   (plan) the pane was let go
 * @returns { held: { from, to, plan } while a pane is dragged, handlers for the grid }
 */
export function useMovePane({ grid, layout, planMove, onMove, off }) {
  const pull = useRef(null); // { from, to, x, y, places, plan } from the press on a grip
  const [held, setHeld] = useState(null);

  const onPointerDown = (e) => {
    const grip = !off && e.button === 0 && e.target.closest('[data-grip]');
    if (!grip) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
    // The places as they are now. The panes move under the pointer, and what is
    // there by then must not decide where they go.
    const places = [];
    grid.current.querySelectorAll('[data-pane]').forEach((el) => { places[el.dataset.pane] = el.getBoundingClientRect(); });
    pull.current = { from: paneOf(grip), x: e.clientX, y: e.clientY, places };
  };

  const onPointerMove = ({ clientX: x, clientY: y }) => {
    const s = pull.current;
    if (!s || (s.to === undefined && Math.hypot(x - s.x, y - s.y) < MOVE_FROM_PX)) return;
    const side = [...grid.current.querySelectorAll('[data-side]')].find((el) => distance(el.getBoundingClientRect(), x, y) === 0)?.dataset.side;
    // Past the edge of the grid it is still the pane nearest to the pointer.
    const far = s.places.map((box) => distance(box, x, y));
    const to = side || far.indexOf(Math.min(...far));
    if (to === s.to) return;
    s.to = to;
    s.plan = planMove(s.from, to);
    setHeld({ from: s.from, to, plan: s.plan });
  };

  const end = (e) => {
    const s = pull.current;
    if (!s) return;
    pull.current = null;
    setHeld(null);
    if (e.type === 'pointerup' && s.plan) onMove(s.plan);
  };

  const onKeyDown = (e) => {
    const side = SIDE[e.key];
    const grip = !off && side && e.target.closest('[data-grip]');
    if (!grip) return;
    e.preventDefault();
    const from = paneOf(grip);
    const beside = paneBeside(layout, from, side);
    const plan = planMove(from, beside < 0 ? side : beside);
    if (plan) onMove(plan);
  };

  // While a pane is held, Escape only means "never mind".
  useCloseOnEscape(Boolean(held), () => {
    pull.current = null;
    setHeld(null);
  });

  return { held, handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end, onKeyDown } };
}
