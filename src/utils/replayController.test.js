import { describe, expect, it, vi } from 'vitest';
import { createReplay } from './replayController';
import { TF_MS, aggregateCandles, resolveReplayMarket } from './replayMarket';
import { bankedR, bestR, followR } from './replayEngine';

const utc = (text) => Date.parse(`${text}Z`);
const FIVE = TF_MS['5m'];
const START = utc('2026-11-11T12:00');

/** A flat market at 100, with the given 5m candles from START on. */
function market5m(candles, { from = START - 12 * TF_MS['1D'], to = START + 2 * TF_MS['1D'], open = () => true } = {}) {
  const out = [];
  for (let t = from; t < to; t += FIVE) {
    if (!open(t)) continue;
    const i = (t - START) / FIVE;
    const [o, h, l, c] = candles[i] || (i >= candles.length && candles.length ? Array(4).fill(candles.at(-1)[3]) : [100, 100.5, 99.5, 100]);
    out.push({ t, o, h, l, c, v: 1 });
  }
  return out;
}

async function start(candles, { timeframes = ['5m'], symbol = 'BTCUSDT', clock = START, saved, now = START + 2 * TF_MS['1D'], data, fail, bars = 1000 } = {}) {
  const market = resolveReplayMarket(symbol);
  const five = data || market5m(candles);
  const fetchRange = vi.fn(async ({ tf, from, to }) => {
    if (fail?.(tf)) throw Object.assign(new Error('blocked'), { code: 'symbol' });
    return aggregateCandles(five, tf, market.kind).filter((c) => c.t >= from && c.t < to);
  });
  let id = 0;
  const replay = createReplay({
    market, source: market.sources[0], clock, timeframes, saved, fetchRange, now: () => now, sleep: async () => {}, newId: () => `t${(id += 1)}`,
    windowMs: (_s, tf) => bars * TF_MS[tf],
  });
  const seen = [];
  replay.onChange((change) => seen.push(change));
  await replay.prepare();
  return { replay, seen, fetchRange, five, events: () => seen.flatMap((x) => x.events || []) };
}

describe('moving through the past', () => {
  it('starts with only what had happened and reveals one candle at a time', async () => {
    const { replay } = await start([[100, 104, 99, 103], [103, 105, 102, 104]], { timeframes: ['5m', '4H'] });
    expect(replay.state()).toMatchObject({ clock: START, price: 100, base: '5m', decimals: 1 });
    expect(replay.candles('5m').at(-1).t).toBe(START - FIVE);
    await replay.step('5m');
    expect(replay.state()).toMatchObject({ clock: START + FIVE, price: 103 });
    expect(replay.candles('5m').at(-1)).toMatchObject({ t: START, h: 104 });
    // The 4H candle on the other pane holds only the first five minutes.
    expect(replay.candles('4H').at(-1)).toEqual({ t: START, o: 100, h: 104, l: 99, c: 103, v: 1 });
  });

  it('can show the chart as it was at an earlier moment, and never a later one', async () => {
    const { replay } = await start([[100, 104, 99, 103], [103, 109, 102, 108], [108, 110, 107, 109]], { timeframes: ['5m', '4H'] });
    const before = { five: replay.candles('5m'), four: replay.candles('4H'), levels: replay.levelCandles() };
    await replay.step('5m');
    await replay.step('5m');
    expect(replay.candles('4H').at(-1).h).toBe(109);
    expect(replay.candles('5m', 0, START)).toEqual(before.five);
    expect(replay.candles('4H', 0, START)).toEqual(before.four);
    expect(replay.levelCandles(START)).toEqual(before.levels);
    expect(replay.candles('5m', 0, START + TF_MS['1D']).at(-1).t).toBe(START + FIVE);
  });

  it('steps by a higher timeframe to its close', async () => {
    const { replay } = await start([[100, 104, 99, 103]], { clock: START + 0 });
    await replay.step('5m');
    await replay.step('30m');
    expect(replay.state().clock).toBe(START + 6 * FIVE);
  });

  it('goes over a weekend in one step', async () => {
    const friday = utc('2026-11-13T21:55'); // 16:55 New York, the last candle of the week
    const open = (t) => t < friday + FIVE || t >= utc('2026-11-15T23:00');
    const data = market5m([], { to: utc('2026-11-17T00:00'), open });
    const { replay } = await start([], { symbol: 'XAUUSD', clock: friday, now: utc('2026-11-17T00:00'), data });
    await replay.step('5m');
    expect(replay.state().clock).toBe(friday + FIVE);
    await replay.step('5m');
    expect(replay.state().clock).toBe(utc('2026-11-15T23:05'));
  });

  it('says when it has reached the present', async () => {
    const { replay, seen } = await start([], { clock: START, now: START + 2 * FIVE });
    await replay.step('5m');
    await replay.step('5m');
    const result = await replay.step('5m');
    expect(result.ended).toBe(true);
    expect(seen.at(-1)).toMatchObject({ type: 'end', ended: true });
  });

  it('goes back a candle, but not past a trade that was taken', async () => {
    const { replay } = await start([[100, 104, 99, 103], [103, 105, 102, 104], [104, 104, 96, 97], [97, 98, 96, 97]]);
    await replay.step('5m');
    await replay.step('5m');
    expect(replay.stepBack('5m')).toBe(true);
    expect(replay.state()).toMatchObject({ clock: START + FIVE, price: 103 });
    expect(replay.place({ direction: 'long', entry: 103, stop: 101, targets: [] })).toBeNull();
    expect(replay.stepBack('5m')).toBe(false);
    await replay.step('5m');
    await replay.step('5m'); // stopped out here
    const at = replay.state().clock;
    expect(replay.state().position).toBeNull();
    expect(replay.stepBack('5m')).toBe(false);
    await replay.step('5m');
    expect(replay.stepBack('5m')).toBe(true);
    expect(replay.state().clock).toBe(at);
  });

  it('keeps a higher timeframe whole when the clock runs past what was loaded of it', async () => {
    // 12 candles a window: the 4H window ends every two days.
    const { replay, five } = await start([], { timeframes: ['5m', '4H'], bars: 12, now: START + 6 * TF_MS['1D'], data: market5m([], { to: START + 6 * TF_MS['1D'] }) });
    const first = replay.candles('4H')[0].t;
    for (let i = 0; i < 30; i += 1) await replay.step('4H');
    const { clock } = replay.state();
    expect(clock).toBe(START + 30 * TF_MS['4H']);
    expect(replay.candles('4H')).toEqual(aggregateCandles(five.filter((c) => c.t >= first && c.t < clock), '4H', 'crypto'));
  });

  it('does not show old candles behind a hole after a jump', async () => {
    const data = market5m([], { from: START - 60 * TF_MS['1D'], to: START + 2 * TF_MS['1D'] });
    const { replay } = await start([], { clock: START - 40 * TF_MS['1D'], bars: 100, data });
    await replay.goTo(START);
    const shown = replay.candles('5m');
    expect(shown[0].t).toBeGreaterThan(START - 4 * TF_MS['1D']);
    for (let i = 1; i < shown.length; i += 1) expect(shown[i].t - shown[i - 1].t).toBe(FIVE);
    const older = await replay.loadOlder('5m', shown[0].t);
    expect(older.more).toBe(true);
    expect(older.candles.at(-1).t).toBe(shown[0].t - FIVE);
    expect(replay.candles('5m')[0].t).toBe(older.candles[0].t);
  });

  it('replays a daily chart from the ready-made days into the ones built from hours', async () => {
    // The free hours begin on 24/12/2024, the days in 2000.
    const now = utc('2026-12-22T10:00');
    const hours = [];
    for (let t = utc('2024-12-01T22:00'), price = 1; t < utc('2025-01-31T22:00'); t += TF_MS['1H']) {
      const [day, hour] = [new Date(t).getUTCDay(), new Date(t).getUTCHours()];
      if (day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 22)) continue;
      const c = Number((price + ((t / TF_MS['1H']) % 7 < 3 ? -0.002 : 0.002)).toFixed(5));
      hours.push({ t, o: price, h: Math.max(price, c) + 0.001, l: Math.min(price, c) - 0.001, c });
      price = c;
    }
    const days = aggregateCandles(hours, '1D', 'forex');
    const market = resolveReplayMarket('EURUSD');
    // Yahoo stamps a forex day at London midnight, two hours after it opened.
    const feed = { '1D': days.map((c) => ({ ...c, t: c.t + 2 * TF_MS['1H'] })), '1H': hours.filter((c) => c.t >= utc('2024-12-24T00:00')) };
    const fetchRange = vi.fn(async ({ tf, from, to }) => feed[tf].filter((c) => c.t >= from && c.t < to));
    const replay = createReplay({
      market, source: market.sources[0], clock: utc('2024-12-18T22:00'), timeframes: ['1D'], fetchRange, now: () => now, windowMs: (_s, tf) => 990 * TF_MS[tf],
    });
    await replay.prepare();
    const first = days.findIndex((c) => c.t === utc('2024-12-18T22:00'));
    for (let i = 0; i < 12; i += 1) {
      await replay.step('1D');
      const played = days[first + i];
      expect(replay.state()).toMatchObject({ base: '1D', price: played.c });
      expect(replay.candles('1D').at(-1)).toMatchObject(played);
    }
    expect(replay.candles('1D').map((c) => c.t)).toEqual(days.slice(0, first + 12).map((c) => c.t));
    // The next year of hours is on its way, not all of them up to today.
    expect(fetchRange.mock.calls.filter(([{ tf }]) => tf === '1H').length).toBeLessThan(11);
  });

  it('scrolls back over a weekend that is longer than one page', async () => {
    const friday = utc('2026-11-13T22:00');
    const monday = utc('2026-11-15T23:00');
    const data = market5m([], { to: utc('2026-11-17T00:00'), open: (t) => t < friday || t >= monday });
    const { replay } = await start([], { symbol: 'XAUUSD', clock: monday + 4 * FIVE, now: utc('2026-11-17T00:00'), data });
    const page = await replay.loadOlder('5m', monday, 100);
    expect(page.candles.at(-1).t).toBe(friday - FIVE);
    expect(page.more).toBe(true);
  });

  it('knows when it has reached the first candle of a coin', async () => {
    const { replay } = await start([], { bars: 100 });
    let page = { candles: replay.candles('5m'), more: true };
    let rounds = 0;
    while (page.more && rounds < 20) { page = await replay.loadOlder('5m', page.candles[0].t, 2000); rounds += 1; }
    expect(page.more).toBe(false);
    expect(replay.candles('5m')[0].t).toBe(START - 12 * TF_MS['1D']);
  });

  it('keeps the exact moment when a finer timeframe is opened and closed again', async () => {
    const { replay } = await start([[100, 104, 99, 103], [103, 105, 102, 104]], { timeframes: ['4H'] });
    expect(replay.state().base).toBe('4H');
    await replay.setTimeframes(['4H', '5m']);
    await replay.step('5m');
    await replay.setTimeframes(['4H']);
    expect(replay.state()).toMatchObject({ base: '5m', clock: START + FIVE });
    expect(replay.candles('4H').at(-1)).toMatchObject({ t: START, h: 104, c: 103 });
  });

  it('stays as it was when a timeframe cannot be loaded or has no history', async () => {
    const { replay } = await start([], { timeframes: ['4H'], fail: (tf) => tf === '1m' });
    await expect(replay.setTimeframes(['4H', '1m'])).rejects.toThrow('blocked');
    expect(replay.state().base).toBe('4H');
    const now = utc('2026-12-22T10:00');
    const gold = await start([], { symbol: 'XAUUSD', timeframes: ['1H'], clock: utc('2026-06-10T10:00'), now, data: market5m([], { from: utc('2026-05-20T00:00'), to: utc('2026-06-20T00:00') }) });
    await expect(gold.replay.setTimeframes(['5m'])).rejects.toThrow(RangeError);
  });

  it('jumps to the next day at a set local hour, skipping days without trading', async () => {
    const open = (t) => ![0, 6].includes(new Date(t).getUTCDay());
    const data = market5m([], { to: utc('2026-11-19T00:00'), open });
    const friday = utc('2026-11-13T20:00');
    const { replay } = await start([], { symbol: 'XAUUSD', clock: friday, now: utc('2026-11-19T00:00'), data });
    const local = new Date(friday);
    const minutes = local.getHours() * 60 + local.getMinutes() - 60; // an hour ago, so not today
    const at = await replay.nextTimeOfDay(((minutes % 1440) + 1440) % 1440);
    expect([1]).toContain(new Date(at).getUTCDay());
    await replay.goTo(at);
    expect(replay.state().clock).toBe(at);
    expect(await start([], { clock: START, now: START + 3 * FIVE }).then((x) => x.replay.nextTimeOfDay((new Date(START).getHours() * 60 + 1439) % 1440))).toBeNull();
  });
});

describe('trading in the replay', () => {
  it('fills a breakout order, stops play on the fill and on the exit, and hands over the trade', async () => {
    const { replay, events } = await start([[100, 101, 99.5, 100.5], [100.5, 102.5, 100.4, 102], [102, 104, 101.5, 103.5], [103.5, 108.5, 103, 108]]);
    expect(replay.place({ direction: 'long', timeframe: '5m', entry: 102, stop: 100, targets: [{ price: 108, fraction: 1 }] })).toBeNull();
    expect(replay.state().ticket).toMatchObject({ type: 'stop', entry: 102 });
    const result = await replay.step('4H');
    expect(result.stopped).toBe(true);
    expect(replay.state()).toMatchObject({ clock: START + 2 * FIVE, ticket: null });
    expect(replay.state().position).toMatchObject({ entry: 102, risk: 2, entryAt: START + FIVE });
    await replay.step('4H');
    const closed = events().find((e) => e.type === 'closed');
    expect(closed).toMatchObject({ reason: 'target', price: 108, at: START + 3 * FIVE });
    expect(bankedR(closed.trade)).toBe(3);
    expect(closed.trade.timeframe).toBe('5m');
    expect(replay.state()).toMatchObject({ position: null, clock: START + 4 * FIVE });
  });

  it('enters at the last price and closes in parts by hand', async () => {
    const { replay, events } = await start([[100, 103, 99.8, 102], [102, 105, 101, 104]]);
    expect(replay.place({ direction: 'long', entry: 100, stop: 98, targets: [] })).toBeNull();
    expect(replay.place({ direction: 'short', entry: 100, stop: 102, targets: [] })).toContain('כבר');
    await replay.step('5m');
    replay.close(0.5);
    expect(replay.state().position.left).toBe(0.5);
    await replay.step('5m');
    expect(replay.change({ stop: 100 })).toBeNull();
    expect(replay.change({ stop: 104 })).toBeTruthy();
    expect(replay.state().position.stop).toBe(100);
    replay.close(1);
    const closed = events().find((e) => e.type === 'closed');
    expect(bankedR(closed.trade)).toBe(0.5 * 1 + 0.5 * 2);
    expect(bestR(closed.trade)).toBe(2.5);
  });

  it('follows a trade after its exit until the first stop, only as the replay moves on', async () => {
    const { replay, seen, events } = await start([[100, 102.2, 99.8, 102], [102, 109, 101.5, 108], [108, 108, 97, 98], [98, 120, 98, 119]]);
    replay.place({ direction: 'long', entry: 100, stop: 98, targets: [{ price: 102, fraction: 1 }] });
    await replay.step('5m');
    const closed = events().find((e) => e.type === 'closed');
    expect(followR(closed.follow)).toBeCloseTo(1.1);
    expect(seen.at(-1).followed).toEqual([]);
    await replay.goTo(START + 4 * FIVE); // jumping ahead still runs it
    const [followed] = seen.at(-1).followed;
    expect(followed.id).toBe('t1');
    expect(followR(followed)).toBe(4.5);
  });

  it('runs every candle of a jump while a trade is open', async () => {
    const { replay } = await start([[100, 101, 99, 100], [100, 101, 97, 98], [98, 99, 97, 98]]);
    replay.place({ direction: 'long', entry: 100, stop: 98, targets: [] });
    const result = await replay.goTo(START + 10 * FIVE);
    expect(result.stopped).toBe(true);
    expect(replay.state()).toMatchObject({ clock: START + 2 * FIVE, position: null });
  });

  it('moves the lines of a waiting order and drops it', async () => {
    const { replay } = await start([]);
    replay.place({ direction: 'short', entry: 98, stop: 100, targets: [{ price: 92, fraction: 1 }] });
    expect(replay.change({ stop: 101 })).toBeNull();
    expect(replay.change({ targets: [{ price: 90.04, fraction: 1 }] })).toBeNull();
    expect(replay.state().ticket).toMatchObject({ stop: 101, type: 'stop', targets: [{ price: 90, fraction: 1 }] });
    expect(replay.change({ stop: 97 })).toContain('מעל הכניסה');
    expect(replay.change({ entry: 100.5 })).toBeNull();
    expect(replay.state().ticket.type).toBe('limit');
    replay.cancelOrder();
    expect(replay.state().ticket).toBeNull();
  });
});

describe('changing the exits of an open trade', () => {
  const targets = (replay) => replay.state().position.targets.map((t) => [t.price, t.fraction, t.toEntry]);

  it('adds, moves and removes targets, and only the nearest one moves the stop to the entry', async () => {
    const { replay } = await start([[100, 101, 99.5, 101]]);
    replay.place({ direction: 'long', entry: 100, stop: 98, targets: [{ price: 106, fraction: 1, toEntry: true }] });
    await replay.step('5m');
    expect(replay.change({ targets: [{ price: 112, fraction: 0.5, toEntry: true }, { price: 106, fraction: 0.5, toEntry: true }] })).toBeNull();
    expect(targets(replay)).toEqual([[106, 0.5, true], [112, 0.5, false]]);
    expect(replay.change({ targets: [{ price: 100.5, fraction: 1 }] })).toContain('כבר עבר');
    expect(targets(replay)).toHaveLength(2);
    expect(replay.change({ targets: [] })).toBeNull();
    expect(targets(replay)).toEqual([]);
    // The first plan stays on the record.
    expect(replay.state().position.plannedTarget).toBe(106);
  });

  it('has nothing to change without a trade', async () => {
    const { replay } = await start([]);
    expect(replay.change({ stop: 90 })).toBeNull();
    expect(replay.state()).toMatchObject({ ticket: null, position: null });
  });
});

describe('carrying on later', () => {
  it('opens at the same candle with the same open trade', async () => {
    const path = [[100, 101, 99, 100.5], [100.5, 103, 100, 102], [102, 107, 101, 106]];
    const first = await start(path);
    first.replay.place({ direction: 'long', entry: 100, stop: 98, targets: [{ price: 106, fraction: 1 }] });
    await first.replay.step('5m');
    await first.replay.step('5m');
    const saved = JSON.parse(JSON.stringify(first.replay.snapshot()));

    const next = await start(path, { saved, clock: 0 });
    expect(next.replay.state()).toMatchObject({ clock: START + 2 * FIVE, price: 102 });
    expect(next.replay.state().position).toEqual(first.replay.state().position);
    await next.replay.step('5m');
    const closed = next.events().find((e) => e.type === 'closed');
    expect(closed.trade.id).toBe('t1');
    expect(bankedR(closed.trade)).toBe(3);
  });
});

it('carries on after the fine candles of a saved trade are gone, without reading prices from before its entry', async () => {
  const first = await start([[100, 101, 99.5, 100], [100, 101, 99.5, 100]]);
  await first.replay.step('5m');
  first.replay.place({ direction: 'long', timeframe: '5m', entry: 100, stop: 98, targets: [] });
  const saved = JSON.parse(JSON.stringify(first.replay.snapshot()));
  // 12:05 is inside the hour that is left. Its low was made before the trade.
  const data = market5m([[100, 101, 90, 100]]);
  const next = await start([], { data, timeframes: ['1H'], saved: { ...saved, base: '1H' } });
  expect(next.replay.state()).toMatchObject({ base: '1H', clock: START + TF_MS['1H'] });
  await next.replay.step('1H');
  expect(next.replay.state().position).not.toBeNull();
});
