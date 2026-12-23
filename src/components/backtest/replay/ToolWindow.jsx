import { useEffect, useRef, useState } from 'react';
import { PanelBar } from './fields';

/** How far a window can go to each side from where it opened, and still be over the charts. */
function roomOf({ offsetParent: charts, offsetLeft, offsetTop, offsetWidth, offsetHeight }) {
  return { left: -offsetLeft, right: charts.clientWidth - offsetLeft - offsetWidth, top: -offsetTop, bottom: charts.clientHeight - offsetTop - offsetHeight };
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
    const sizes = new ResizeObserver(() => {
      if (!el.offsetParent) return; // the whole page is hidden, on the way to another one
      const room = roomOf(el);
      setMoved((at) => {
        const next = within(room, at.x, at.y);
        return next.x === at.x && next.y === at.y ? at : next;
      });
    });
    sizes.observe(el);
    sizes.observe(el.offsetParent);
    return () => sizes.disconnect();
  }, []);

  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pull.current = { x: e.clientX - moved.x, y: e.clientY - moved.y, room: roomOf(frame.current) };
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
