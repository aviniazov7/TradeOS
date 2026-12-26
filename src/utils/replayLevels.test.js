import { describe, expect, it } from 'vitest';
import { localTimeAfter, replayLevels } from './replayLevels';

const utc = (text) => Date.parse(`${text}Z`);
const HALF = 30 * 60000;
const bars = (from, to, price) => {
  const out = [];
  for (let t = utc(from); t < utc(to); t += HALF) out.push({ t, o: price, h: price + 1, l: price - 1, c: price });
  return out;
};
const localMinutes = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };

describe('levels marked for the day', () => {
  // Gold: the day opens at 23:00 UTC in winter.
  const thursday = bars('2026-11-11T23:00', '2026-11-12T22:00', 100);
  const friday = bars('2026-11-12T23:00', '2026-11-13T22:00', 110);
  const saturday = bars('2026-11-14T10:00', '2026-11-14T12:00', 500);
  const monday = [...bars('2026-11-15T23:00', '2026-11-16T10:00', 120), ...bars('2026-11-16T10:00', '2026-11-16T15:00', 130)];

  it('takes yesterday from the last trading day', () => {
    const clock = utc('2026-11-13T15:00');
    const seen = [...thursday, ...friday].filter((c) => c.t < clock);
    expect(replayLevels(seen, clock, 'metal', 900).previous).toEqual({ high: 101, low: 99, from: utc('2026-11-11T23:00'), to: utc('2026-11-12T23:00') });
  });

  it('skips weekend trading on an exchange when it looks for Monday\'s yesterday', () => {
    const clock = utc('2026-11-16T12:00');
    const seen = [...friday, ...saturday, ...monday].filter((c) => c.t < clock);
    expect(replayLevels(seen, clock, 'metal', 900).previous).toMatchObject({ high: 111, low: 109 });
  });

  it('grows today\'s range until the set hour and then keeps it', () => {
    const cut = localMinutes(utc('2026-11-16T10:00'));
    const at = (text) => replayLevels([...friday, ...monday].filter((c) => c.t < utc(text)), utc(text), 'metal', cut).today;
    expect(at('2026-11-16T09:00')).toMatchObject({ high: 121, low: 119, fixed: false });
    expect(at('2026-11-16T14:00')).toMatchObject({ high: 121, low: 119, fixed: true, from: utc('2026-11-15T23:00'), to: utc('2026-11-16T10:00') });
  });

  it('has nothing to mark at the open of the first day', () => {
    expect(replayLevels([], utc('2026-11-16T09:00'), 'metal', 900)).toEqual({ previous: null, today: null });
  });

  it('finds the next time the local clock shows an hour', () => {
    const from = utc('2026-11-16T09:00');
    const same = localTimeAfter(from, localMinutes(from));
    expect(same - from).toBe(24 * 3600000);
    expect(localTimeAfter(from, (localMinutes(from) + 60) % 1440) - from).toBe(3600000);
  });
});
