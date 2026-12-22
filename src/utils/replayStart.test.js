import { describe, expect, it } from 'vitest';
import { DAY_MS, resolveReplayMarket } from './replayMarket';
import { defaultStart, firstStart, randomStart } from './replayStart';

const now = new Date(2026, 11, 22, 10).getTime();
const gold = resolveReplayMarket('XAUUSD');
const coin = resolveReplayMarket('BTCUSDT');

describe('where a replay starts', () => {
  it('starts a month ago at the chosen hour, on a day with trading', () => {
    // 22/11/2026 is a Sunday.
    expect(new Date(defaultStart(coin, 900, now))).toEqual(new Date(2026, 10, 22, 15));
    expect(new Date(defaultStart(gold, 930, now))).toEqual(new Date(2026, 10, 20, 15, 30));
  });

  it('knows the first day the free history covers', () => {
    expect((now - firstStart(gold, ['5m', '4H'], now)) / DAY_MS).toBeLessThan(60);
    expect((now - firstStart(gold, ['1H', '4H'], now)) / DAY_MS).toBeGreaterThan(700);
    expect(firstStart(coin, ['5m'], now)).toBeNull();
  });

  it('picks a random open day inside the history', () => {
    for (let i = 0; i < 40; i += 1) {
      const at = randomStart({ market: gold, timeframes: ['5m'], minutes: 900, now, random: () => i / 40 });
      const d = new Date(at);
      expect(at).toBeGreaterThan(firstStart(gold, ['5m'], now));
      expect(at).toBeLessThan(now - 3 * DAY_MS);
      expect([0, 6]).not.toContain(d.getDay());
      expect(d.getHours()).toBe(15);
    }
    expect(now - randomStart({ market: coin, timeframes: ['5m'], minutes: 900, now, random: () => 0 })).toBeGreaterThan(1000 * DAY_MS);
  });
});
