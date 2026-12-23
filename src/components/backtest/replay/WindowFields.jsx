import { useRef, useState } from 'react';
import LayoutIcon from '../../terminal/LayoutIcon';
import { MAX_PANES, currentLayout, layoutsFor } from '../../../utils/replayPrefs';
import { areaRects, defaultSizes, gridTemplate, gridTemplateAreas } from '../../../utils/terminalLayout';
import { useMedia } from '../../terminal/terminalHooks';
import { Segments } from './fields';
import { useClickAway } from './useClickAway';

const COUNTS = Array.from({ length: MAX_PANES }, (_, i) => i + 1);
const windows = (n) => (n === 1 ? 'חלון אחד' : `${n} חלונות`);

/** How many charts there are. `short`: only the number, next to a name that says what it is. */
export function WindowCount({ prefs, onChange, short, className }) {
  return (
    <Segments label="כמה חלונות" value={prefs.layout} onChange={(layout) => onChange({ layout })} className={className}
      options={COUNTS.map((n) => ({ value: n, name: windows(n), label: short ? n : windows(n) }))} />
  );
}

/** The windows of a layout as a small picture. The big one, when there is one, is filled. */
function Picture({ layout }) {
  const { cols, rows } = defaultSizes(layout);
  return (
    <span aria-hidden dir="ltr" className="w-full h-11 grid gap-[3px]" style={{ gridTemplateAreas: gridTemplateAreas(layout), gridTemplateColumns: gridTemplate(cols), gridTemplateRows: gridTemplate(rows) }}>
      {areaRects(layout).map(({ area, colSpan, rowSpan }) => (
        <span key={area} style={{ gridArea: area }} className={`rounded-[3px] border border-current ${colSpan * rowSpan > 1 ? 'bg-current/30' : ''}`} />
      ))}
    </span>
  );
}

/** Where the charts sit on the screen, by pictures. A phone shows one chart at a time, so there it is nothing. */
export function WindowLayouts({ prefs, onChange, className = 'grid-cols-3' }) {
  const wide = useMedia('(min-width: 1024px)');
  const count = prefs.layout;
  if (!wide || count < 2) return null;
  const chosen = currentLayout(prefs).id;
  return (
    <div role="group" aria-label="סידור החלונות" className={`grid gap-2 ${className}`}>
      {layoutsFor(count).map((l) => (
        <button key={l.id} type="button" aria-pressed={l.id === chosen} onClick={() => onChange({ arrange: { ...prefs.arrange, [count]: l.id } })}
          className={`min-w-0 px-1.5 pt-2 pb-1.5 flex flex-col items-center gap-1.5 rounded-lg border transition-colors cursor-pointer ${l.id === chosen ? 'border-accent-primary bg-accent-primary/10 text-accent-primary' : 'border-border-primary text-text-muted hover:text-text-primary hover:border-border-hover'}`}>
          <Picture layout={l} />
          <span className="text-[11px] font-semibold leading-tight">{l.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The button of the windows, and under it every arrangement: one press picks how many there are and where they stand. */
export function WindowMenu({ prefs, onChange, className }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const close = () => setOpen(false);
  useClickAway(menu, open, close);
  const chosen = currentLayout(prefs);
  return (
    <div ref={menu} data-guide="windows" className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={className(open)}><LayoutIcon layout={chosen} filled={0} /> חלונות</button>
      {open && (
        <div data-popover="" className="absolute z-30 top-full left-0 mt-1 p-3 space-y-2 rounded-xl border border-border-hover bg-bg-overlay shadow-2xl">
          {COUNTS.map((count) => (
            <div key={count} role="group" aria-label={windows(count)} className="flex items-center gap-1">
              <span aria-hidden className="w-5 text-xs font-semibold text-text-muted">{count}</span>
              {layoutsFor(count).map((l) => (
                <button key={l.id} type="button" title={l.label} aria-label={`${windows(count)}, ${l.label}`} aria-pressed={l.id === chosen.id}
                  onClick={() => { close(); onChange({ layout: count, arrange: count > 1 ? { ...prefs.arrange, [count]: l.id } : prefs.arrange }); }}
                  className={`w-11 h-9 grid place-items-center rounded-md transition-colors cursor-pointer ${l.id === chosen.id ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'}`}>
                  <LayoutIcon layout={l} className="w-7 h-6" />
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
