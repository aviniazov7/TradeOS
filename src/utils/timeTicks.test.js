import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TF_MS, nextCandles } from './replayMarket';
import { timeTicks } from './timeTicks';

const HOUR = 3600000;

/** Candles from `first` on, the way the chart hands them over. */
function opensFrom(first, tf, kind, count) {
  const list = [first, ...nextCandles(first, tf, kind, count - 1)];
  return { count, at: (i) => list[i] };
}
const labels = (ticks) => ticks.map((t) => t.text);

describe('the labels of the time axis', () => {
  const { env } = globalThis.process;
  const zone = env.TZ;
  beforeEach(() => { env.TZ = 'Asia/Jerusalem'; });
  afterEach(() => { env.TZ = zone; });

  it('names the day where it changes and the hours in between', () => {
    // 5m candles, 8 px each: a label every nine candles at the most.
    const opens = opensFrom(Date.UTC(2026, 10, 22, 20, 30), '5m', 'crypto', 94); // 22:30 in Israel
    const ticks = timeTicks({ opens, tf: '5m', kind: 'crypto', barSpace: 8 });
    expect(labels(ticks)).toEqual(['23:00', '23/11', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00']);
    expect(ticks.filter((t) => t.strong).map((t) => t.text)).toEqual(['23/11']);
    expect(ticks.find((t) => t.text === '23/11').index).toBe(18); // an hour and a half later
  });

  it('puts noon before the other candles of a 4H chart', () => {
    // They open at 02:00, 06:00, 10:00, 14:00... in the winter.
    const opens = opensFrom(Date.UTC(2026, 10, 20), '4H', 'crypto', 24);
    expect(labels(timeTicks({ opens, tf: '4H', kind: 'crypto', barSpace: 24 }))).toEqual(['14:00', '21/11', '14:00', '22/11', '14:00', '23/11', '14:00']);
    // With less room only the days are left.
    expect(labels(timeTicks({ opens, tf: '4H', kind: 'crypto', barSpace: 14 }))).toEqual(['21/11', '22/11', '23/11']);
  });

  it('gives a month and a year the place of the days around them', () => {
    const opens = opensFrom(Date.UTC(2026, 11, 20), '1D', 'crypto', 50);
    const ticks = timeTicks({ opens, tf: '1D', kind: 'crypto', barSpace: 8 });
    const year = ticks.find((t) => t.text === '2027');
    expect(opens.at(year.index)).toBe(Date.UTC(2027, 0, 1));
    expect(ticks.find((t) => t.text === '02/2027')).toMatchObject({ strong: true, index: 43 });
    expect(ticks.filter((t) => t.strong)).toHaveLength(2);
    ticks.slice(1).forEach((t, i) => expect(t.index - ticks[i].index).toBeGreaterThanOrEqual(9));
  });

  it('calls a daily candle of gold by its trading day', () => {
    // Monday's candle opens on Sunday at 18:00 in New York.
    const opens = opensFrom(Date.UTC(2026, 10, 15, 23), '1D', 'metal', 10);
    const ticks = timeTicks({ opens, tf: '1D', kind: 'metal', barSpace: 100 });
    expect(labels(ticks).slice(0, 5)).toEqual(['17/11', '18/11', '19/11', '20/11', '23/11']);
  });

  it('keeps the same labels when candles are added at the end', () => {
    const first = Date.UTC(2026, 10, 18, 7);
    const at = (count) => timeTicks({ opens: opensFrom(first, '15m', 'crypto', count), tf: '15m', kind: 'crypto', barSpace: 6 });
    const short = at(300);
    expect(at(340).slice(0, short.length - 1)).toEqual(short.slice(0, -1));
  });

  it('has nothing to say without candles', () => {
    expect(timeTicks({ opens: { count: 0, at: () => 0 }, tf: '5m', kind: 'crypto', barSpace: 8 })).toEqual([]);
    expect(timeTicks({ opens: { count: 1, at: () => HOUR }, tf: '5m', kind: 'crypto', barSpace: 8 })).toEqual([]);
    expect(TF_MS['5m']).toBe(300000);
  });
});
