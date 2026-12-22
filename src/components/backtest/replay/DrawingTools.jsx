import { useEffect, useRef, useState } from 'react';
import { AlignJustify, Equal, Magnet, Minus, MousePointer2, MoveUpRight, Square, Trash2, TrendingUp } from 'lucide-react';
import { useCloseOnEscape } from '../../../hooks/useCloseOnEscape';
import { DRAWINGS, DRAWING_COLORS } from './chartDrawings';

const ICONS = {
  drawHorizontal: Minus, drawTrend: TrendingUp, drawRay: MoveUpRight, drawChannel: Equal, drawFib: AlignJustify, drawZone: Square,
};
// On a phone the ten of them share the width, so none is cut off.
const button = (on) => `flex-1 lg:flex-none max-w-9 lg:w-9 h-9 grid place-items-center rounded-lg transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default ${on ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'}`;

/** The drawing toolbar: a column beside the charts, or a row above them on a phone. */
export default function DrawingTools({ active, onPick, color, onColor, magnet, onMagnet, selected, onDelete, count }) {
  const [picking, setPicking] = useState(false);
  const menu = useRef(null);
  useCloseOnEscape(picking, () => setPicking(false));
  useEffect(() => {
    if (!picking) return undefined;
    const away = (e) => { if (!menu.current?.contains(e.target)) setPicking(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [picking]);

  return (
    <div role="toolbar" aria-label="כלי ציור" data-guide="draw" className="flex lg:flex-col items-center justify-between gap-0.5 lg:gap-1 p-1 rounded-xl border border-border-primary bg-bg-tertiary/40">
      <button type="button" className={button(!active)} aria-pressed={!active} onClick={() => onPick(null)} title="סמן" aria-label="סמן">
        <MousePointer2 className="w-4 h-4" />
      </button>
      {DRAWINGS.map(({ name, label }) => {
        const Icon = ICONS[name];
        return (
          <button key={name} type="button" className={button(active === name)} aria-pressed={active === name} onClick={() => onPick(active === name ? null : name)} title={label} aria-label={label}>
            <Icon className="w-4 h-4" />
          </button>
        );
      })}
      <span className="w-px h-5 lg:w-5 lg:h-px bg-border-primary shrink-0" />
      <div ref={menu} className="relative flex-1 lg:flex-none max-w-9">
        <button type="button" className={`${button(false)} w-full`} aria-expanded={picking} onClick={() => setPicking((v) => !v)} title="צבע הציור" aria-label="צבע הציור">
          <span className="w-4 h-4 rounded-full border border-border-hover" style={{ background: color }} />
        </button>
        {picking && (
          <div data-popover="" className="absolute z-30 top-full mt-1 left-0 lg:top-0 lg:mt-0 lg:left-full lg:ml-2 flex gap-1.5 p-2 rounded-xl border border-border-primary bg-bg-overlay shadow-xl">
            {DRAWING_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`צבע ${c}`} aria-pressed={c === color} onClick={() => { onColor(c); setPicking(false); }}
                className={`w-6 h-6 shrink-0 rounded-full cursor-pointer ${c === color ? 'ring-2 ring-text-primary ring-offset-2 ring-offset-transparent' : ''}`} style={{ background: c }} />
            ))}
          </div>
        )}
      </div>
      <button type="button" className={button(magnet)} aria-pressed={magnet} onClick={() => onMagnet(!magnet)} title="מגנט: הציור נצמד לגבוה ולנמוך של הנר" aria-label="מגנט">
        <Magnet className="w-4 h-4" />
      </button>
      <button type="button" className={button(false)} disabled={!count} onClick={onDelete} title={selected ? 'מחיקת הציור המסומן (Delete)' : 'מחיקת כל הציורים'} aria-label={selected ? 'מחיקת הציור המסומן' : 'מחיקת כל הציורים'}>
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}
