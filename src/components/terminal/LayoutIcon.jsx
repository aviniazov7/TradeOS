import { areaRects } from '../../utils/terminalLayout';

/** The layout drawn from its own grid definition, with one of its places filled. */
export default function LayoutIcon({ layout, filled, className = 'w-[18px] h-[15px]' }) {
  const rects = areaRects(layout);
  const nCols = layout.areas[0].length;
  const nRows = layout.areas.length;
  const W = 18; const H = 14; const g = 1.5;
  const cw = (W - (nCols - 1) * g) / nCols;
  const ch = (H - (nRows - 1) * g) / nRows;
  return (
    <svg viewBox="-1 -1 20 16" className={className} aria-hidden>
      {rects.map((r) => (
        <rect
          key={r.index}
          x={r.col * (cw + g)}
          y={r.row * (ch + g)}
          width={r.colSpan * cw + (r.colSpan - 1) * g}
          height={r.rowSpan * ch + (r.rowSpan - 1) * g}
          rx="1.2"
          fill={r.index === filled ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.4"
        />
      ))}
    </svg>
  );
}
