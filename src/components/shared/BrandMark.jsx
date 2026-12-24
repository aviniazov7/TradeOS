import { useEffect, useId, useState } from 'react';
import { cameFromPull, forgetPull } from '../../utils/pullToRefresh';

const LINE = 'M12 34 L22 24 L26 28 L36 16';

/**
 * The mark of the phone header: the line of the chart alone, with no tile behind it. It
 * climbs from the bottom to its place while the page is pulled down to refresh.
 */
export function HeaderMark() {
  const lineId = `bm-line-${useId().replace(/:/g, '')}`;
  const [climbs] = useState(cameFromPull);
  useEffect(forgetPull, []);
  const line = { d: LINE, pathLength: 1, fill: 'none', stroke: `url(#${lineId})`, strokeWidth: 4.5, strokeLinecap: 'round', strokeLinejoin: 'round' };
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="9 13 30 24" className="h-[22px] w-[27px] shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id={lineId} gradientUnits="userSpaceOnUse" x1="12" y1="34" x2="36" y2="16">
            <stop offset="0%" className="brand-line-from" /><stop offset="55%" className="brand-line-mid" /><stop offset="100%" className="brand-line-to" />
          </linearGradient>
        </defs>
        {/* Where the line is going, seen only while it is on its way. */}
        <path {...line} className="brand-line-track" />
        <path {...line} className={`brand-line ${climbs ? 'brand-line-once' : ''}`} data-testid="brand-line" />
      </svg>
      <div className="text-base font-extrabold leading-tight text-text-primary" dir="ltr">TradeOS</div>
    </div>
  );
}

// The login mark: icon plus "TradeOS". Unique gradient ids so two copies on
// the same page don't share a paint server (React 19 hydration mismatch).
//   sm — the landing page: icon + wordmark, no tagline
//   md / lg — login page, with the tagline
export default function BrandMark({ size = 'md' }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `bm-bg-${uid}`;
  const lineId = `bm-line-${uid}`;
  const sm = size === 'sm';
  const box = size === 'lg' ? 'w-12 h-12 rounded-2xl' : sm ? 'w-7 h-7 rounded-lg' : 'w-10 h-10 rounded-xl';
  const word = size === 'lg' ? 'text-2xl' : sm ? 'text-base' : 'text-xl';
  return (
    <div className={`flex items-center ${sm ? 'gap-2' : 'gap-3'}`}>
      <svg
        viewBox="0 0 48 48"
        className={`${box} shrink-0`}
        style={{ boxShadow: sm ? '0 0 16px -6px rgba(56,189,248,0.55)' : '0 0 28px -8px rgba(56,189,248,0.6)' }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1c1d22" /><stop offset="100%" stopColor="#0b0b0e" /></linearGradient>
          <linearGradient id={lineId} x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stopColor="#8b5cf6" /><stop offset="55%" stopColor="#38bdf8" /><stop offset="100%" stopColor="#22d3ee" /></linearGradient>
        </defs>
        <rect width="48" height="48" rx="12" fill={`url(#${bgId})`} />
        <path d={LINE} fill="none" stroke={`url(#${lineId})`} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="36" cy="16" r="5.5" fill="none" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.5" />
      </svg>
      <div className="leading-tight">
        <div className={`${word} font-extrabold text-text-primary`} dir="ltr">TradeOS</div>
        {!sm && <div className="text-xs text-text-muted">יומן מסחר</div>}
      </div>
    </div>
  );
}
