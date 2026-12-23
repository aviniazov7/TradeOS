import { describe, expect, it } from 'vitest';
import { newsMarks } from './newsMarks';

const MIN = 60000;
const HOUR = 60 * MIN;
const START = Date.parse('2026-12-10T13:00Z'); // Thursday, 15:00 in Israel
const event = (kind, at) => ({ id: `${kind}@${at}`, kind, at, values: [], previous: [] });
const at = (text) => Date.parse(`2026-12-${text}Z`);

/** 5 minute candles from 15:00, 8px each. `times` can be anything else. */
function marks(events, { count = 40, times = Array.from({ length: count }, (_, i) => START + i * 5 * MIN), clock = Infinity, tf = '5m', kind = 'crypto', from = 0, to = times.length, size = 8, width } = {}) {
  return newsMarks({ events, clock, tf, kind, from, to, opens: { count: times.length, at: (i) => times[i] }, x: (i) => i * size, measure: (text) => 20 + text.length * 6, width });
}
const short = (list) => list.map((m) => [m.text, m.x]);

describe('the news under the candles', () => {
  it('stand under the candle they came in', () => {
    expect(short(marks([event('cpi', at('10T13:30'))]))).toEqual([['CPI', 6 * 8]]);
    // Not on the first minute of a candle.
    expect(short(marks([event('ecb', at('10T13:32'))]))).toEqual([['ECB', 6 * 8]]);
    expect(short(marks([event('cpi', at('10T13:30'))], { tf: '1H', times: [0, 1, 2].map((i) => START + i * HOUR) }))).toEqual([['CPI', 0]]);
  });

  it('share one pill when they share a candle, called by the strongest', () => {
    const [mark] = marks([event('claims', at('10T13:30')), event('cpi', at('10T13:30'))]);
    expect(mark).toMatchObject({ key: `cpi@${at('10T13:30')}`, text: 'CPI +1', high: true });
    expect(mark.events.map((e) => e.kind)).toEqual(['cpi', 'claims']);
  });

  it('join the stronger one next to them when there is no room, and keep their own place when there is', () => {
    const list = [event('claims', at('10T13:30')), event('homes', at('10T13:40')), event('jolts', at('10T15:00'))];
    // Two candles apart: 16px. The pill of the stronger one stays where it was.
    const close = marks(list);
    expect(short(close)).toEqual([['JOLTS', 24 * 8], ['Claims +1', 6 * 8]]);
    expect(close[1].events.map((e) => e.kind)).toEqual(['claims', 'homes']);
    // Zoomed in there is room for each.
    expect(short(marks(list, { size: 60 })).map(([text]) => text)).toEqual(['JOLTS', 'Claims', 'Homes']);
  });

  it('never cover one another', () => {
    const list = Array.from({ length: 60 }, (_, i) => event(['claims', 'homes', 'cpi', 'fomc', 'jolts'][i % 5], START + i * 7 * MIN));
    for (const size of [1, 3, 8, 20]) {
      const placed = marks(list, { count: 90, size }).sort((a, b) => a.x - b.x);
      placed.slice(1).forEach((m, i) => expect(m.x - m.width / 2).toBeGreaterThanOrEqual(placed[i].x + placed[i].width / 2));
      expect(placed.flatMap((m) => m.events)).toHaveLength(60);
    }
  });

  it('move in from the edge of the chart, whole, and still point at their candle', () => {
    const side = (minute, width) => marks([event('claims', START + minute * MIN)], { width }).map((m) => [m.x, m.middle, m.width]);
    // 'Claims' is 56px wide: it needs 28 to each side, and two more to the edge.
    expect(side(5, 320)).toEqual([[8, 30, 56]]);
    expect(side(60, 320)).toEqual([[96, 96, 56]]);
    expect(side(195, 320)).toEqual([[312, 290, 56]]);
    // A candle that is out of the chart has none.
    expect(side(195, 300)).toEqual([]);
    // Pushed in, it can be where another one stands. They share one pill then.
    const both = [event('cpi', START), event('claims', START + 35 * MIN)];
    expect(short(marks(both, { size: 12 }))).toEqual([['CPI', 0], ['Claims', 84]]);
    expect(short(marks(both, { size: 12, width: 480 }))).toEqual([['CPI +1', 0]]);
  });

  it('that came while the market rested stand under its first candle', () => {
    const times = [at('11T21:55'), at('13T23:00'), at('13T23:05')];
    expect(short(marks([event('fomcExtra', at('13T21:00'))], { times, kind: 'metal' }))).toEqual([['FOMC', 8]]);
  });

  it('are not read outside of what is in sight, or before the first candle', () => {
    const list = [event('cpi', at('09T13:30')), event('claims', at('10T13:05')), event('nfp', at('10T15:30')), event('ppi', at('20T13:30'))];
    expect(short(marks(list))).toEqual([['NFP', 30 * 8], ['Claims', 8]]);
    expect(short(marks(list, { from: 20, to: 35 }))).toEqual([['NFP', 30 * 8]]);
    expect(marks(list, { times: [] })).toEqual([]);
  });
});

describe('the news that are still ahead', () => {
  it('are marked as not out yet, and a surprise is not marked at all', () => {
    const clock = at('10T13:30');
    const list = [event('claims', at('10T13:10')), event('cpi', clock), event('fomcExtra', at('10T15:00'))];
    expect(marks(list, { clock }).map((m) => [m.text, m.out])).toEqual([['CPI +1', false]]);
    expect(marks(list, { clock, size: 30 }).map((m) => [m.text, m.out])).toEqual([['CPI', false], ['Claims', true]]);
    expect(marks(list, { clock: at('10T15:01'), size: 30 }).map((m) => [m.text, m.out])).toEqual([['FOMC', true], ['CPI', true], ['Claims', true]]);
  });
});
