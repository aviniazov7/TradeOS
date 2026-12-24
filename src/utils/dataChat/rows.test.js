import { describe, expect, it } from 'vitest';
import { computeDashboardStats } from '../dashboardStats';
import { sampleTrades } from './dataChatFixtures';
import { DIMENSIONS, METRICS, measure, metricText, readRows, shownValue, splitBy } from './rows';

const at = (day, hour = 10, minute = 5) => new Date(2026, 10, day, hour, minute);
const trade = (extra = {}) => ({
  status: 'closed', pair: 'btcusdt', direction: 'long', result: 'win', pnl: 100, netPnl: 100,
  entryDate: at(3), exitDate: at(3, 12), ...extra,
});
const namesOf = (trades, id) => {
  const { groups, unnamed } = splitBy(readRows(trades), id);
  return { groups: Object.fromEntries([...groups].map(([name, rows]) => [name, rows.length])), unnamed: unnamed.length };
};

describe('readRows', () => {
  it('takes closed trades only, oldest first, and changes none of them', () => {
    const trades = [
      trade({ id: 'b', exitDate: at(9) }), trade({ id: 'open', status: 'open' }), trade({ id: 'a', exitDate: at(4) }),
      trade({ id: 'part', status: 'partial' }),
    ];
    const before = JSON.stringify(trades);
    expect(readRows(trades).map((row) => row.trade.id)).toEqual(['a', 'b']);
    expect(JSON.stringify(trades)).toBe(before);
  });

  it('is empty when there are no trades', () => {
    expect(readRows(undefined)).toEqual([]);
    expect(readRows([])).toEqual([]);
  });

  // The site keeps such a trade out of its dollar totals too, but counts it as $0.
  it('has no amount for a trade that is quoted in another currency', () => {
    const [row] = readRows([trade({ netPnl: 5000, contract: { currency: 'JPY' } })]);
    expect(row).toMatchObject({ amount: null, r: null });
    expect(measure([row])).toMatchObject({ count: 1, wins: 1, net: null, avg: null, profitFactor: null, drawdown: null });
  });
});

describe('the numbers are the ones on the statistics pages', () => {
  it.each([96, 260])('with %i trades', (count) => {
    const trades = sampleTrades(count);
    const site = computeDashboardStats(trades, 0);
    const chat = measure(readRows(trades));
    expect(chat.count).toBe(site.totalTrades);
    expect([chat.wins, chat.losses]).toEqual([site.winCount, site.lossCount]);
    expect(chat.net).toBeCloseTo(site.totalPnL, 2);
    expect(chat.winRate).toBeCloseTo(site.winRate, 6);
    expect(chat.profitFactor).toBeCloseTo(site.profitFactor, 6);
    expect(chat.expectancy).toBeCloseTo(site.expectancy, 2);
    expect(chat.drawdown).toBeCloseTo(site.maxDrawdownAbsolute, 2);
    expect(chat.fees).toBeCloseTo(site.totalFees, 2);
    expect(chat.hours).toBeCloseTo(site.avgDurationHours, 6);
    expect(chat.days).toBe(site.tradingDays);
    expect(chat.perDay).toBeCloseTo(site.tradesPerDay, 6);
  });

  it('with the swap, and without a cost that is not in dollars', () => {
    const trades = [
      trade({ fees: 3, commission: 1, swap: 2 }), trade({ fees: 0, commission: 1, swap: -5 }), trade({ fees: 2 }),
      trade({ fees: 500, contract: { currency: 'JPY' } }),
    ];
    expect(measure(readRows(trades)).fees).toBe(1);
    expect(measure(readRows(trades)).fees).toBe(computeDashboardStats(trades, 0).totalFees);
  });

  it('in every group too', () => {
    const trades = sampleTrades(260);
    const site = computeDashboardStats(trades, 0);
    const groups = (id) => new Map([...splitBy(readRows(trades), id).groups].map(([name, rows]) => [name, measure(rows)]));

    const strategies = groups('strategy');
    for (const { name, pnl, count, winRate } of site.strategyPerformance.filter((one) => one.name !== 'ללא אסטרטגיה')) {
      expect(strategies.get(name).net).toBeCloseTo(pnl, 2);
      expect(strategies.get(name)).toMatchObject({ count, winRate });
    }
    const sessions = groups('session');
    for (const { name, pnl, count, winRate } of site.sessionPerformance) {
      expect(sessions.get(name).net).toBeCloseTo(pnl, 2);
      expect(sessions.get(name)).toMatchObject({ count, winRate });
    }
    const days = groups('weekday');
    for (const { name, pnl, count, winRate } of site.dayOfWeekPerformance) {
      expect(days.get(`יום ${name}`).net).toBeCloseTo(pnl, 2);
      expect(days.get(`יום ${name}`)).toMatchObject({ count, winRate });
    }
    expect(groups('month').size).toBe(site.monthlyPerformance.length);
  });
});

describe('splitBy', () => {
  it('leaves an empty field out, and does not guess what it was', () => {
    expect(namesOf([trade({ strategy: 'AMD' }), trade({ strategy: '' }), trade()], 'strategy')).toEqual({ groups: { AMD: 1 }, unnamed: 2 });
    for (const id of ['strategy', 'timeframe', 'marketRegime', 'setupType', 'directionBias', 'mistake', 'tag', 'emotion', 'plan']) {
      expect(namesOf([trade()], id)).toEqual({ groups: {}, unnamed: 1 });
    }
  });

  it('counts a trade under every mistake and tag it has', () => {
    const two = trade({ result: 'loss', mistakes: ['fomo_entry', 'moved_sl'], tags: ['planned'] });
    expect(namesOf([two, trade()], 'mistake')).toEqual({ groups: { 'כניסה מפומו': 1, 'הזזת סטופ לוס': 1 }, unnamed: 1 });
    expect(namesOf([two], 'tag').groups).toEqual({ מתוכננת: 1 });
  });

  it('reads the names the site shows', () => {
    const [row] = readRows([trade({ marketRegime: 'Range', timeframe: '15m', emotionBefore: 'fearful', checklistAdherence: 60 })]);
    const read = (id) => DIMENSIONS.find((dimension) => dimension.id === id).read(row);
    expect(read('asset')).toEqual(['BTCUSDT']);
    expect(read('direction')).toEqual(['לונג']);
    expect(read('marketRegime')).toEqual(['Range']);
    expect(read('emotion')).toEqual(['חרד']);
    expect(read('plan')).toEqual(['חלק מהסעיפים סומנו']);
    expect(read('month')).toEqual(['נובמבר 2026']);
    expect(read('date')).toEqual(['03/11/2026']);
  });

  it('puts a trade under its saved session, and by its hour when none was saved', () => {
    const entryDate = new Date(Date.UTC(2026, 10, 3, 18, 0)); // 20:00 in Israel
    expect(namesOf([trade({ entryDate, session: 'London' })], 'session').groups).toEqual({ London: 1 });
    expect(namesOf([trade({ entryDate })], 'session').groups).toEqual({ 'New York': 1 });
  });

  it('uses single hours when they have a sample, and wider blocks when they do not', () => {
    const hours = (...list) => list.flatMap(([hour, count]) => Array.from({ length: count }, () => trade({ entryDate: at(3, hour) })));
    expect(namesOf(hours([9, 10], [15, 10]), 'hour').groups).toEqual({ '09:00-10:00': 10, '15:00-16:00': 10 });
    expect(namesOf(hours([9, 6], [8, 6], [14, 5], [15, 5]), 'hour').groups).toEqual({ '08:00-10:00': 12, '14:00-16:00': 10 });
    expect(namesOf(hours([9, 2], [22, 2]), 'hour').groups).toEqual({ '08:00-12:00': 2, '20:00-00:00': 2 });
  });

  // An import without an hour is saved as midnight, and it did not happen at midnight.
  it('has no hour for a trade that was saved with a date only', () => {
    expect(namesOf([trade({ entryDate: at(3, 0, 0) })], 'hour')).toEqual({ groups: {}, unnamed: 1 });
    expect(namesOf([trade({ entryDate: at(3, 0, 20) })], 'hour')).toEqual({ groups: { '00:00-04:00': 1 }, unnamed: 0 });
  });
});

describe('measure', () => {
  const rows = readRows([
    trade({ netPnl: 120, stopLoss: 90, entryPrice: 100, quantity: 6, exitDate: at(3, 11), fees: 2 }),
    trade({ netPnl: -60, result: 'loss', stopLoss: 90, entryPrice: 100, quantity: 6, exitDate: at(4, 11), fees: 1 }),
    trade({ netPnl: -30, result: 'loss', exitDate: at(4, 12) }),
    trade({ netPnl: 0, result: 'breakeven', exitDate: at(5, 12) }),
  ]);

  it('adds a group up', () => {
    expect(measure(rows)).toMatchObject({
      count: 4, wins: 1, losses: 2, even: 1, net: 30, avg: 7.5, gain: 120, loss: -90, avgWin: 120, avgLoss: -45,
      best: 120, worst: -60, drawdown: 90, lossStreak: 2, winStreak: 1, fees: 3, days: 3,
    });
    expect(measure(rows).winRate).toBeCloseTo(100 / 3);
    expect(measure(rows).profitFactor).toBeCloseTo(120 / 90);
  });

  it('counts R only for trades with a stop', () => {
    const { withR, avgR, totalR } = measure(rows);
    expect(withR).toBe(2);
    expect(totalR).toBeCloseTo(1);
    expect(avgR).toBeCloseTo(0.5);
  });

  it('does not know what cannot be counted', () => {
    expect(measure([])).toMatchObject({ count: 0, net: null, avg: null, winRate: null, profitFactor: null, avgR: null, hours: null });
    // Nothing was lost, so there is nothing to divide by.
    expect(measure(readRows([trade()])).profitFactor).toBeNull();
  });
});

describe('how a number is written', () => {
  it.each([
    ['net', 1234.5, '+$1,234.50'], ['net', -11.24, '-$11.24'], ['net', 0, '$0.00'],
    ['drawdown', 310.03, '$310.03'], ['fees', 5, '$5.00'],
    ['winRate', 46.153, '46.2%'], ['profitFactor', 1.294, '1.29'], ['count', 1200, '1,200'],
    ['avgR', -0.0385, '-0.04R'], ['avgR', 1.2, '+1.20R'], ['hours', 3.9, '3.9 שעות'],
  ])('%s %f is %s', (id, value, expected) => expect(metricText(id, value)).toBe(expected));

  it('writes nothing for a number that is not known', () => {
    for (const id of Object.keys(METRICS)) expect(metricText(id, null)).toBe('');
  });

  it('rounds the way it is written, so that a change adds up', () => {
    expect(shownValue('profitFactor', 1.4967)).toBe(1.5);
    expect(shownValue('winRate', 36.3636)).toBe(36.4);
    expect(shownValue('net', -0.001)).toBe(0);
  });
});
