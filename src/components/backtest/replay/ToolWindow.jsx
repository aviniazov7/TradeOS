import { useEffect, useRef, useState } from 'react';
import { PanelBar } from './fields';

/** How far a window can be moved to each side and still be over the charts. `at` is how far it is now. */
function roomOf(el, at) {
  const box = el.getBoundingClientRect();
  const around = el.offsetParent.getBoundingClientRect();
  return { left: around.left - box.left + at.x, right: around.right - box.right + at.x, top: around.top - box.top + at.y, bottom: around.bottom - box.bottom + at.y };
}
const within = (room, x, y) => ({ x: Math.max(room.left, Math.min(room.right, x)), y: Math.max(room.top, Math.min(room.bottom, y)) });

/**
 * A small window over the charts: they stay in sight, and go on working, while
 * something about them is being changed. Its title bar moves it out of the way.
 */
export default function ToolWindow({ title, onClose, children }) {
  const frame = useRef(null);
  const pull = useRef(null); // { x, y, room } from the press on the title
  const [moved, setMoved] = useState({ x: 0, y: 0 });

  // A panel that opens beside the charts leaves them less room, and a list in
  // the window can grow. Neither may push it, or the button that closes it, out of sight.
  useEffect(() => {
    const el = frame.current;
    const sizes = new ResizeObserver(() => setMoved((at) => {
      const next = within(roomOf(el, at), at.x, at.y);
      return next.x === at.x && next.y === at.y ? at : next;
    }));
    sizes.observe(el);
    sizes.observe(el.offsetParent);
    return () => sizes.disconnect();
  }, []);

  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pull.current = { x: e.clientX - moved.x, y: e.clientY - moved.y, room: roomOf(frame.current, moved) };
  };
  const onPointerMove = (e) => {
    if (!pull.current) return;
    const { x, y, room } = pull.current;
    setMoved(within(room, e.clientX - x, e.clientY - y));
  };
  const drop = () => { pull.current = null; };

  return (
    <section
      ref={frame} dir="rtl" aria-label={title} data-testid="tool-window" style={{ transform: `translate(${moved.x}px, ${moved.y}px)` }}
      // The overlay color is a little see-through, and here there are numbers behind it.
      className="absolute z-20 top-2 right-2 w-80 max-h-[calc(100%-1rem)] flex flex-col rounded-xl border border-border-hover bg-bg-primary bg-linear-to-b from-bg-overlay to-bg-overlay shadow-2xl"
    >
      <PanelBar title={title} onClose={onClose} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={drop} onPointerCancel={drop} className="cursor-move select-none touch-none" />
      <div className="min-h-0 overflow-y-auto p-4">{children}</div>
    </section>
  );
}
