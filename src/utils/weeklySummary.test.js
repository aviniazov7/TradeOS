import { describe, expect, it } from 'vitest';
import {
  WEEKLY_TRADE_FIELDS, buildWeeklySummary, fullWeeksSince, weeklyFollowUp, weeksWithTrades,
} from './weeklySummary';
import { tradesInDollars } from './tradeCurrency';

// Winter clock: Israel is UTC+2. The week is 13/12/2026 (Sunday) to 19/12/2026.
const WEEK = '2026-12-13';
const TODAY = '2026-12-21';

const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
let seq = 0;
function trade(day, pnl, more = {}) {
  seq += 1;
  const { open = '12:00', close = '12:30', ...fields } = more;
  return {
    id: `t${seq}`, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London',
    strategy: 'Breakout', stopLoss: 90, entryPrice: 100, riskAmount: 100,
    result: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'breakeven', netPnl: pnl,
    entryDate: il(day, open), exitDate: il(day, close), ...fields,
  };
}
const summary = (trades, options = {}) => buildWeeklySummary(trades, { week: WEEK, today: TODAY, ...options });
const followUp = (trades) => weeklyFollowUp(trades, { week: WEEK });
const names = (rows) => rows.map((r) => `${r.by}:${r.value} ${r.net}`);

describe('which week a trade belongs to', () => {
  it('goes by the closing day on Israel\'s clock, Sunday to Saturday', () => {
    const s = summary([
      trade('2026-12-13', 10, { open: '00:05', close: '00:10' }),
      trade('2026-12-18', 20, { exitDate: il('2026-12-19', '23:59') }),
      // Still Saturday in UTC, already Sunday in Israel.
      trade('2026-12-19', 40, { exitDate: il('2026-12-20', '00:01') }),
      trade('2026-12-12', 80, { close: '23:59' }),
    ]);
    expect(s.trades).toBe(2);
    expect(s.net).toBe(30);
    expect(s.previous).toMatchObject({ trades: 1, net: 80 });
    expect(s.days.map((d) => d.net)).toEqual([10, 0, 0, 0, 0, 0, 20]);
    expect(s.days[6]).toEqual({ day: '2026-12-19', trades: 1, net: 20 });
  });

  it('uses the entry day when there is no closing date, and reads every date shape', () => {
    const s = summary([
      trade('2026-12-14', 5, { exitDate: null }),
      trade('2026-12-14', 6, { exitDate: { toDate: () => il('2026-12-15') } }),
      trade('2026-12-14', 7, { exitDate: '2026-12-16T10:00:00.000Z' }),
    ]);
    expect(s.days.map((d) => d.net)).toEqual([0, 5, 6, 7, 0, 0, 0]);
  });

  it('leaves out open and partial trades, and trades with no date at all', () => {
    const s = summary([
      trade('2026-12-14', 5),
      trade('2026-12-14', 50, { status: 'open' }),
      trade('2026-12-14', 50, { status: 'partial' }),
      trade('2026-12-14', 50, { entryDate: null, exitDate: null }),
      null,
    ]);
    expect(s).toMatchObject({ trades: 1, net: 5 });
  });

  it('sums an unfinished week up to today', () => {
    const list = [trade('2026-12-14', 5)];
    expect(summary(list)).toMatchObject({ through: '2026-12-19', finished: true });
    expect(summary(list, { today: '2026-12-17' })).toMatchObject({ through: '2026-12-17', finished: false });
    expect(summary(list, { today: '2026-12-19' })).toMatchObject({ through: '2026-12-19', finished: false });
  });

  it('lists the weeks that have closed trades', () => {
    expect(weeksWithTrades([
      trade('2026-12-14', 5), trade('2026-12-02', 5), trade('2026-12-19', 5), trade('2026-11-01', 5, { status: 'open' }), null,
    ])).toEqual(['2026-11-29', '2026-12-13']);
    expect(weeksWithTrades(null)).toEqual([]);
  });
});

describe('totals', () => {
  it('counts money like the rest of the site: a trade that is not in dollars adds none', () => {
    const s = summary([
      trade('2026-12-14', 100), trade('2026-12-15', -40), trade('2026-12-15', 0),
      trade('2026-12-16', 9000, { contract: { currency: 'JPY' } }),
    ]);
    expect(s).toMatchObject({ trades: 4, wins: 2, losses: 1, net: 60 });
    expect(Math.round(s.winRate)).toBe(67);
    expect(s.best).toMatchObject({ pair: 'BTCUSDT', money: 100 });
    expect(s.worst).toMatchObject({ money: -40 });
  });

  it('has no best trade in a week of losses and no worst one in a week of wins', () => {
    expect(summary([trade('2026-12-14', -5)]).best).toBeNull();
    expect(summary([trade('2026-12-14', 5)]).worst).toBeNull();
  });

  it('is empty but complete for a week without trades', () => {
    const s = summary([trade('2026-12-01', 5)]);
    expect(s).toMatchObject({ trades: 0, net: 0, windowTrades: 1, worked: [], cost: [], improve: null });
    expect(s.days).toHaveLength(7);
    expect(summary([]).windowTrades).toBe(0);
    expect(summary(undefined).trades).toBe(0);
  });
});

describe('what worked and what cost money', () => {
  it('names the strongest group of each kind, biggest first', () => {
    const s = summary([
      trade('2026-12-13', 100, { session: 'London', strategy: 'Breakout' }),
      trade('2026-12-14', 120, { session: 'London', strategy: 'Pullback' }),
      trade('2026-12-15', 60, { session: 'New York', strategy: 'Breakout', pair: 'ETHUSDT' }),
      trade('2026-12-16', -70, { session: 'Asia', strategy: 'Reversal', pair: 'XAUUSD', direction: 'short' }),
      trade('2026-12-16', -90, { session: 'Asia', strategy: 'Reversal', pair: 'XAUUSD', direction: 'short' }),
    ]);
    expect(names(s.worked)).toEqual(['direction:long 280', 'pair:BTCUSDT 220', 'strategy:Breakout 160']);
    // The two losing trades share everything, so they are one row and not four.
    expect(names(s.cost)).toEqual(['strategy:Reversal -160']);
    expect(s.cost[0]).toMatchObject({ trades: 2, wins: 0, losses: 2, winRate: 0 });
  });

  it('never uses a group that holds the whole week, or a group of one', () => {
    const s = summary([trade('2026-12-14', 50), trade('2026-12-15', -20), trade('2026-12-16', 30, { pair: 'SOLUSDT' })]);
    // Same strategy, session and side all week. Only the pairs differ.
    expect(names(s.worked)).toEqual(['trade:BTCUSDT 50', 'pair:BTCUSDT 30']);
    expect(names(s.cost)).toEqual(['trade:BTCUSDT -20']);
  });

  it('gives one big trade its own row when it moved more than any group', () => {
    const s = summary([
      trade('2026-12-13', 900, { pair: 'SOLUSDT', session: 'Asia', strategy: 'News', direction: 'short' }),
      trade('2026-12-14', 30), trade('2026-12-15', 35), trade('2026-12-16', -20, { pair: 'ETHUSDT' }),
    ]);
    expect(names(s.worked)[0]).toBe('trade:SOLUSDT 900');
    // 65 dollars beside 900 is noise.
    expect(s.worked).toHaveLength(1);
  });

  it('always has a row for a mistake the trader marked, in its place by cost', () => {
    const fomo = trade('2026-12-15', -40, { mistakes: ['fomo_entry'], pair: 'SOLUSDT' });
    const wins = [trade('2026-12-13', 100), trade('2026-12-14', 120)];
    const gold = [trade('2026-12-16', -200, { pair: 'XAUUSD' }), trade('2026-12-17', -210, { pair: 'XAUUSD' })];
    expect(names(summary([...wins, fomo, ...gold]).cost)).toEqual(['pair:XAUUSD -410', 'mistake:fomo_entry -40']);
    // Three bigger rows do not push it out.
    const s = summary([
      ...wins, fomo,
      trade('2026-12-16', -200, { pair: 'XAUUSD', strategy: 'Range', session: 'Asia', direction: 'short' }),
      trade('2026-12-16', -210, { pair: 'XAUUSD', strategy: 'News', session: 'New York' }),
      trade('2026-12-17', -190, { pair: 'ETHUSDT', strategy: 'Range', session: 'New York' }),
    ]);
    expect(names(s.cost)).toEqual(['pair:XAUUSD -410', 'session:New York -400', 'mistake:fomo_entry -40']);
  });

  it('leads with the big loss and not with the small one that has a mistake on it', () => {
    const s = summary([
      trade('2026-12-14', -80, { pair: 'ADAUSDT' }),
      trade('2026-12-15', -6, { pair: 'SOLUSDT', mistakes: ['no patience'] }),
    ]);
    expect(names(s.cost)).toEqual(['trade:ADAUSDT -80', 'mistake:no patience -6']);
  });

  it('knows whether a trade is behind more than one row', () => {
    const gold = { pair: 'XAUUSD', strategy: 'Range' };
    const apart = summary([trade('2026-12-13', -25, { pair: 'ADAUSDT' }), trade('2026-12-14', -20, { mistakes: ['fomo_entry'] })]);
    expect(apart.cost).toHaveLength(2);
    expect(apart.shared).toEqual({ worked: false, cost: false });
    const both = summary([trade('2026-12-13', -25, gold), trade('2026-12-14', -20, { ...gold, mistakes: ['fomo_entry'] }), trade('2026-12-15', 9)]);
    expect(names(both.cost)).toEqual(['strategy:Range -45', 'mistake:fomo_entry -20']);
    expect(both.shared).toEqual({ worked: false, cost: true });
  });

  it('does not blame a mistake that ended in profit', () => {
    const s = summary([trade('2026-12-13', 100, { mistakes: 'early_exit' }), trade('2026-12-14', 10)]);
    expect(s.cost).toEqual([]);
  });

  it('is empty on the side that has nothing', () => {
    expect(summary([trade('2026-12-14', 50), trade('2026-12-15', 20)]).cost).toEqual([]);
    expect(summary([trade('2026-12-14', -50)]).worked).toEqual([]);
  });
});

// Two losses that close before noon, then one more trade the same day.
const badDay = (day, last = -50, more = {}) => [
  trade(day, -10, { open: '09:00', close: '09:30' }),
  trade(day, -10, { open: '10:00', close: '10:30' }),
  trade(day, last, { open: '11:00', close: '11:30', ...more }),
];
const goodDay = (day) => [trade(day, 90, { open: '09:00', close: '09:30' }), trade(day, 80, { open: '10:00', close: '10:30' })];

describe('one thing to improve: habits', () => {
  it('finds trades opened after two losses in a row, in a habit that repeats', () => {
    const s = summary([
      ...badDay('2026-12-14', -50), ...badDay('2026-12-15', -70),
      ...badDay('2026-12-07', -40), ...badDay('2026-12-08', -30), ...badDay('2026-12-01', -60),
      ...goodDay('2026-12-16'), ...goodDay('2026-12-09'),
    ]);
    expect(s.improve).toMatchObject({
      kind: 'afterLosses', value: 2, repeats: true,
      week: { trades: 2, money: -120 }, window: { trades: 5, money: -250, badWeeks: 3, activeWeeks: 3 },
    });
    // The trades behind the number, the most expensive first.
    expect(s.improve.list.map((t) => t.money)).toEqual([-70, -50]);
    expect(s.improve.list[0]).toMatchObject({ pair: 'BTCUSDT', direction: 'long', at: il('2026-12-15', '11:00').getTime(), timed: true, closed: '2026-12-15' });
  });

  it('counts only losses that had already closed at the moment of entry', () => {
    const open = { open: '09:10', close: '11:30' };
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01', '2026-12-02'];
    const s = summary(days.flatMap((day) => badDay(day, -50, open)));
    expect(s.improve.kind).not.toBe('afterLosses');
  });

  it('does not judge order for an import that has dates without hours', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01', '2026-12-02'];
    const s = summary(days.flatMap((day) => badDay(day).map((t) => ({ ...t, entryDate: il(day, '00:00'), exitDate: il(day, '00:00') }))));
    expect(s.improve.kind).not.toBe('afterLosses');
  });

  it('for a broken stop counts only what was lost beyond the plan', () => {
    const past = (day) => trade(day, -160, { fees: 3, open: '09:00', close: '09:30' });
    const slip = (day) => trade(day, -105, { fees: 3, open: '15:00', close: '15:30' });
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01'];
    const wins = ['2026-12-16', '2026-12-09', '2026-12-02'].flatMap(goodDay);
    const s = summary([...days.map(past), ...days.map(slip), ...wins]);
    expect(s.improve).toMatchObject({ kind: 'stop', week: { trades: 2, money: -114 }, window: { trades: 5, money: -285 } });
  });

  it('measures overtrading against the trader\'s own day, never below three', () => {
    const at = (h) => ({ open: `${h}:00`, close: `${h}:30` });
    // Four trades: win, loss, win, loss. The fourth is one too many.
    const day = (d) => [trade(d, 40, at('09')), trade(d, -10, at('10')), trade(d, 40, at('11')), trade(d, -60, at('12'))];
    const quiet = ['2026-12-16', '2026-12-17', '2026-12-09', '2026-12-10', '2026-12-03', '2026-12-04', '2026-11-26'].map((d) => trade(d, 30, at('09')));
    const s = summary([...['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01'].flatMap(day), ...quiet]);
    expect(s.improve).toMatchObject({ kind: 'overtrading', value: 3, week: { trades: 2, money: -120 }, window: { trades: 5, money: -300 } });
    // Someone who takes four trades every day is not overtrading on the fourth.
    const busy = summary(['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01'].flatMap(day));
    expect(busy.improve.kind).not.toBe('overtrading');
  });

  it('points at trades without a stop only when the trader usually has one', () => {
    const bare = { stopLoss: 0, originalStopLoss: null, riskAmount: 0 };
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01'];
    const withStop = ['2026-12-16', '2026-12-17', '2026-12-09', '2026-12-10', '2026-12-02', '2026-12-03'].map((d) => trade(d, 20));
    expect(summary([...days.map((d) => trade(d, -30, bare)), ...withStop]).improve)
      .toMatchObject({ kind: 'noStop', week: { trades: 2, money: -60 }, window: { trades: 5, money: -150 } });
    const never = summary([...days, '2026-12-16', '2026-12-17'].map((d, i) => trade(d, i > 4 ? 20 : -30, bare)));
    expect(never.improve).toMatchObject({ kind: 'missingStop', week: { trades: 4, money: 0 }, window: null });
  });

  it('needs three trades with the same marked mistake over two weeks to call it a habit', () => {
    const fomo = { mistakes: ['fomo_entry'] };
    const rest = ['2026-12-16', '2026-12-09', '2026-12-02'].flatMap(goodDay);
    expect(summary([trade('2026-12-14', -40, fomo), trade('2026-12-07', -30, fomo), trade('2026-12-01', -20, fomo), ...rest]).improve)
      .toMatchObject({ kind: 'mistake', value: 'fomo_entry', repeats: true, window: { trades: 3, money: -90 } });
    // Marked once: it is still this week's one thing, but not a habit.
    expect(summary([trade('2026-12-14', -40, fomo), ...rest]).improve)
      .toMatchObject({ kind: 'mistake', value: 'fomo_entry', repeats: false, week: { trades: 1, money: -40 } });
  });

  it('stays quiet when the habit did not happen this week, or paid', () => {
    const past = [...badDay('2026-12-07'), ...badDay('2026-12-08'), ...badDay('2026-12-01'), ...badDay('2026-12-02'), ...badDay('2026-11-24')];
    expect(summary([...past, ...goodDay('2026-12-16')]).improve.kind).toBe('none');
    expect(summary([...past, ...badDay('2026-12-14', 200), ...goodDay('2026-12-16')]).improve.kind).toBe('none');
  });
});

describe('one thing to improve: what is traded', () => {
  // Gold loses twice a week for four weeks. Everything else is fine.
  const gold = (day, pnl = -100) => trade(day, pnl, { pair: 'XAUUSD', session: 'New York', strategy: 'Range', direction: 'short', open: '19:00', close: '19:30' });
  const goldDays = ['2026-12-14', '2026-12-16', '2026-12-07', '2026-12-09', '2026-11-30', '2026-12-02', '2026-11-23', '2026-11-25'];
  const wins = ['2026-12-15', '2026-12-08', '2026-12-01', '2026-11-24'].flatMap(goodDay);

  it('points at a market that keeps losing when no habit does', () => {
    expect(summary([...goldDays.map((d) => gold(d)), ...wins]).improve).toMatchObject({
      kind: 'pair', value: 'XAUUSD', repeats: true,
      week: { trades: 2, money: -200 }, window: { trades: 8, money: -800, badWeeks: 4, activeWeeks: 4 },
    });
  });

  it('does not on seven trades, or when it won as many weeks as it lost', () => {
    expect(summary([...goldDays.slice(0, 7).map((d) => gold(d)), ...wins]).improve.kind).toBe('none');
    const mixed = goldDays.map((d, i) => gold(d, i < 4 ? -200 : 100));
    expect(summary([...mixed, ...wins]).improve.kind).toBe('none');
  });

  it('prefers a habit over a market, unless the habit is small change', () => {
    const habit = (last) => ['2026-12-17', '2026-12-10', '2026-12-03', '2026-11-26', '2026-11-19'].flatMap((d) => badDay(d, last));
    const all = (last) => summary([...goldDays.map((d) => gold(d)), ...wins, ...habit(last)]).improve;
    expect(all(-60)).toMatchObject({ kind: 'afterLosses' });
    expect(all(-2)).toMatchObject({ kind: 'pair', value: 'XAUUSD' });
  });
});

describe('one thing to improve: when there is no habit', () => {
  it('asks for a strategy when half of the week has none', () => {
    const bare = { strategy: '', trigger: '', setups: [] };
    const s = summary([trade('2026-12-14', 10, bare), trade('2026-12-15', -5, bare), trade('2026-12-16', 10)]);
    expect(s.improve).toMatchObject({ kind: 'missingStrategy', week: { trades: 2 } });
    // A trigger is an answer too.
    const t = summary([trade('2026-12-14', 10, { ...bare, trigger: 'LPS' }), trade('2026-12-15', -5, { ...bare, setups: ['Spring'] })]);
    expect(t.improve.kind).toBe('early');
  });

  it('says it is early under ten trades, and that nothing was found from ten', () => {
    const wins = (n) => Array.from({ length: n }, (_, i) => trade('2026-12-14', 10, { open: `${10 + i}:00`, close: `${10 + i}:20` }));
    expect(summary(wins(9)).improve.kind).toBe('early');
    expect(summary(wins(10)).improve.kind).toBe('none');
  });
});

describe('last week\'s one thing', () => {
  const past = [...badDay('2026-12-07'), ...badDay('2026-12-08'), ...badDay('2026-12-01'), ...badDay('2026-12-02'), ...badDay('2026-11-24')];

  it('says how often it happened again', () => {
    expect(followUp([...past, ...goodDay('2026-12-16')])).toEqual({ kind: 'afterLosses', value: 2, trades: 0, money: 0 });
    expect(followUp([...past, ...badDay('2026-12-16', -25)])).toEqual({ kind: 'afterLosses', value: 2, trades: 1, money: -25 });
  });

  it('looks at the same eight weeks last week\'s summary did', () => {
    // The fifth trade that makes it a habit is in the week that opens them.
    const list = [...past.slice(0, -3), ...badDay('2026-10-18')];
    expect(summary(list, { week: '2026-12-06' }).improve.kind).toBe('afterLosses');
    expect(followUp([...list, ...goodDay('2026-12-16')])).toMatchObject({ kind: 'afterLosses', trades: 0 });
    expect(followUp([...past.slice(0, -3), ...badDay('2026-10-17'), ...goodDay('2026-12-16')])).toBeNull();
  });

  it('keeps last week\'s number of trades a day, also when this week changed it', () => {
    const at = (h) => ({ open: `${h}:00`, close: `${h}:30` });
    const four = (d, last = -60) => [trade(d, 40, at('09')), trade(d, -10, at('10')), trade(d, 40, at('11')), trade(d, last, at('12'))];
    const quiet = ['2026-12-09', '2026-12-10', '2026-12-03', '2026-12-04', '2026-11-26', '2026-11-27'].map((d) => trade(d, 30, at('09')));
    const before = [...['2026-12-07', '2026-12-08', '2026-12-01', '2026-12-02', '2026-11-24'].flatMap((d) => four(d)), ...quiet];
    const busyWeek = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].flatMap((d) => four(d, -5));
    expect(followUp([...before, ...busyWeek])).toEqual({ kind: 'overtrading', value: 3, trades: 5, money: -25 });
  });

  it('is empty when last week had no trades or no habit', () => {
    expect(followUp([...badDay('2026-12-01'), ...goodDay('2026-12-16')])).toBeNull();
    expect(followUp([...goodDay('2026-12-08'), ...goodDay('2026-12-16')])).toBeNull();
    expect(followUp(undefined)).toBeNull();
  });
});

describe('the window', () => {
  it('looks eight weeks back and no further', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08'];
    const wins = ['2026-12-16', '2026-12-09'].flatMap(goodDay);
    const old = (day) => summary([...days.flatMap((d) => badDay(d)), ...badDay(day), ...wins]);
    // 25/10 opens the eighth week, 24/10 is outside.
    expect(old('2026-10-25').improve.kind).toBe('afterLosses');
    expect(old('2026-10-24').improve.kind).toBe('none');
    expect(old('2026-10-24').windowTrades).toBe(16);
  });

  it('can be shorter when the trades do not reach that far', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-07', '2026-12-08', '2026-12-01'];
    const list = [...days.flatMap((d) => badDay(d)), ...goodDay('2026-12-16'), ...goodDay('2026-12-09')];
    expect(summary(list, { weeks: 3 })).toMatchObject({ weeks: 3, improve: { kind: 'afterLosses' } });
    expect(summary(list, { weeks: 2 })).toMatchObject({ weeks: 2, windowTrades: 16, improve: { kind: 'none' } });
  });

  it('counts the full weeks after the oldest trade it was given', () => {
    // The oldest trade is on a Tuesday, so its own week may be cut in the middle.
    expect(fullWeeksSince(il('2026-12-01').getTime(), WEEK)).toBe(2);
    expect(fullWeeksSince(il('2026-12-15').getTime(), WEEK)).toBe(0);
  });
});

describe('the fields the server asks for', () => {
  it('are all the fields this file reads', () => {
    const read = new Set();
    const watched = (t) => new Proxy(t, {
      get(target, key) { if (typeof key === 'string') read.add(key); return target[key]; },
      has(target, key) { if (typeof key === 'string') read.add(key); return key in target; },
    });
    const list = [
      ...badDay('2026-12-14'), ...badDay('2026-12-07'), ...badDay('2026-12-01'), ...badDay('2026-11-24'), ...badDay('2026-11-17'),
      trade('2026-12-15', -300, { stopLoss: 0, riskAmount: 0, setups: null, trigger: 'LPS', session: '', pair: '', symbol: 'ES', assetClass: 'futures_cme', contract: { pointValue: 50, contracts: 1 } }),
      trade('2026-12-15', -300, { originalStopLoss: 95, positionSize: 0, contract: { kind: 'cfd', pointValue: 100, contracts: 1 } }),
      trade('2026-12-16', undefined, { netPnl: undefined, pnl: 4, status: undefined, exitPrice: 0, pnlFromExchange: 4 }),
    ];
    summary(list.map(watched));
    read.delete('id'); // the document's name, not a field
    expect([...read].filter((key) => !WEEKLY_TRADE_FIELDS.includes(key))).toEqual([]);
    // The rest are read before that, when a trade in yen or euros is turned into dollars.
    expect(WEEKLY_TRADE_FIELDS.filter((key) => !read.has(key))).toEqual(['commission', 'swap', 'accountCurrency']);
  });

  it('are enough to turn a trade in yen or euros into dollars', () => {
    const rateOn = () => 1.07;
    const old = { assetClass: 'futures_cme', direction: 'long', quantity: 0.1, fees: 0, setups: [], ratings: 5, exits: [{ price: 152, percent: 100 }] };
    const yen = trade('2026-12-15', 20000, {
      ...old, pair: 'USDJPY', entryPrice: 150, exitPrice: 152, stopLoss: 149, pnl: 20000,
      contract: { symbol: 'USDJPY', pointValue: 100000, contracts: 0.1, currency: 'JPY' },
    });
    const dax = trade('2026-12-16', 95, {
      ...old, pair: 'GER40', entryPrice: 24000, exitPrice: 24100, stopLoss: 23900, pnl: 100, fees: 5, commission: 7, swap: -2,
      contract: { symbol: 'GER40', pointValue: 1, contracts: 1 },
    });
    const account = trade('2026-12-17', 912.5, {
      ...old, pair: 'XAUUSD', entryPrice: 2650, exitPrice: 2660, stopLoss: 2640, pnl: 920, pnlFromExchange: 920, fees: 7.5, accountCurrency: 'EUR',
      contract: { symbol: 'XAUUSD', pointValue: 92, contracts: 1, currency: 'EUR' },
    });
    const asked = [yen, dax, account].map((t) => Object.fromEntries(Object.entries(t).filter(([key]) => key === 'id' || WEEKLY_TRADE_FIELDS.includes(key))));
    const s = summary(tradesInDollars(asked, rateOn));
    expect(s).toEqual(summary(tradesInDollars([yen, dax, account], rateOn)));
    expect(s.net).toBeCloseTo(20000 / 152 + 100 * 1.07 - 5 + 920 * 1.07 - 8.03, 1);
  });
});
