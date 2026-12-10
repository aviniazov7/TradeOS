import { useEffect, useMemo, useRef, useState } from 'react';
import { buildPublicDemoTrades, demoSnapshot } from '../../utils/publicDemo';
import { answerLength, buildCoachScript } from './landingCoach';

// Landing preview of TradeAI: the coach picks a quick prompt, "thinks", and
// types an answer built from the demo book, with a small chart. It plays
// once the card scrolls into view and loops through the prompts; clicking a
// prompt shows that answer and stops the loop. With reduced motion the
// answer is shown whole. Colours come from the theme tokens, so the card
// follows the landing page's day/night mode; the orb stays dark in both.

const ASK_MS = 650;
const THINK_MS = 1100;
const TYPE_MS = 18;
const HOLD_MS = 4200;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function Answer({ parts, shown }) {
  let left = shown;
  return parts.map((p, i) => {
    if (left <= 0) return null;
    const text = typeof p === 'string' ? p : p.n;
    const slice = text.slice(0, left);
    left -= text.length;
    if (typeof p === 'string') return <span key={i}>{slice}</span>;
    const color = p.tone === 'profit' ? 'text-profit' : p.tone === 'loss' ? 'text-loss' : 'text-text-primary';
    return <bdi key={i} dir="ltr" className={`font-semibold tabular-nums ${color}`}>{slice}</bdi>;
  });
}

function MiniBars({ rows }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  return (
    <ul className="mt-3 space-y-1.5" data-testid="coach-chart">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[72px_1fr] items-center gap-2 text-[11px]">
          <span className="text-text-muted truncate" dir="ltr">{r.label}</span>
          <span className="h-2 rounded-full bg-bg-tertiary overflow-hidden">
            <span
              className={`block h-full rounded-full transition-[width] duration-700 ease-out ${r.value >= 0 ? 'bg-profit' : 'bg-loss'}`}
              style={{ width: `${Math.max(6, (Math.abs(r.value) / max) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Orb() {
  return (
    <span className="relative w-9 h-9 shrink-0" aria-hidden="true">
      <span
        className="absolute inset-0 rounded-full animate-spin blur-[1px]"
        style={{ animationDuration: '6s', background: 'conic-gradient(from 0deg, #0a84ff, #5e5ce6, #bf5af2, #30d158, #0a84ff)' }}
      />
      <span className="absolute inset-[3px] rounded-full bg-[#0b0b0d] flex items-center justify-center">
        <span className="w-2.5 h-2.5 rounded-full bg-white/90 shadow-[0_0_12px_rgba(10,132,255,0.9)]" />
      </span>
    </span>
  );
}

export default function CoachDemo({ className = '' }) {
  const snapshot = useMemo(() => demoSnapshot(buildPublicDemoTrades(), 'all'), []);
  const script = useMemo(() => buildCoachScript(snapshot), [snapshot]);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [index, setIndex] = useState(0);
  // idle → ask → think → type → done (then the next prompt, while auto)
  // Without IntersectionObserver there is no "in view" signal: play at once.
  const [phase, setPhase] = useState(() => {
    if (reduced) return 'done';
    return typeof IntersectionObserver === 'undefined' ? 'ask' : 'idle';
  });
  const [shown, setShown] = useState(reduced ? Infinity : 0);
  const [auto, setAuto] = useState(!reduced);
  const rootRef = useRef(null);
  const current = script[index];
  const total = current ? answerLength(current.a) : 0;

  // Start when the card is on screen.
  useEffect(() => {
    if (phase !== 'idle') return undefined;
    const el = rootRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setPhase('ask'); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [phase]);

  useEffect(() => {
    let t;
    if (phase === 'ask') t = setTimeout(() => setPhase('think'), ASK_MS);
    else if (phase === 'think') t = setTimeout(() => { setShown(0); setPhase('type'); }, THINK_MS);
    else if (phase === 'type') {
      t = setTimeout(() => {
        const next = shown + 2;
        setShown(next);
        if (next >= total) setPhase('done');
      }, TYPE_MS);
    } else if (phase === 'done' && auto && script.length > 1) {
      t = setTimeout(() => {
        setIndex((i) => (i + 1) % script.length);
        setShown(0);
        setPhase('ask');
      }, HOLD_MS);
    }
    return () => clearTimeout(t);
  }, [phase, shown, total, auto, script.length]);

  if (!current) return null;

  const choose = (i) => {
    setAuto(false);
    setIndex(i);
    if (reduced) { setShown(Infinity); setPhase('done'); return; }
    setShown(0);
    setPhase('think');
  };

  const showQuestion = phase !== 'idle';
  const thinking = phase === 'ask' || phase === 'think';
  const answered = phase === 'type' || phase === 'done';

  return (
    <div ref={rootRef} className={`relative rounded-[24px] p-px bg-gradient-to-b from-[#0a84ff]/50 via-border-hover to-[#bf5af2]/40 ${className}`} data-testid="coach-demo">
      <div className="relative h-full rounded-[23px] bg-bg-solid overflow-hidden flex flex-col">
        <div className="absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[#0a84ff]/20 blur-3xl pointer-events-none" aria-hidden="true" />

        <header className="relative flex items-center gap-3 px-5 py-4 border-b border-border-primary">
          <Orb />
          <div className="min-w-0">
            <p className="font-semibold text-sm">TradeAI</p>
            <p className="text-[11px] text-text-muted flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-profit animate-pulse" aria-hidden="true" />
              {`עובר על ${snapshot.count} עסקאות מהיומן`}
            </p>
          </div>
          <span className="ms-auto text-[10px] text-text-muted px-2 py-0.5 rounded-full border border-border-primary">נתוני דמו</span>
        </header>

        <div className="relative flex-1 px-5 py-5 space-y-3 min-h-[300px]" aria-live="polite">
          {showQuestion && (
            <div className="flex justify-start" key={`q-${index}`}>
              <p className="max-w-[85%] rounded-2xl rounded-tr-md bg-accent-muted text-white text-sm px-3.5 py-2 animate-[coach-in_.35s_ease-out]" data-testid="coach-question">
                {current.q}
              </p>
            </div>
          )}
          {thinking && phase === 'think' && (
            <div className="flex justify-end" data-testid="coach-thinking">
              <span className="inline-flex items-center gap-1 rounded-2xl rounded-tl-md bg-bg-tertiary border border-border-primary px-3.5 py-3">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="w-1.5 h-1.5 rounded-full bg-text-secondary animate-bounce" style={{ animationDelay: `${d * 140}ms` }} />
                ))}
              </span>
            </div>
          )}
          {answered && (
            <div className="flex justify-end" key={`a-${index}`}>
              <div className="max-w-[92%] rounded-2xl rounded-tl-md bg-bg-secondary border border-border-primary px-3.5 py-3 text-sm leading-relaxed text-text-secondary" data-testid="coach-answer">
                <Answer parts={current.a} shown={shown} />
                {phase === 'type' && <span className="inline-block w-[2px] h-4 align-middle bg-accent-primary ms-0.5 animate-pulse" aria-hidden="true" />}
                {phase === 'done' && <MiniBars rows={current.chart} />}
              </div>
            </div>
          )}
        </div>

        <footer className="relative px-5 pb-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="שאלות לדוגמה">
            {script.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => choose(i)}
                aria-pressed={i === index}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${i === index ? 'border-accent-primary/60 bg-accent-primary/10 text-text-primary' : 'border-border-primary text-text-muted hover:text-text-primary hover:border-border-hover'}`}
              >
                {s.q}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}
