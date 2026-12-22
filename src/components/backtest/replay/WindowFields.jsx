import { MAX_PANES, currentLayout, layoutsFor } from '../../../utils/replayPrefs';
import { areaRects, defaultSizes, gridTemplate, gridTemplateAreas } from '../../../utils/terminalLayout';
import { useMedia } from '../../terminal/terminalHooks';
import { Segments } from './fields';

const windows = (n) => (n === 1 ? 'חלון אחד' : `${n} חלונות`);

/** How many charts there are. `short`: only the number, next to a name that says what it is. */
export function WindowCount({ prefs, onChange, short, className }) {
  return (
    <Segments label="כמה חלונות" value={prefs.layout} onChange={(layout) => onChange({ layout })} className={className}
      options={Array.from({ length: MAX_PANES }, (_, i) => ({ value: i + 1, name: windows(i + 1), label: short ? i + 1 : windows(i + 1) }))} />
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
