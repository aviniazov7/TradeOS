import { describe, expect, it } from 'vitest';
import {
  buildWhatIfBook, countActiveRules, emptyWhatIfRules, normalizeWhatIfRules, runWhatIf,
  suggestWhatIfRules, whatIfAmounts, whatIfTrust, whatIfWithoutOptions, withoutLabel,
} from './whatIf';
import { computeDashboardStats } from './dashboardStats';

let n = 0;
// Times are written on Israel's clock in winter (UTC+2).
const at = (day, clock) => new Date(`2026-12-${String(day).padStart(2, '0')}T${clock}:00+02:00`);
function trade(day, open, close, pnl, extra = {}) {
  n += 1;
  return {
    id: `t${n}`, pair: 'BTCUSDT', direction: 'long', status: 'closed',
    entryDate: at(day, open), exitDate: typeof close === 'string' ? at(day, close) : close,
    netPnl: pnl, result: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'breakeven', ...extra,
  };
}
const rules = (patch) => ({ ...emptyWhatIfRules(), ...patch });
const run = (trades, patch) => runWhatIf(buildWhatIfBook(trades), rules(patch));
const skippedIds = (result) => result.skipped.map((s) => s.trade.id);

describe('rules that stop the day', () => {
  it('stops after losses in a row, and a new day starts clean', () => {
    const trades = [
      trade(1, '09:00', '09:30', -100), trade(1, '10:00', '10:30', -100), trade(1, '11:00', '11:30', 250),
      trade(2, '09:00', '09:30', -50), trade(2, '10:00', '10:30', 80),
    ];
    const result = run(trades, { lossStreak: { on: true, count: 2 } });
    expect(skippedIds(result)).toEqual([trades[2].id]);
    expect(result.skipped[0]).toMatchObject({ by: 'lossStreak', pnl: 250 });
    expect(result.actual.net).toBe(80);
    expect(result.after.net).toBe(-170);
    expect(result.delta).toBe(-250);
  });

  it('a win between two losses starts the count again, a breakeven does not', () => {
    const win = [trade(1, '09:00', '09:30', -10), trade(1, '10:00', '10:30', 5), trade(1, '11:00', '11:30', -10), trade(1, '12:00', '12:30', 7)];
    expect(run(win, { lossStreak: { on: true, count: 2 } }).skipped).toEqual([]);
    const even = [trade(1, '09:00', '09:30', -10), trade(1, '10:00', '10:30', 0), trade(1, '11:00', '11:30', -10), trade(1, '12:00', '12:30', 7)];
    expect(skippedIds(run(even, { lossStreak: { on: true, count: 2 } }))).toEqual([even[3].id]);
  });

  it('only knows about a loss after that trade has closed', () => {
    const slow = trade(1, '09:00', '13:00', -100);
    const before = trade(1, '10:00', '10:30', -40);
    const after = trade(1, '13:30', '14:00', -60);
    const result = run([after, slow, before], { lossStreak: { on: true, count: 1 } });
    // `before` was opened while the first trade was still running.
    expect(skippedIds(result)).toEqual([after.id]);
  });

  it('a trade the rule skipped cannot switch the rule off again', () => {
    const trades = [trade(1, '09:00', '09:30', -10), trade(1, '10:00', '10:30', 500), trade(1, '11:00', '11:30', -20)];
    expect(skippedIds(run(trades, { lossStreak: { on: true, count: 1 } }))).toEqual([trades[1].id, trades[2].id]);
  });

  it('a trade that closes after midnight counts for the day it closed', () => {
    const night = trade(1, '22:00', at(2, '01:00'), -100);
    const morning = trade(2, '09:00', '09:30', 40);
    expect(skippedIds(run([night, morning], { lossStreak: { on: true, count: 1 } }))).toEqual([morning.id]);
  });

  it('stops at the daily loss itself, like the journal alert, and wins offset losses', () => {
    const trades = [trade(1, '09:00', '09:30', -300), trade(1, '10:00', '10:30', 100), trade(1, '11:00', '11:30', 1), trade(1, '12:00', '12:30', -1), trade(1, '13:00', '13:30', 9)];
    expect(skippedIds(run(trades, { dayLoss: { on: true, amount: 200 } }))).toEqual([]
      .concat(trades[1].id, trades[2].id, trades[3].id, trades[4].id));
    expect(skippedIds(run(trades, { dayLoss: { on: true, amount: 300.01 } }))).toEqual([]);
  });

  it('stops after a daily profit', () => {
    const trades = [trade(1, '09:00', '09:30', 200), trade(1, '10:00', '10:30', -80)];
    expect(run(trades, { dayWin: { on: true, amount: 200 } })).toMatchObject({ delta: 80 });
    expect(run(trades, { dayWin: { on: true, amount: 201 } })).toMatchObject({ delta: 0 });
  });

  it('counts the trades that were taken, by the day they were opened', () => {
    const trades = [trade(1, '09:00', '12:00', 1), trade(1, '09:10', '12:00', 2), trade(1, '09:20', '12:00', 4), trade(2, '09:00', '10:00', 8)];
    const result = run(trades, { dayTrades: { on: true, count: 2 } });
    expect(skippedIds(result)).toEqual([trades[2].id]);
  });

  it('uses the day in Israel, not the day in UTC', () => {
    // 22:30 and 23:30 UTC on the 1st are 00:30 and 01:30 on the 2nd in Israel.
    const trades = [
      trade(1, '20:00', '20:30', -10),
      trade(1, '09:00', '09:30', -5, { entryDate: new Date('2026-12-01T22:30:00Z'), exitDate: new Date('2026-12-01T23:00:00Z') }),
      trade(1, '09:00', '09:30', 5, { entryDate: new Date('2026-12-01T23:30:00Z'), exitDate: new Date('2026-12-01T23:45:00Z') }),
    ];
    expect(skippedIds(run(trades, { lossStreak: { on: true, count: 2 } }))).toEqual([]);
    expect(skippedIds(run(trades, { lossStreak: { on: true, count: 1 } }))).toEqual([trades[2].id]);
  });

  it('follows the clock change', () => {
    // Israel moved to UTC+3 on 27/03/2026 at 02:00. 20:30 UTC is 22:30 before, 23:30 after.
    const open = (iso) => ({ ...trade(1, '09:00', '09:30', 1), entryDate: new Date(iso), exitDate: new Date(iso) });
    const result = run([open('2026-03-26T20:30:00Z'), open('2026-03-27T20:30:00Z'), open('2026-03-27T07:30:00Z')], { hours: { on: true, start: '10:00', end: '23:00' } });
    expect(result.skipped.map((s) => s.trade.entryDate.toISOString())).toEqual(['2026-03-27T20:30:00.000Z']);
  });
});

describe('hours', () => {
  it('keeps the start, drops the end, and can cross midnight', () => {
    const trades = [trade(1, '08:59', '10:00', 1), trade(1, '09:00', '10:00', 1), trade(1, '17:59', '18:30', 1), trade(1, '18:00', '18:30', 1)];
    expect(skippedIds(run(trades, { hours: { on: true, start: '09:00', end: '18:00' } }))).toEqual([trades[0].id, trades[3].id]);
    expect(skippedIds(run(trades, { hours: { on: true, start: '18:00', end: '09:00' } }))).toEqual([trades[1].id, trades[2].id]);
  });

  it('a window with two equal ends is not a rule', () => {
    const result = run([trade(1, '08:00', '09:00', 1)], { hours: { on: true, start: '09:00', end: '09:00' } });
    expect(result).toMatchObject({ active: 0, delta: 0, skipped: [] });
  });
});

describe('trades without an hour', () => {
  it('are never judged by order or hours, and are counted', () => {
    const dateOnly = (day, pnl) => ({ ...trade(day, '00:00', '00:00', pnl) });
    const utcDate = { ...trade(3, '09:00', '09:30', -4), entryDate: new Date('2026-12-03'), exitDate: new Date('2026-12-03') };
    const trades = [dateOnly(1, -10), dateOnly(1, -20), dateOnly(1, -30), utcDate, trade(1, '11:00', '11:30', 5)];
    const result = run(trades, { lossStreak: { on: true, count: 1 }, hours: { on: true, start: '10:00', end: '12:00' } });
    expect(result.skipped).toEqual([]);
    expect(result.noClock).toBe(4);
    // Leaving out an asset does not need an hour, so it says nothing about hours.
    expect(run(trades, { without: [{ by: 'pair', value: 'BTCUSDT' }] })).toMatchObject({ noClock: 0, after: { trades: 0, net: 0 } });
  });
});

describe('rules about the stop and the size', () => {
  const risky = (day, pnl, extra) => trade(day, '09:00', '10:00', pnl, { entryPrice: 100, originalStopLoss: 90, stopLoss: 90, quantity: 10, fees: 5, ...extra });

  it('brings a loss that ran past the stop back to 1R and its fees', () => {
    const past = risky(1, -260);
    const near = risky(2, -112);
    const noStop = trade(3, '09:00', '10:00', -900);
    const result = run([past, near, noStop], { stop: { on: true } });
    expect(result.changed).toEqual([{ trade: past, from: -260, to: -105, day: '2026-12-01' }]);
    expect(result.delta).toBe(155);
    expect(result.noStop).toBe(1);
  });

  it('a stop that was moved is measured against the first one', () => {
    const moved = risky(1, -300, { stopLoss: 60 });
    expect(run([moved], { stop: { on: true } }).after.net).toBe(-105);
  });

  it('puts the same risk on every trade', () => {
    const trades = [risky(1, 200), risky(2, -50, { quantity: 5 }), trade(3, '09:00', '10:00', 7)];
    const result = run(trades, { fixedRisk: { on: true, amount: 200 } });
    // +2R and -1R at $200, and the trade with no stop as it was.
    expect(result.after.net).toBe(400 - 200 + 7);
    expect(result.noStop).toBe(1);
  });

  it('holds the stop first and then sets the size', () => {
    const result = run([risky(1, -260)], { stop: { on: true }, fixedRisk: { on: true, amount: 50 } });
    expect(result.after.net).toBe(-52.5);
  });

  it('the day limits see the money the rules would have made', () => {
    const trades = [risky(1, -260), trade(1, '11:00', '11:30', 40)];
    expect(skippedIds(run(trades, { dayLoss: { on: true, amount: 200 } }))).toEqual([trades[1].id]);
    expect(skippedIds(run(trades, { dayLoss: { on: true, amount: 200 }, stop: { on: true } }))).toEqual([]);
  });
});

describe('leaving something out', () => {
  const trades = [
    trade(1, '09:00', '10:00', -50, { pair: 'XAUUSD', strategy: 'Breakout', tags: ['fomo'], mistakes: ['moved_sl'] }),
    trade(2, '19:00', '20:00', 30, { pair: 'XAUUSD', direction: 'short', timeframe: '5m' }),
    trade(4, '09:00', '10:00', 20, { trigger: 'spring' }),
  ];

  it('removes every trade that has it, and several can be on together', () => {
    expect(run(trades, { without: [{ by: 'pair', value: 'XAUUSD' }] })).toMatchObject({ delta: 20, after: { trades: 1, net: 20 } });
    expect(run(trades, { without: [{ by: 'weekday', value: '5' }, { by: 'mistake', value: 'moved_sl' }] })).toMatchObject({ active: 2, after: { trades: 1, net: 30 } });
    expect(run(trades, { without: [{ by: 'session', value: 'New York' }] }).skipped).toHaveLength(1);
  });

  it('lists what can be left out with its own money, worst first', () => {
    const groups = Object.fromEntries(whatIfWithoutOptions(buildWhatIfBook(trades)).map((g) => [g.by, g.values]));
    expect(groups.pair).toEqual([
      { by: 'pair', value: 'XAUUSD', label: 'XAUUSD', trades: 2, pnl: -20 },
      { by: 'pair', value: 'BTCUSDT', label: 'BTCUSDT', trades: 1, pnl: 20 },
    ]);
    expect(groups.weekday.map((v) => v.label)).toEqual(['שלישי', 'שישי', 'רביעי']);
    expect(groups.setup).toEqual([{ by: 'setup', value: 'Spring', label: 'Spring', trades: 1, pnl: 20 }]);
  });

  it('does not offer something that every trade has', () => {
    const same = [trade(1, '09:00', '10:00', -5), trade(1, '11:00', '12:00', -5)];
    expect(whatIfWithoutOptions(buildWhatIfBook(same)).some((g) => g.by === 'pair')).toBe(false);
  });

  it('names a rule in words', () => {
    expect(withoutLabel({ by: 'pair', value: 'XAUUSD' })).toBe('בלי XAUUSD');
    expect(withoutLabel({ by: 'weekday', value: '5' })).toBe('בלי יום שישי');
    expect(withoutLabel({ by: 'direction', value: 'short' })).toBe('בלי שורט');
    expect(withoutLabel({ by: 'mistake', value: 'fomo_entry' })).toBe('בלי הטעות כניסה מפומו');
  });
});

describe('the comparison', () => {
  // A deterministic mix: two assets, uneven sizes, breakevens and an open trade.
  const mix = Array.from({ length: 60 }, (_, i) => trade(1 + (i % 20), `${String(8 + Math.floor(i / 20) * 3).padStart(2, '0')}:15`, `${String(9 + Math.floor(i / 20) * 3).padStart(2, '0')}:40`,
    i % 11 === 0 ? 0 : (i % 3 === 0 ? 1 : -1) * (13.37 + (i * 7) % 90) * (i % 3 === 0 ? 2.1 : 1), { pair: i % 4 ? 'BTCUSDT' : 'XAUUSD' }));
  const withOpen = [...mix, { id: 'open', status: 'open', pair: 'BTCUSDT', entryDate: at(3, '10:00'), netPnl: 999 }];

  it('the "in practice" side is the statistics page, number by number', () => {
    const { actual } = run(withOpen, {});
    const stats = computeDashboardStats(withOpen, 0, 'all');
    expect(actual.trades).toBe(stats.totalTrades);
    expect(actual.net).toBeCloseTo(stats.totalPnL, 2);
    expect(actual.winRate).toBeCloseTo(stats.winRate, 6);
    expect(actual.profitFactor).toBeCloseTo(stats.profitFactor, 6);
    expect(actual.maxDrawdown).toBeCloseTo(stats.maxDrawdownAbsolute, 2);
  });

  it('nothing changes while no rule is on', () => {
    const result = run(withOpen, {});
    expect(result).toMatchObject({ active: 0, delta: 0, affected: 0, halves: [0, 0] });
    expect(result.after).toEqual(result.actual);
    expect(whatIfTrust(result)).toBe('none');
  });

  it('the two halves add up to the difference, and so do the skipped trades', () => {
    const result = run(withOpen, { without: [{ by: 'pair', value: 'XAUUSD' }] });
    // Each half is rounded to a cent on its own.
    expect(result.halves[0] + result.halves[1]).toBeCloseTo(result.delta, 1);
    expect(result.skipped.reduce((s, x) => s - x.pnl, 0)).toBeCloseTo(result.delta, 2);
  });

  it('the lines end where the totals end, with one point a day', () => {
    const result = run(withOpen, { dayTrades: { on: true, count: 1 } });
    expect(result.curve).toHaveLength(20);
    expect(result.curve.at(-1)).toMatchObject({ actual: result.actual.net, rules: result.after.net });
  });

  it('a few days show one point per trade', () => {
    const few = [trade(1, '09:00', '10:00', 5), trade(1, '11:00', '12:00', -2), trade(2, '09:00', '10:00', 4)];
    expect(run(few, {}).curve.map((p) => p.actual)).toEqual([5, 3, 7]);
  });

  it('says how far a result can be trusted', () => {
    expect(whatIfTrust({ affected: 3, delta: 50, halves: [20, 30] })).toBe('few');
    expect(whatIfTrust({ affected: 9, delta: 50, halves: [20, 30] })).toBe('both');
    expect(whatIfTrust({ affected: 9, delta: 50, halves: [-10, 60] })).toBe('one');
    expect(whatIfTrust({ affected: 9, delta: -50, halves: [-20, -30] })).toBe('both');
  });

  it('survives an empty journal and broken rows', () => {
    expect(run([], { lossStreak: { on: true, count: 1 } })).toMatchObject({ delta: 0, curve: [] });
    const broken = [{ status: 'closed', netPnl: 'x' }, { status: 'closed', entryDate: 'nope', netPnl: '12' }, null];
    expect(run(broken, { lossStreak: { on: true, count: 1 }, stop: { on: true } }).actual).toMatchObject({ trades: 2, net: 12 });
  });
});

describe('suggestions', () => {
  // Gold loses all the way through; the rest makes money.
  const book = (goldPnl) => buildWhatIfBook(Array.from({ length: 40 }, (_, i) => (i % 4 === 0
    ? trade(1 + (i % 20), '09:15', '10:00', goldPnl(i), { pair: 'XAUUSD' })
    : trade(1 + (i % 20), '12:15', '13:00', i % 2 ? 60 : -30))));

  it('finds what costs money in both halves', () => {
    const [first] = suggestWhatIfRules(book(() => -80));
    expect(first).toEqual({ kind: 'pair', patch: { without: [{ by: 'pair', value: 'XAUUSD' }] }, delta: 800, skipped: 10, changed: 0 });
  });

  it('says nothing about a loss that happened in one half only', () => {
    const lateLoss = book((i) => (i % 20 >= 10 ? -400 : 90));
    expect(suggestWhatIfRules(lateLoss).filter((s) => s.kind === 'pair')).toEqual([]);
  });

  it('does not answer "trade less" to an account that loses evenly', () => {
    const even = buildWhatIfBook(Array.from({ length: 60 }, (_, i) => trade(1 + (i % 20), `${10 + Math.floor(i / 20) * 2}:15`, `${11 + Math.floor(i / 20) * 2}:00`, -10)));
    expect(suggestWhatIfRules(even)).toEqual([]);
  });

  it('waits for enough trades', () => {
    expect(suggestWhatIfRules(buildWhatIfBook(Array.from({ length: 19 }, (_, i) => trade(1 + i, '09:15', '10:00', i % 3 ? 20 : -90, { pair: i % 3 ? 'BTCUSDT' : 'XAUUSD' }))))).toEqual([]);
  });

  it('gives each kind once and never the same trades twice', () => {
    const both = buildWhatIfBook(Array.from({ length: 40 }, (_, i) => trade(1 + (i % 20), '09:15', '10:00', i % 4 ? 60 : -80, { pair: i % 4 ? 'BTCUSDT' : 'XAUUSD', strategy: i % 4 ? 'A' : 'B' })));
    const found = suggestWhatIfRules(both, 20);
    expect(new Set(found.map((s) => s.kind)).size).toBe(found.length);
    // Gold and strategy B are the same ten trades, so they are said once.
    expect(found.filter((s) => s.kind === 'pair' || s.kind === 'strategy')).toHaveLength(1);
  });

  it('the money it promises is the money the full comparison shows', () => {
    const b = book((i) => -40 - i);
    for (const s of suggestWhatIfRules(b)) expect(runWhatIf(b, rules(s.patch)).delta).toBe(s.delta);
  });

  it('starts the amounts from the trader\'s own average loss, win and risk', () => {
    const trades = [trade(1, '09:00', '10:00', -96, { entryPrice: 100, stopLoss: 90, quantity: 9.7 }), trade(1, '11:00', '12:00', 150)];
    expect(whatIfAmounts(buildWhatIfBook(trades))).toMatchObject({ dayLoss: 200, dayWin: 300, fixedRisk: 97 });
    expect(whatIfAmounts(buildWhatIfBook([]))).toMatchObject({ dayLoss: 100, dayWin: 100, fixedRisk: 50 });
  });
});

describe('saved rules', () => {
  it('come back as they were', () => {
    const saved = rules({ lossStreak: { on: true, count: 3 }, hours: { on: true, start: '08:30', end: '16:00' }, without: [{ by: 'pair', value: 'XAUUSD' }] });
    expect(normalizeWhatIfRules(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(countActiveRules(saved)).toBe(3);
  });

  it('a broken save is an empty form', () => {
    for (const bad of [null, 'x', 5, [], {}]) expect(normalizeWhatIfRules(bad)).toEqual(emptyWhatIfRules());
    expect(normalizeWhatIfRules({
      lossStreak: { on: 'yes', count: -2 }, dayLoss: { on: true, amount: 'abc' }, hours: { start: '99:99' },
      without: [{ by: 'nope', value: 'x' }, { by: 'pair', value: '' }, { by: 'pair', value: 'A' }, { by: 'pair', value: 'A' }, null],
    })).toEqual(rules({ dayLoss: { on: true, amount: null }, without: [{ by: 'pair', value: 'A' }] }));
  });

  it('a switch that is on with no amount is not a rule yet', () => {
    expect(countActiveRules(rules({ dayLoss: { on: true, amount: null }, fixedRisk: { on: true, amount: 0 } }))).toBe(0);
  });
});
