import { useId } from 'react';

// TradeAI's face, wherever the agent shows up (the landing chat preview, the
// TradeAI page and chat, the AI analysis panels): a small agent head with a
// dark glass visor and two cyan eyes, inside a soft blue/cyan halo.
// It breathes, blinks now and then, and a light sweeps the visor, as if it
// reads the journal. While the demo is thinking or typing an answer
// (`thinking`), the eyes look from side to side and the halo glows; it calms
// down once the answer is ready. `still` (reduced motion) stops every
// animation; the CSS also stops them under prefers-reduced-motion.
// Plain SVG + CSS keyframes (index.css, "agent-*"), no libraries. The visor
// and eyes look the same on day and night; the head takes the theme tokens.
// Animations also stop with the app's "stop motion" accessibility toggle.
// `size` sets the box (Tailwind w-/h- classes); the drawing scales with it.

const SKY = '#0ea5e9';
const CYAN = '#06b6d4';

export default function AgentAvatar({ thinking = false, still = false, size = 'w-10 h-10', className = '' }) {
  // Several avatars can share a page (chat messages), so each SVG gets its
  // own gradient and clip ids.
  const uid = `agent${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const rim = `${uid}-rim`;
  const sweep = `${uid}-sweep`;
  const visor = `${uid}-visor`;
  return (
    <span
      className={`agent-avatar relative inline-block ${size} shrink-0 ${still ? 'agent-avatar--still' : ''} ${className}`}
      data-testid="coach-avatar"
      data-thinking={thinking ? 'true' : 'false'}
      data-still={still ? 'true' : 'false'}
      aria-hidden="true"
    >
      <span className="agent-avatar__halo-wrap absolute inset-0">
        <span
          className="agent-avatar__halo absolute inset-0 rounded-full"
          style={{ background: `radial-gradient(circle, ${CYAN}66 0%, ${SKY}33 45%, transparent 70%)` }}
        />
      </span>
      <svg className="agent-avatar__body relative w-full h-full overflow-visible" viewBox="0 0 40 40" fill="none">
        <defs>
          <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={SKY} />
            <stop offset="1" stopColor={CYAN} />
          </linearGradient>
          <linearGradient id={sweep} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#67e8f9" stopOpacity="0" />
            <stop offset="0.5" stopColor="#67e8f9" stopOpacity="0.85" />
            <stop offset="1" stopColor="#67e8f9" stopOpacity="0" />
          </linearGradient>
          <clipPath id={visor}>
            <rect x="11" y="16" width="18" height="9" rx="4.5" />
          </clipPath>
        </defs>
        {/* Ring of light around the head. */}
        <circle cx="20" cy="20" r="18.5" stroke={`url(#${rim})`} strokeWidth="0.8" opacity="0.22" />
        <circle className="agent-avatar__ring" cx="20" cy="20" r="18.5" stroke={`url(#${rim})`} strokeWidth="1" strokeDasharray="22 94" strokeLinecap="round" opacity="0.8" />
        {/* Antenna: a small light that blinks now and then. */}
        <path d="M20 10V7.6" stroke={`url(#${rim})`} strokeWidth="1.4" strokeLinecap="round" />
        <circle className="agent-avatar__signal" cx="20" cy="6.4" r="1.6" fill={CYAN} />
        {/* Head: theme surface with a blue/cyan rim. */}
        <rect className="fill-bg-tertiary" x="8" y="10" width="24" height="22" rx="9" stroke={`url(#${rim})`} strokeWidth="1.3" />
        {/* Visor: dark glass on day and night. */}
        <rect x="11" y="16" width="18" height="9" rx="4.5" fill="#0b1220" />
        <g clipPath={`url(#${visor})`}>
          <rect className="agent-avatar__scan" x="6" y="15" width="5" height="11" fill={`url(#${sweep})`} />
        </g>
        <g className="agent-avatar__look">
          <g className="agent-avatar__eyes">
            <rect x="14.6" y="18.4" width="3" height="4.2" rx="1.5" fill="#67e8f9" />
            <rect x="22.4" y="18.4" width="3" height="4.2" rx="1.5" fill="#67e8f9" />
          </g>
        </g>
      </svg>
    </span>
  );
}
