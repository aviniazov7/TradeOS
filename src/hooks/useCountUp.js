import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () => typeof window !== 'undefined'
  && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Animate an integer from its previous value up to `target` (ease-out cubic).
// Respects reduced-motion by snapping straight to the target.
export function useCountUp(target, duration = 900) {
  const [val, setVal] = useState(0);
  const from = useRef(0);
  const end = Number(target) || 0;
  // Reduced motion shows the target as-is; there is nothing to animate.
  const [reduce] = useState(prefersReducedMotion);

  useEffect(() => {
    const start = from.current;
    if (reduce) { from.current = end; return undefined; }

    let raf;
    if (start === end) {
      // Nothing to animate: settle on the target on the next frame.
      raf = requestAnimationFrame(() => setVal(end));
      return () => cancelAnimationFrame(raf);
    }
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - (1 - p) ** 3;
      setVal(Math.round(start + (end - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = end;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [end, duration, reduce]);

  return reduce ? end : val;
}
