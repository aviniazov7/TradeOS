import { describe, expect, it } from 'vitest';
import { pickDateLabels, spaceLabels } from './equityAxisLabels';

// Local noon, so the day never shifts with the test machine's timezone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const pts = (times) => times.map((t, i) => ({ t, value: i }));

describe('pickDateLabels', () => {
  it('labels each day once when several trades share a day', () => {
    // The production week: three trades on 7/12, then 12/12 and 13/12.
    const points = pts([at(2026, 12, 7, 9), at(2026, 12, 7, 11), at(2026, 12, 7, 15), at(2026, 12, 12), at(2026, 12, 13)]);
    const labels = pickDateLabels(points, 4);
    expect(labels.map((l) => l.text)).toEqual(['7/12', '12/12', '13/12']);
    expect(labels.map((l) => l.index)).toEqual([0, 3, 4]);
  });

  it('puts the last day at the last point', () => {
    const points = pts([at(2026, 12, 7), at(2026, 12, 8), at(2026, 12, 8, 14), at(2026, 12, 8, 18)]);
    const labels = pickDateLabels(points, 4);
    expect(labels).toEqual([{ index: 0, text: '7/12' }, { index: 3, text: '8/12' }]);
  });

  it('spreads at most `count` labels over many days, first and last included', () => {
    const points = pts(Array.from({ length: 30 }, (_, i) => at(2026, 11, i + 1)));
    const labels = pickDateLabels(points, 4);
    expect(labels).toHaveLength(4);
    expect(labels[0].text).toBe('1/11');
    expect(labels[3].text).toBe('30/11');
    expect(new Set(labels.map((l) => l.text)).size).toBe(4);
  });

  it('keeps one label for a single day and skips points without a time', () => {
    expect(pickDateLabels(pts([at(2026, 12, 7), at(2026, 12, 7, 18)]), 4)).toEqual([{ index: 0, text: '7/12' }]);
    expect(pickDateLabels([{ value: 0 }, { t: at(2026, 12, 9), value: 1 }], 4)).toEqual([{ index: 1, text: '9/12' }]);
    expect(pickDateLabels([], 4)).toEqual([]);
  });

  it('tells apart the same day in different years', () => {
    const labels = pickDateLabels(pts([at(2025, 12, 7), at(2026, 12, 7)]), 4);
    expect(labels).toHaveLength(2);
  });
});

describe('spaceLabels', () => {
  const L = (x, text) => ({ x, text });

  it('drops a middle label that would overlap its neighbour', () => {
    expect(spaceLabels([L(10, 'a'), L(30, 'b'), L(200, 'c'), L(400, 'd')]).map((l) => l.text)).toEqual(['a', 'c', 'd']);
  });

  it('keeps the last label when it crowds the one before', () => {
    expect(spaceLabels([L(10, 'a'), L(200, 'b'), L(220, 'c')]).map((l) => l.text)).toEqual(['a', 'c']);
  });

  it('leaves well-spaced labels alone', () => {
    const labels = [L(10, 'a'), L(150, 'b'), L(300, 'c'), L(450, 'd')];
    expect(spaceLabels(labels)).toEqual(labels);
  });
});
