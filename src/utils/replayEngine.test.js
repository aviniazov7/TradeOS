import { describe, expect, it } from 'vitest';
import {
  averageExit, bankedR, bestR, closeByHand, enterAtMarket, followExit, followR, orderTypeFor, runCandle, runFollow, stopMoveError,
  targetsError, ticketError, totalR, worstR,
} from './replayEngine';

const candle = (o, h, l, c, t = 1000) => ({ t, o, h, l, c });
const long = (extra = {}) => ({ id: 'a', direction: 'long', type: 'stop', entry: 100, stop: 98, targets: [{ price: 106, fraction: 1 }], ...extra });
const short = (extra = {}) => ({ id: 'b', direction: 'short', type: 'stop', entry: 100, stop: 102, targets: [{ price: 94, fraction: 1 }], ...extra });
const run = (state, ...candles) => {
  let s = { ticket: null, position: null, ...state };
  const events = [];
  for (const k of candles) {
    const r = runCandle(s, k);
    s = { ticket: r.ticket, position: r.position };
    events.push(...r.events);
    if (r.events.some((e) => e.type === 'closed')) break;
  }
  return { ...s, events };
};

describe('placing an order', () => {
  it('names the order by where the entry is', () => {
    expect(orderTypeFor('long', 101, 100, 0.1)).toBe('stop');
    expect(orderTypeFor('long', 99, 100, 0.1)).toBe('limit');
    expect(orderTypeFor('short', 99, 100, 0.1)).toBe('stop');
    expect(orderTypeFor('short', 101, 100, 0.1)).toBe('limit');
    expect(orderTypeFor('long', 100.04, 100, 0.1)).toBe('market');
  });

  it('refuses a stop or a target on the wrong side', () => {
    expect(ticketError(long())).toBeNull();
    expect(ticketError(long({ stop: 100 }))).toContain('מתחת לכניסה');
    expect(ticketError(short({ stop: 99 }))).toContain('מעל הכניסה');
    expect(ticketError(long({ targets: [{ price: 99, fraction: 1 }] }))).toContain('מעל הכניסה');
    expect(ticketError(long({ targets: [{ price: 103, fraction: 0.6 }, { price: 106, fraction: 0.6 }] }))).toContain('100%');
    expect(ticketError(long({ targets: [] }))).toBeNull();
  });
});

describe('filling an order', () => {
  it('waits until the price is reached', () => {
    const r = run({ ticket: long() }, candle(99, 99.9, 98.5, 99.5));
    expect(r.ticket).toBeTruthy();
    expect(r.position).toBeNull();
    expect(r.events).toEqual([]);
  });

  it('fills a buy stop at its price, or at the open after a gap', () => {
    expect(run({ ticket: long() }, candle(99, 101, 98.5, 100.5)).position).toMatchObject({ entry: 100, risk: 2, entryAt: 1000, left: 1 });
    expect(run({ ticket: long() }, candle(101, 102, 100.5, 101.5)).position).toMatchObject({ entry: 101, risk: 3 });
  });

  it('fills a sell limit at its price, or better after a gap', () => {
    const order = short({ type: 'limit' });
    expect(run({ ticket: order }, candle(99, 100.5, 98, 99)).position).toMatchObject({ entry: 100, risk: 2 });
    expect(run({ ticket: order }, candle(101, 101.5, 98, 99)).position).toMatchObject({ entry: 101, risk: 1 });
  });

  it('cancels an order the market opened past', () => {
    expect(run({ ticket: long({ type: 'limit' }) }, candle(97, 97.5, 96, 97)).events[0].type).toBe('cancelled');
    expect(run({ ticket: long() }, candle(107, 108, 106.5, 107)).events[0].type).toBe('cancelled');
  });

  it('counts a stop loss reached in the entry candle', () => {
    const r = run({ ticket: long() }, candle(99, 101, 97.9, 100.5));
    expect(r.events.map((e) => e.type)).toEqual(['filled', 'closed']);
    expect(bankedR(r.position)).toBe(-1);
  });

  it('does not count a high from before a pullback entry as a hit target', () => {
    const order = long({ type: 'limit', targets: [{ price: 103, fraction: 1 }] });
    const r = run({ ticket: order }, candle(104, 105, 99.5, 101));
    expect(r.position.left).toBe(1);
    expect(bestR(r.position)).toBe(0.5); // the close, which is certain
  });

  it('does not count a low from before a breakout entry against the trade', () => {
    const r = run({ ticket: long() }, candle(98.6, 101, 98.5, 100.5));
    expect(worstR(r.position)).toBe(0);
  });
});

describe('leaving a trade', () => {
  const open = () => enterAtMarket(long(), 100, 500);

  it('takes the target', () => {
    const r = run({ position: open() }, candle(100, 103, 99, 102), candle(102, 107, 101, 106.5, 2000));
    expect(r.events).toEqual([{ type: 'closed', reason: 'target', price: 106, at: 2000 }]);
    expect(bankedR(r.position)).toBe(3);
    expect(bestR(r.position)).toBe(3);
    expect(worstR(r.position)).toBe(0.5);
  });

  it('decides for the stop when both are in one candle', () => {
    const r = run({ position: open() }, candle(100, 107, 97, 105));
    expect(r.events[0]).toMatchObject({ reason: 'stop', price: 98 });
    expect(bankedR(r.position)).toBe(-1);
    expect(bestR(r.position)).toBe(0);
  });

  it('leaves at the open after a gap, for worse and for better', () => {
    expect(bankedR(run({ position: open() }, candle(95, 96, 94, 95)).position)).toBe(-2.5);
    // It opened past the target, so the target came before the stop.
    const better = run({ position: open() }, candle(108, 109, 97, 99));
    expect(better.events[0]).toMatchObject({ reason: 'target', price: 108 });
    expect(bankedR(better.position)).toBe(4);
  });

  it('mirrors everything for a short', () => {
    const position = enterAtMarket(short(), 100, 500);
    expect(bankedR(run({ position }, candle(100, 101, 93, 94)).position)).toBe(3);
    expect(bankedR(run({ position }, candle(100, 102.5, 99, 101)).position)).toBe(-1);
    const r = run({ position }, candle(100, 101, 97, 98));
    expect(bestR(r.position)).toBe(1.5);
    expect(worstR(r.position)).toBe(0.5);
  });

  it('closes half at the first target, moves the stop to the entry and lets the rest run', () => {
    const position = enterAtMarket(long({ targets: [{ price: 112, fraction: 0.5 }, { price: 106, fraction: 0.5, toEntry: true }] }), 100, 500);
    const first = run({ position }, candle(100, 107, 101, 106));
    expect(first.events).toEqual([{ type: 'partial', reason: 'target', price: 106, at: 1000 }]);
    expect(first.position).toMatchObject({ left: 0.5, stop: 100 });
    const back = run({ position: first.position }, candle(106, 106, 99, 100));
    expect(back.events[0].reason).toBe('breakeven');
    expect(bankedR(back.position)).toBe(1.5);
    const on = run({ position: first.position }, candle(106, 113, 105, 112));
    expect(bankedR(on.position)).toBe(4.5);
    expect(averageExit(on.position)).toBe(109);
  });

  it('leaves at the entry when the same candle came all the way back', () => {
    const position = enterAtMarket(long({ targets: [{ price: 106, fraction: 0.5, toEntry: true }, { price: 112, fraction: 0.5 }] }), 100, 500);
    const r = run({ position }, candle(100, 107, 99, 99.5));
    expect(r.events.map((e) => `${e.type}:${e.reason}`)).toEqual(['partial:target', 'closed:breakeven']);
    expect(bankedR(r.position)).toBe(1.5);
  });

  it('closes by hand and keeps the plan for what is left', () => {
    const position = enterAtMarket(long({ targets: [{ price: 104, fraction: 0.5 }, { price: 108, fraction: 0.5 }] }), 100, 500);
    const half = closeByHand(position, 0.5, 102, 900);
    expect(half.left).toBe(0.5);
    expect(half.targets.map((t) => t.fraction)).toEqual([0.25, 0.25]);
    const r = run({ position: half }, candle(102, 109, 101, 108));
    expect(r.position.left).toBe(0);
    expect(bankedR(r.position)).toBe(0.5 * 1 + 0.25 * 2 + 0.25 * 4);
    expect(totalR(half, 103)).toBe(0.5 * 1 + 0.5 * 1.5);
    expect(closeByHand(half, 1, 101, 950).left).toBe(0);
  });

  it('names a stop by what it protected', () => {
    const at = (stop) => run({ position: { ...open(), stop } }, candle(stop + 0.5, stop + 1, stop - 1, stop)).events[0].reason;
    expect(at(98)).toBe('stop');
    expect(at(100)).toBe('breakeven');
    expect(at(103)).toBe('trail');
  });

  it('keeps moved lines on the right side of the price', () => {
    expect(stopMoveError(open(), 101, 103)).toBeNull();
    expect(stopMoveError(open(), 103, 103)).toBeTruthy();
    expect(targetsError(open(), [{ price: 104, fraction: 1 }], 103)).toBeNull();
    expect(targetsError(open(), [{ price: 110, fraction: 0.5 }, { price: 103, fraction: 0.5 }], 103)).toContain('כבר עבר');
    expect(stopMoveError(enterAtMarket(short(), 100, 1), 99, 98)).toBeNull();
  });

  it('never closes more than what is open', () => {
    const half = closeByHand(open(), 0.5, 102, 900);
    expect(targetsError(half, [{ price: 104, fraction: 0.5 }], 102)).toBeNull();
    expect(targetsError(half, [{ price: 104, fraction: 0.6 }], 102)).toContain('ממה שנשאר');
    expect(targetsError(half, [{ price: 104, fraction: 0 }], 102)).toBeTruthy();
    // 12.5% twice is shown as 13% twice. That is rounding, not a mistake.
    const quarter = closeByHand(half, 0.5, 102, 950);
    expect(targetsError(quarter, [{ price: 104, fraction: 0.13 }, { price: 106, fraction: 0.13 }], 102)).toBeNull();
  });

  it('leaves no sliver open when the percents were rounded', () => {
    const position = { ...open(), left: 0.125, targets: [{ price: 104, fraction: 0.12 }] };
    const r = run({ position }, candle(102, 105, 101, 104));
    expect(r.position.left).toBe(0);
    expect(r.events[0]).toMatchObject({ type: 'closed', reason: 'target' });
    expect(r.position.exits[0].fraction).toBe(0.125);
  });

  it('never moves the stop back when a target is reached', () => {
    // Trailed to 103 by hand, above the entry, before the first target.
    const targets = [{ price: 106, fraction: 0.5, toEntry: true }, { price: 112, fraction: 0.5 }];
    const up = run({ position: { ...enterAtMarket(long({ targets }), 100, 1), stop: 103 } }, candle(104, 107, 103.5, 106));
    expect(up.position).toMatchObject({ left: 0.5, stop: 103 });
    const down = [{ price: 94, fraction: 0.5, toEntry: true }];
    expect(run({ position: { ...enterAtMarket(short({ targets: down }), 100, 1), stop: 97 } }, candle(96, 96.5, 93, 95)).position.stop).toBe(97);
  });
});

describe('what happened after the exit', () => {
  it('follows the price until the first stop', () => {
    let f = followExit(run({ position: enterAtMarket(long(), 100, 1) }, candle(100, 107, 99, 106)).position);
    expect(followR(f)).toBe(3);
    ({ follow: f } = runFollow(f, candle(106, 111, 104, 110)));
    expect(followR(f)).toBe(5.5);
    const last = runFollow(f, candle(110, 120, 97, 98)); // the high may have come after the stop
    expect(last.done).toBe(true);
    expect(followR(last.follow)).toBe(5.5);
  });
});
