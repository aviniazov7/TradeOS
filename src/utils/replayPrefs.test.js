import { describe, expect, it } from 'vitest';
import { cleanIndicator, helperTimeframes, paneShare, readReplayPrefs, shownTimeframes, withTimeframes } from './replayPrefs';

describe('readReplayPrefs', () => {
  it('opens with three panes: 5m, 30m and 4H, and the 4H EMA50 on the first', () => {
    const prefs = readReplayPrefs(null);
    expect(shownTimeframes(prefs)).toEqual(['5m', '30m', '4H']);
    expect(prefs.panes[0].indicators[0]).toMatchObject({ id: 'hema', params: [50], tf: '4H' });
    expect(helperTimeframes(prefs)).toEqual(['4H']);
  });

  it('comes back the same after a save', () => {
    const prefs = readReplayPrefs(null);
    const changed = {
      ...prefs, layout: 2, speed: 10, look: { ...prefs.look, up: '#112233', candles: 'ohlc' },
      sizes: { ...prefs.sizes, 3: { x: 0.7, y: 0.25 } },
      order: { targets: [{ r: 2.5, percent: 50 }, { r: 6, percent: 50 }], toEntry: false },
    };
    expect(readReplayPrefs(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
  });

  it('replaces broken values one by one, not everything', () => {
    const prefs = readReplayPrefs({
      v: 1, layout: 9, speed: 3, jump: -5, panes: [{ tf: '7m', indicators: 'x' }, { tf: '1D', indicators: [{ id: 'nope' }, { id: 'rsi', params: [9999] }] }],
      look: { up: 'red', background: '#abcdef' }, draw: { color: 'red', magnet: false },
      sizes: { 2: { x: 7 }, 3: { x: 'wide', y: 0 } }, order: { targets: [{ r: -2, percent: 500 }, null] },
    });
    expect(prefs.layout).toBe(4);
    expect(prefs.speed).toBe(2);
    expect(prefs.jump).toBe(0);
    expect(prefs.panes[0].tf).toBe('5m');
    expect(prefs.panes[1]).toMatchObject({ tf: '1D', indicators: [{ id: 'rsi', params: [200] }] });
    expect(prefs.look).toMatchObject({ up: null, background: '#abcdef' });
    expect(prefs.draw).toEqual({ color: '#2997ff', magnet: false });
    // No chart is ever squeezed out of sight.
    expect(prefs.sizes).toEqual({ 2: { x: 0.82 }, 3: { x: 0.64, y: 0.18 }, 4: { x: 0.5, y: 0.5 } });
    expect(prefs.order).toEqual({ targets: [{ r: 0.1, percent: 100 }, { r: 3, percent: 50 }], toEntry: true });
  });

  it('keeps an empty exit plan empty: the trade is closed by hand', () => {
    expect(readReplayPrefs({ v: 1, order: { targets: [] } }).order.targets).toEqual([]);
  });
});

it('keeps an indicator inside its limits', () => {
  expect(cleanIndicator({ id: 'boll', key: 'k', params: [20.4, 1.5], color: 'blue' })).toEqual({ key: 'k', id: 'boll', params: [20, 1.5], color: '#60a5fa' });
  expect(cleanIndicator({ id: 'hema', key: 'k', params: [0], tf: '3H' })).toMatchObject({ params: [2], tf: '4H' });
  expect(cleanIndicator({ id: 'gone' })).toBeNull();
});

it('keeps the size of a chart between its limits', () => {
  expect(paneShare(0.4321)).toBe(0.432);
  expect(paneShare(-1)).toBe(0.18);
  expect(paneShare(2)).toBe(0.82);
});

it('opens a saved place with the timeframes it was left on', () => {
  const prefs = readReplayPrefs(null);
  const opened = withTimeframes(prefs, ['1H', '1D']);
  expect(shownTimeframes(opened)).toEqual(['1H', '1D']);
  // The indicators stay on their pane.
  expect(opened.panes[0].indicators).toEqual(prefs.panes[0].indicators);
  expect(opened.panes[2]).toEqual(prefs.panes[2]);
});
