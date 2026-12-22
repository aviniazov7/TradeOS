import { describe, expect, it } from 'vitest';
import { REPLAY_LAYOUTS, cleanIndicator, currentLayout, helperTimeframes, layoutsFor, readReplayPrefs, shownTimeframes, swapPanes, withTimeframes } from './replayPrefs';
import { areaRects, defaultSizes, paneCount } from './terminalLayout';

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
      arrange: { 2: '2h', 3: '3r', 4: '4b' }, sizes: { '3r': { cols: [0.25, 0.75], rows: [0.5, 0.5] } },
      order: { targets: [{ r: 2.5, percent: 50 }, { r: 6, percent: 50 }], toEntry: false },
    };
    expect(readReplayPrefs(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
  });

  it('replaces broken values one by one, not everything', () => {
    const prefs = readReplayPrefs({
      v: 1, layout: 9, speed: 3, jump: -5, panes: [{ tf: '7m', indicators: 'x' }, { tf: '1D', indicators: [{ id: 'nope' }, { id: 'rsi', params: [9999] }] }],
      look: { up: 'red', background: '#abcdef' }, draw: { color: 'red', magnet: false },
      arrange: { 2: '3l', 3: '3b' }, sizes: { '2v': { cols: [7, 'wide'] }, '3b': { cols: [1, 3], rows: [0, 1] }, gone: { cols: [1] } }, order: { targets: [{ r: -2, percent: 500 }, null] },
    });
    expect(prefs.layout).toBe(4);
    expect(prefs.speed).toBe(2);
    expect(prefs.jump).toBe(0);
    expect(prefs.panes[0].tf).toBe('5m');
    expect(prefs.panes[1]).toMatchObject({ tf: '1D', indicators: [{ id: 'rsi', params: [200] }] });
    expect(prefs.look).toMatchObject({ up: null, background: '#abcdef' });
    expect(prefs.draw).toEqual({ color: '#2997ff', magnet: false });
    expect(prefs.arrange).toEqual({ 2: '2v', 3: '3b', 4: '4' });
    // A chart with no size at all would be out of sight.
    expect(prefs.sizes).toEqual({ '2v': { cols: [0.5, 0.5], rows: [1] }, '3b': { cols: [0.25, 0.75], rows: [0.4, 0.6] } });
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

describe('where the charts sit', () => {
  it('has whole layouts for one to four charts, each with a name of its own', () => {
    for (const layout of REPLAY_LAYOUTS) {
      expect(areaRects(layout).map((r) => r.index), layout.id).toEqual([...Array(paneCount(layout)).keys()]); // throws on an area that is not a rectangle
      expect(defaultSizes(layout).cols, layout.id).toHaveLength(layout.areas[0].length);
      expect(defaultSizes(layout).rows, layout.id).toHaveLength(layout.areas.length);
    }
    expect([1, 2, 3, 4].map((n) => layoutsFor(n).length)).toEqual([1, 2, 6, 5]);
    for (const n of [1, 2, 3, 4]) expect(new Set(layoutsFor(n).map((l) => l.label)).size).toBe(layoutsFor(n).length);
  });

  it('puts the first chart on the big side, so one press moves it to the right', () => {
    const prefs = readReplayPrefs(null);
    const main = (p) => areaRects(currentLayout(p))[0];
    expect(currentLayout(prefs).id).toBe('3l');
    expect(main(prefs)).toMatchObject({ col: 0, rowSpan: 2 });
    expect(main({ ...prefs, arrange: { ...prefs.arrange, 3: '3r' } })).toMatchObject({ col: 1, rowSpan: 2 });
  });

  it('remembers the layout of every number of charts', () => {
    const prefs = readReplayPrefs({ v: 1, arrange: { 2: '2h', 4: '4r' } });
    expect([1, 2, 3, 4].map((layout) => currentLayout({ ...prefs, layout }).id)).toEqual(['1', '2h', '3l', '4r']);
  });

  it('swaps two charts with their timeframe and indicators', () => {
    const { panes } = readReplayPrefs(null);
    const swapped = swapPanes(panes, 0, 2);
    expect(swapped).toEqual([panes[2], panes[1], panes[0], panes[3]]);
    expect(swapped.map((p) => p.id)).toEqual([2, 1, 0, 3]);
    // Saved in this order. After a reload the numbers start again.
    const again = readReplayPrefs(JSON.parse(JSON.stringify({ v: 1, panes: swapped })));
    expect(again.panes.map((p) => [p.id, p.tf])).toEqual([[0, '4H'], [1, '30m'], [2, '5m'], [3, '1D']]);
  });
});

it('opens a saved place with the timeframes it was left on', () => {
  const prefs = readReplayPrefs(null);
  const opened = withTimeframes(prefs, ['1H', '1D']);
  expect(shownTimeframes(opened)).toEqual(['1H', '1D']);
  // The first chart had another timeframe, and keeps its indicators.
  expect(opened.panes[0]).toEqual({ ...prefs.panes[0], tf: '1H' });
  expect(opened.panes.map((p) => p.id).sort()).toEqual([0, 1, 2, 3]);
});

it('opens a saved place after the charts were moved in another journal, each with its own indicators', () => {
  const prefs = readReplayPrefs(null);
  const moved = { ...prefs, panes: swapPanes(prefs.panes, 0, 2) };
  expect(shownTimeframes(moved)).toEqual(['4H', '30m', '5m']);
  expect(withTimeframes(moved, ['5m', '30m', '4H']).panes).toEqual(prefs.panes);
  // The same timeframe twice: the second one is another chart.
  expect(withTimeframes(prefs, ['30m', '30m']).panes.map((p) => [p.id, p.tf])).toEqual([[1, '30m'], [0, '30m'], [2, '4H'], [3, '1D']]);
});
