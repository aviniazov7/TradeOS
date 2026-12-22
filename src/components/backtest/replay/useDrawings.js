import { useEffect, useMemo, useRef, useState } from 'react';
import { cleanDrawings } from './chartDrawings';

/**
 * The user's drawings, shared by all panes, and the tool being used.
 * @param initial  the drawings saved with the replay
 * @param draw     { color, magnet } for the next drawing
 * @returns drawings, selected, tool, toolFor(pane), and what changes them
 */
export function useDrawings(initial, draw) {
  const [drawings, setDrawings] = useState(() => cleanDrawings(initial));
  const [selected, setSelected] = useState(null);
  // { id, name, pane }. pane is null until the first point is placed.
  const [tool, setTool] = useState(null);
  const { color, magnet } = draw;
  const { id, name, pane } = tool || {};
  const active = useMemo(() => (id ? { id, name, color, magnet } : null), [id, name, color, magnet]);

  return {
    drawings,
    selected,
    tool: name || null,
    /** The tool as a pane sees it. Once a drawing is started on one, the others let go. */
    toolFor: (paneId) => (active && (pane === null || pane === paneId) ? active : null),
    pick: (next) => { setSelected(null); setTool(next ? { id: crypto.randomUUID(), name: next, pane: null } : null); },
    press: (paneId) => { if (tool && pane === null) setTool({ ...tool, pane: paneId }); },
    select: setSelected,
    add: (drawing) => { setTool(null); setDrawings((list) => cleanDrawings([...list, drawing])); },
    change: (drawing) => setDrawings((list) => list.map((d) => (d.id === drawing.id ? { ...d, ...drawing } : d))),
    remove: (gone) => {
      setDrawings((list) => list.filter((d) => d.id !== gone));
      setSelected((now) => (now === gone ? null : now));
    },
    clear: () => { setDrawings([]); setSelected(null); },
  };
}

/** Call `changed` whenever `value` is not what it was at the first render. */
export function useOnChange(value, changed) {
  const last = useRef(value);
  const call = useRef(changed);
  useEffect(() => { call.current = changed; });
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    call.current();
  }, [value]);
}
