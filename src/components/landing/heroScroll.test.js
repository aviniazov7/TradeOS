import { describe, expect, it } from 'vitest';
import { heroFitScale, heroFrame, heroProgress, heroScaleRange } from './heroScroll';

describe('heroProgress', () => {
  // The stage starts 500px down, the laptop pins 100px from the top, and the
  // stage is 1000px taller than the laptop: 400 + 1000 px of animation.
  const base = { startTop: 500, pinTop: 100, stageHeight: 1700, pinnedHeight: 700 };

  it('is 0 before any scrolling and 1 where the laptop unpins', () => {
    expect(heroProgress({ ...base, top: 500 })).toBe(0);
    expect(heroProgress({ ...base, top: 100 - 1000 })).toBe(1);
  });

  it('starts with the first scroll, before the laptop pins', () => {
    const p = heroProgress({ ...base, top: 300 });
    expect(p).toBeGreaterThan(0);
    expect(p).toBeCloseTo(200 / 1400);
  });

  it('stays within 0..1 past either end', () => {
    expect(heroProgress({ ...base, top: 900 })).toBe(0);
    expect(heroProgress({ ...base, top: -5000 })).toBe(1);
  });

  it('is 0 when there is nothing to animate over', () => {
    expect(heroProgress({ top: 0, startTop: 0, pinTop: 0, stageHeight: 0, pinnedHeight: 0 })).toBe(0);
  });
});

describe('heroFitScale', () => {
  it('is limited by the viewport width', () => {
    // (1000 - 16) / 820 = 1.2, while the height allows much more.
    expect(heroFitScale({ viewportWidth: 1000, viewportHeight: 3000, width: 820, height: 500, pinTop: 100 })).toBeCloseTo(1.2);
  });

  it('is limited by the viewport height, growing around 40% of the height', () => {
    // (768 - 8 - 96 - 0.4 * 640) / (0.6 * 640) = 408 / 384
    expect(heroFitScale({ viewportWidth: 4000, viewportHeight: 768, width: 944, height: 640, pinTop: 96 })).toBeCloseTo(408 / 384);
  });

  it('never goes below the layout size, and is 1 before layout', () => {
    expect(heroFitScale({ viewportWidth: 300, viewportHeight: 300, width: 944, height: 640, pinTop: 96 })).toBe(1);
    expect(heroFitScale({ viewportWidth: 1440, viewportHeight: 900, width: 0, height: 0, pinTop: 0 })).toBe(1);
  });
});

describe('heroScaleRange', () => {
  it('grows past the layout size on wide screens, up to what fits', () => {
    expect(heroScaleRange({ fit: 2 })).toEqual({ start: 0.86, end: 1.18, phoneDrift: -22 });
    expect(heroScaleRange({ fit: 1.05 }).end).toBe(1.05);
  });

  it('grows only up to the layout size on narrow screens, with the phone kept in place', () => {
    expect(heroScaleRange({ compact: true, fit: 2 })).toEqual({ start: 0.86, end: 1, phoneDrift: 0 });
  });
});

describe('heroFrame', () => {
  const range = { start: 0.86, end: 1.18, phoneDrift: -22 };

  it('starts tilted back and small, and ends straight and grown', () => {
    expect(heroFrame(0, range)).toEqual({ rotateX: 16, scale: 0.86, phoneX: 0, phoneY: 0 });
    expect(heroFrame(1, range)).toEqual({ rotateX: 0, scale: 1.18, phoneX: -22, phoneY: -8 });
  });

  it('straightens up before it finishes growing', () => {
    const f = heroFrame(0.45, range);
    expect(f.rotateX).toBe(0);
    expect(f.scale).toBeLessThan(1.18);
  });

  it('only ever straightens and grows as the page scrolls down', () => {
    let prev = heroFrame(0, range);
    for (let p = 0.05; p <= 1; p += 0.05) {
      const f = heroFrame(p, range);
      expect(f.rotateX).toBeLessThanOrEqual(prev.rotateX);
      expect(f.scale).toBeGreaterThanOrEqual(prev.scale);
      prev = f;
    }
  });

  it('keeps the phone in place when there is no drift', () => {
    expect(heroFrame(1, { ...range, phoneDrift: 0 }).phoneX).toBe(0);
  });
});
