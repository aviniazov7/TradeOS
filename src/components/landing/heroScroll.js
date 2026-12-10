// Scroll-linked hero: while the laptop is pinned, the screen starts tilted
// back, straightens up and grows; then the page moves on. Pure maths here so
// it can be tested; HeroShowcase applies the result to the DOM.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) ** 3;

// The transform origin's height inside the pinned laptop (0 top, 1 bottom).
export const HERO_ORIGIN_Y = 0.4;

// How far through the animation we are, 0..1: it starts with the first
// scroll (the laptop rises into place) and ends where the laptop unpins.
// `top` is the stage's top relative to the viewport, `startTop` that value
// before any scrolling (at most the viewport height), `pinTop` where the
// sticky laptop sits, `stageHeight` and `pinnedHeight` in px.
export function heroProgress({ top, startTop, pinTop, stageHeight, pinnedHeight }) {
  const travel = Math.max(0, stageHeight - pinnedHeight);
  const total = startTop - pinTop + travel;
  if (!(total > 0)) return 0;
  return clamp01((startTop - top) / total);
}

// The largest scale at which the pinned laptop still fits the viewport,
// growing around HERO_ORIGIN_Y. Never below 1: at 1 it is the page's layout.
export function heroFitScale({ viewportWidth, viewportHeight, width, height, pinTop, margin = 8 }) {
  if (!(width > 0 && height > 0)) return 1;
  const byWidth = (viewportWidth - margin * 2) / width;
  const byHeight = (viewportHeight - margin - pinTop - HERO_ORIGIN_Y * height) / ((1 - HERO_ORIGIN_Y) * height);
  return Math.max(1, Math.min(byWidth, byHeight));
}

// Start and end scale, and how far the phone drifts sideways (% of its
// width). On narrow screens the laptop and phone already span the width at
// scale 1, so they grow up to it and no further, and the phone stays put.
export function heroScaleRange({ compact = false, fit = Infinity } = {}) {
  const start = 0.86;
  const end = compact ? 1 : Math.min(1.18, fit);
  return { start, end: Math.max(end, start), phoneDrift: compact ? 0 : -22 };
}

// Laptop and phone transforms at a progress value.
export function heroFrame(progress, { start = 0.86, end = 1.16, phoneDrift = -22 } = {}) {
  const p = clamp01(progress);
  const straighten = easeOut(clamp01(p / 0.4));
  const grow = easeOut(clamp01(p / 0.8));
  return {
    rotateX: +(16 * (1 - straighten)).toFixed(2),
    scale: +lerp(start, end, grow).toFixed(4),
    // The phone drifts out from the laptop's corner as it grows.
    phoneX: +(phoneDrift * grow).toFixed(2),
    phoneY: +(-8 * grow).toFixed(2),
  };
}
