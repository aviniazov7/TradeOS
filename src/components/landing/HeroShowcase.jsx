import { useEffect, useRef, useState } from 'react';
import { LaptopFrame, PhoneFrame } from './landingParts';
import { HERO_ORIGIN_Y, heroFitScale, heroFrame, heroProgress, heroScaleRange } from './heroScroll';

// The hero's laptop and phone. On scroll the laptop is pinned in the middle
// of the screen, straightens up from a tilt and grows, then the page moves
// on to the next section. With reduced motion it is a still picture.

function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export default function HeroShowcase({ laptopSrc, phoneSrc }) {
  const [animated] = useState(() => !prefersReducedMotion());
  const stageRef = useRef(null);
  const pinRef = useRef(null);
  const laptopRef = useRef(null);
  const phoneRef = useRef(null);

  useEffect(() => {
    if (!animated) return undefined;
    const stage = stageRef.current;
    const pin = pinRef.current;
    const laptop = laptopRef.current;
    if (!stage || !pin || !laptop) return undefined;
    const frame = laptop.querySelector('[data-testid="laptop-frame"]');
    let raf = 0;
    const apply = () => {
      raf = 0;
      // offsetWidth/Height are layout sizes: transforms don't change them.
      const height = pin.offsetHeight;
      // The sticky top centres the laptop below the floating nav.
      stage.style.setProperty('--hero-h', `${height}px`);
      const pinTop = parseFloat(getComputedStyle(pin).top) || 0;
      const range = heroScaleRange({
        compact: window.innerWidth < 768,
        fit: heroFitScale({
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          width: frame?.offsetWidth ?? laptop.offsetWidth,
          height,
          pinTop,
        }),
      });
      const rect = stage.getBoundingClientRect();
      // The laptop stays pinned within the stage's content box, above the padding.
      const stageHeight = rect.height - (parseFloat(getComputedStyle(stage).paddingBottom) || 0);
      const startTop = Math.min(rect.top + window.scrollY, window.innerHeight);
      const f = heroFrame(heroProgress({ top: rect.top, startTop, pinTop, stageHeight, pinnedHeight: height }), range);
      laptop.style.transform = `perspective(1600px) rotateX(${f.rotateX}deg) scale(${f.scale})`;
      if (phoneRef.current) phoneRef.current.style.transform = `translate(${f.phoneX}%, ${f.phoneY}%)`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(apply); };
    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [animated]);

  return (
    // The stage's extra height is the scroll distance the laptop stays pinned.
    // Its bottom padding leaves room for the grown laptop, which overflows its
    // layout box, so it does not cover what comes next.
    <div
      ref={stageRef}
      className={`relative mt-14 sm:mt-16 ${animated ? 'h-[100svh] md:h-[150vh] pb-4 md:pb-20' : ''}`}
      data-testid="hero-stage"
      data-motion={animated ? 'scroll' : 'static'}
    >
      <div
        ref={pinRef}
        className={animated ? 'sticky' : undefined}
        style={animated ? { top: 'max(6rem, calc(50svh - var(--hero-h, 0px) / 2))' } : undefined}
      >
        <div
          ref={laptopRef}
          className={`relative max-w-5xl mx-auto px-6 sm:px-10 ${animated ? 'will-change-transform' : ''}`}
          style={{ transformOrigin: `center ${HERO_ORIGIN_Y * 100}%` }}
          aria-label="TradeOS במחשב ובטלפון"
        >
          <LaptopFrame src={laptopSrc} alt="מסך הסטטיסטיקה של TradeOS במחשב, עם נתוני דוגמה" />
          {/* Overlaps the laptop's lower-left corner (the frame itself is position:relative). */}
          <div className="absolute bottom-[3%] left-2 sm:left-4 w-[19%] min-w-[84px] max-w-[190px]" data-testid="hero-phone">
            <div ref={phoneRef}>
              <PhoneFrame src={phoneSrc} alt="מסך הכניסה של TradeOS בטלפון" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
