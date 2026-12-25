import { describe, expect, it } from 'vitest';
import { brokerClock } from './brokerClock';
import { computeTradeFields, initialRiskUsd, safePnl, signedTradeR } from './calculations';
import { closedLegs, readMt5Message, tradeFromLeg } from './mt5Positions';
import { buildMtImportTrades } from './mtStatement';
import { buildStoredTrade } from './tradeDoc';

const sec = (iso) => Date.parse(iso) / 1000;
/** Broker time: written on the chart as 15:30, sent as if it were UTC. */
const at = (text) => sec(`${text}Z`);

const ACCOUNT = { login: '5012345', server: 'Broker-Live', company: 'Broker Ltd', currency: 'USD', mode: 'real' };
const GOLD = { name: 'XAUUSD.r', digits: 2, contract: 100, tick: 0.01, tickValue: 1, profit: 'USD' };
const YEN = { name: 'USDJPY', digits: 3, contract: 100000, tick: 0.001, tickValue: 0.6689, profit: 'JPY' };
const BITCOIN = { name: 'BTCUSD.r', digits: 2, contract: 1, tick: 0.01, tickValue: 0.01, profit: 'USD' };

let ticket = 7000;
const deal = (fields) => ({
  deal: String(++ticket), time: at('2026-12-22T15:30:00'), type: 'buy', entry: 'in', volume: 0.1, price: 2650,
  sl: 0, tp: 0, commission: 0, fee: 0, swap: 0, profit: 0, reason: 'client', ...fields,
});

/** The program's message for one position → the trades it becomes. */
function read(position, { account = {}, symbols = [GOLD, YEN, BITCOIN], offset = 120 } = {}) {
  const message = readMt5Message({
    program: '1.0', account: { ...ACCOUNT, ...account }, time: { broker: 0, utc: 0 }, symbols,
    positions: [{ id: '900100', symbol: 'XAUUSD.r', stop: 0, ...position }],
  });
  const { legs, ...rest } = closedLegs(message.positions[0]);
  const context = {
    symbols: message.symbols, currency: message.account.currency, clock: brokerClock(offset, at('2026-12-23T10:00:00')),
  };
  return { ...rest, trades: legs.map((leg) => ({ ...leg, trade: tradeFromLeg(message.positions[0], leg, context) })) };
}

const only = (result) => {
  expect(result.trades).toHaveLength(1);
  return result.trades[0].trade;
};
const stored = (trade) => buildStoredTrade(trade, { journalId: 'j1', now: new Date('2026-12-23T10:00:00Z') });

describe('one position, one trade', () => {
  it('keeps a gold trade that reached its target as the broker recorded it', () => {
    const result = read({
      deals: [
        deal({ price: 2650.1, sl: 2645.1, tp: 2660.1, commission: -0.35 }),
        deal({ time: at('2026-12-22T17:05:30'), type: 'sell', entry: 'out', price: 2660.1, sl: 2645.1, tp: 2660.1, commission: -0.35, profit: 100, reason: 'tp' }),
      ],
    });
    expect(result).toMatchObject({ open: false, skipped: false });
    const trade = only(result);
    expect(trade).toMatchObject({
      pair: 'XAUUSD', direction: 'long', assetClass: 'futures_cme', status: 'closed', source: 'mt5_sync', externalId: 'mt5:900100',
      entryPrice: 2650.1, exitPrice: 2660.1, stopLoss: 2645.1, originalStopLoss: 2645.1, takeProfit: 2660.1,
      quantity: 0.1, fees: 0.7, pnlFromExchange: 100, closeReason: 'target', session: 'London/NY Overlap', timeframe: '',
      contract: { symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.1, kind: 'cfd' },
    });
    // 15:30 on the broker's clock in December is 13:30 UTC.
    expect(trade.entryDate).toEqual(new Date('2026-12-22T13:30:00Z'));
    expect(trade.exitDate).toEqual(new Date('2026-12-22T15:05:30Z'));
    expect(trade.exits).toBeUndefined();
    expect(trade.entries).toBeUndefined();
    expect(trade.accountCurrency).toBeUndefined();

    const row = stored(trade);
    expect(row).toMatchObject({ pnl: 100, netPnl: 99.3, result: 'win', positionSize: 26501, rrRatio: 2 });
    expect(initialRiskUsd(row)).toBeCloseTo(50, 6);
    expect(signedTradeR(row)).toBeCloseTo(1.986, 6);
  });

  it('shows a yen pair in the money of the account', () => {
    const trade = only(read({
      symbol: 'USDJPY',
      deals: [
        deal({ type: 'sell', volume: 1, price: 150, sl: 150.4 }),
        deal({ time: at('2026-12-22T18:00:00'), type: 'buy', entry: 'out', volume: 1, price: 149.5, sl: 150.4, profit: 334.45, reason: 'mobile' }),
      ],
    }));
    expect(trade).toMatchObject({ pair: 'USDJPY', direction: 'short', closeReason: 'manual', pnlFromExchange: 334.45 });
    expect(trade.contract).toMatchObject({ pointValue: 668.9, tickSize: 0.001, contracts: 1 });
    expect(trade.contract.currency).toBeUndefined();
    const row = stored(trade);
    expect(safePnl(row)).toBeCloseTo(334.45, 6);
    expect(initialRiskUsd(row)).toBeCloseTo(267.56, 4);
  });

  it('uses the live tick value when the profit is too small to say what a point is worth', () => {
    const trade = only(read({
      symbol: 'USDJPY',
      deals: [
        deal({ volume: 0.01, price: 150 }),
        deal({ time: at('2026-12-22T18:00:00'), type: 'sell', entry: 'out', volume: 0.01, price: 150.001, profit: 0.01 }),
      ],
    }));
    expect(trade.contract.pointValue).toBe(668.9);
  });

  it('keeps an instrument that is not in our list under its own name', () => {
    const trade = only(read({
      symbol: 'BTCUSD.r',
      deals: [
        deal({ volume: 0.5, price: 100000, sl: 99000 }),
        deal({ time: at('2026-12-22T18:00:00'), type: 'sell', entry: 'out', volume: 0.5, price: 101000, profit: 500 }),
      ],
    }));
    expect(trade).toMatchObject({ pair: 'BTCUSD', contract: { symbol: 'BTCUSD', pointValue: 1, tickSize: 0.01, contracts: 0.5, kind: 'cfd' } });
    expect(stored(trade)).toMatchObject({ pnl: 500, positionSize: 50000, result: 'win' });
  });

  it('believes the profit when the broker lists another contract size', () => {
    const trade = only(read({
      symbols: [{ ...GOLD, contract: 100, tickValue: 1 }],
      deals: [
        deal({ volume: 1, price: 2650 }),
        deal({ time: at('2026-12-22T18:00:00'), type: 'sell', entry: 'out', volume: 1, price: 2660, profit: 100 }),
      ],
    }));
    expect(trade.contract.pointValue).toBe(10);
  });
});

describe('stops', () => {
  const closed = (fields) => deal({ time: at('2026-12-22T17:00:00'), type: 'sell', entry: 'out', price: 2652, profit: 20, ...fields });

  it('measures risk from the stop the trade was opened with, and shows where it ended', () => {
    const trade = only(read({ deals: [deal({ sl: 2645 }), closed({ sl: 2650.5, reason: 'sl' })] }));
    expect(trade).toMatchObject({ originalStopLoss: 2645, stopLoss: 2650.5, closeReason: 'stop' });
  });

  it('takes a stop added after the entry from what the program saw while the trade was open', () => {
    const trade = only(read({ stop: 2644, deals: [deal({}), closed({ sl: 2651 })] }));
    expect(trade).toMatchObject({ originalStopLoss: 2644, stopLoss: 2651 });
  });

  it('ignores a remembered stop on the wrong side of the entry', () => {
    const trade = only(read({ stop: 2655, deals: [deal({}), closed({ sl: 2651 })] }));
    expect(trade).toMatchObject({ originalStopLoss: 0, stopLoss: 2651 });
  });

  it('leaves a trade without a stop without one', () => {
    const trade = only(read({ deals: [deal({}), closed({})] }));
    expect(trade).toMatchObject({ originalStopLoss: 0, stopLoss: 0 });
    expect(trade.takeProfit).toBeUndefined();
    expect(initialRiskUsd(stored(trade))).toBe(0);
  });
});

describe('costs', () => {
  const pair = (inCosts, outCosts) => only(read({
    deals: [deal(inCosts), deal({ time: at('2026-12-23T01:00:00'), type: 'sell', entry: 'out', price: 2655, profit: 50, ...outCosts })],
  }));

  it('adds commission, fee and swap from every deal, and keeps the swap apart', () => {
    expect(pair({ commission: -0.4, fee: -0.1 }, { commission: -0.4, fee: -0.1, swap: -1.25 }))
      .toMatchObject({ commission: 1, swap: 1.25, fees: 2.25, pnlFromExchange: 50 });
  });

  it('keeps a swap that paid the trader more than the commission, and the profit as the broker shows it', () => {
    const trade = pair({ commission: -0.4 }, { swap: 3 });
    expect(trade).toMatchObject({ commission: 0.4, swap: -3, fees: 0, pnlFromExchange: 50 });
    expect(computeTradeFields(trade)).toMatchObject({ pnl: 50, netPnl: 52.6 });
  });
});

describe('several entries and exits', () => {
  it('averages a position that was built and closed in parts', () => {
    const trade = only(read({
      deals: [
        deal({ volume: 0.2, price: 2650 }),
        deal({ time: at('2026-12-22T15:45:00'), volume: 0.1, price: 2647 }),
        deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'out', volume: 0.15, price: 2655, profit: 90 }),
        deal({ time: at('2026-12-22T17:00:00'), type: 'sell', entry: 'out', volume: 0.15, price: 2659, profit: 150, reason: 'so' }),
      ],
    }));
    expect(trade).toMatchObject({ entryPrice: 2649, exitPrice: 2657, quantity: 0.3, pnlFromExchange: 240, closeReason: 'stopout' });
    expect(trade.entries).toEqual([
      { price: 2650, quantity: 0.2, date: new Date('2026-12-22T13:30:00Z') },
      { price: 2647, quantity: 0.1, date: new Date('2026-12-22T13:45:00Z') },
    ]);
    expect(trade.exits).toEqual([
      { price: 2655, contracts: 0.15, percent: 50, date: new Date('2026-12-22T14:00:00Z') },
      { price: 2659, contracts: 0.15, percent: 50, date: new Date('2026-12-22T15:00:00Z') },
    ]);
    expect(stored(trade)).toMatchObject({ pnl: 240, result: 'win' });
  });

  it('counts the fills of one order as one entry', () => {
    const trade = only(read({
      deals: [
        deal({ volume: 0.3, price: 2650 }),
        deal({ volume: 0.1, price: 2650.4 }),
        deal({ time: at('2026-12-22T17:00:00'), type: 'sell', entry: 'out', volume: 0.4, price: 2660, profit: 396 }),
      ],
    }));
    expect(trade).toMatchObject({ entryPrice: 2650.1, quantity: 0.4 });
    expect(trade.entries).toBeUndefined();
  });

  it('keeps only the average when a position was closed in very many parts', () => {
    const outs = Array.from({ length: 12 }, (_, i) => deal({
      time: at('2026-12-22T16:00:00') + i * 60, type: 'sell', entry: 'out', volume: 0.1, price: 2651 + i, profit: (1 + i) * 10,
    }));
    const trade = only(read({ deals: [deal({ volume: 1.2 }), ...outs] }));
    expect(trade.exits).toBeUndefined();
    expect(trade).toMatchObject({ exitPrice: 2656.5, quantity: 1.2, pnlFromExchange: 780 });
  });

  it('waits for a position that is only partly closed', () => {
    const result = read({ deals: [deal({ volume: 0.2 }), deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'out', volume: 0.1, profit: 5 })] });
    expect(result).toEqual({ trades: [], open: true, skipped: false });
  });

  it('closes a position against its opposite one', () => {
    const trade = only(read({ deals: [deal({}), deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'out_by', price: 2654, profit: 40 })] }));
    expect(trade).toMatchObject({ exitPrice: 2654, pnlFromExchange: 40 });
  });

  it('reads deals in time order, whatever order they came in', () => {
    const first = deal({});
    const last = deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'out', price: 2654, profit: 40 });
    expect(only(read({ deals: [last, first] }))).toMatchObject({ entryPrice: 2650, exitPrice: 2654 });
  });
});

describe('netting accounts', () => {
  it('makes two trades of a position that was turned around in one deal', () => {
    const result = read({
      deals: [
        deal({ volume: 0.2, price: 2650, sl: 2645, commission: -0.4 }),
        deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'inout', volume: 0.5, price: 2656, sl: 2660, tp: 2640, commission: -1, swap: -0.5, profit: 120 }),
        deal({ time: at('2026-12-22T17:00:00'), type: 'buy', entry: 'out', volume: 0.3, price: 2650, sl: 2660, tp: 2640, commission: -0.6, profit: 180 }),
      ],
    });
    expect(result.trades.map((t) => [t.position, t.index])).toEqual([['900100', 0], ['900100', 1]]);
    const [long, short] = result.trades.map((t) => t.trade);
    expect(long).toMatchObject({ direction: 'long', quantity: 0.2, entryPrice: 2650, exitPrice: 2656, stopLoss: 2645, pnlFromExchange: 120, commission: 0.8, swap: 0.5, fees: 1.3 });
    expect(short).toMatchObject({ direction: 'short', quantity: 0.3, entryPrice: 2656, exitPrice: 2650, stopLoss: 2660, takeProfit: 2640, pnlFromExchange: 180, commission: 1.2, swap: 0, fees: 1.2 });
    expect(short.entryDate).toEqual(long.exitDate);
  });

  it('adds the closed direction while the new one is still open', () => {
    const result = read({
      deals: [deal({ volume: 0.2 }), deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'inout', volume: 0.5, price: 2656, profit: 120 })],
    });
    expect(result.trades).toHaveLength(1);
    expect(result.open).toBe(true);
  });
});

describe('account money', () => {
  const euro = [
    deal({ volume: 1, price: 2650, sl: 2640 }),
    deal({ time: at('2026-12-22T18:00:00'), type: 'sell', entry: 'out', volume: 1, price: 2660, commission: -6, profit: 920 }),
  ];

  it('keeps the amounts of an account that is not in dollars, and says so', () => {
    const trade = only(read({ deals: euro }, { account: { currency: 'EUR' }, symbols: [{ ...GOLD, tickValue: 0.92 }] }));
    expect(trade).toMatchObject({ accountCurrency: 'EUR', pnlFromExchange: 920, fees: 6 });
    expect(trade.contract).toMatchObject({ pointValue: 92, currency: 'EUR' });
  });

  it('turns a cent account into whole money', () => {
    const trade = only(read({
      deals: [
        deal({ volume: 1, price: 2650, sl: 2640, commission: -5 }),
        deal({ time: at('2026-12-22T18:00:00'), type: 'sell', entry: 'out', volume: 1, price: 2660, commission: -5, profit: 1000 }),
      ],
    }, { account: { currency: 'USC' }, symbols: [{ ...GOLD, contract: 1, tickValue: 1 }] }));
    expect(trade.accountCurrency).toBeUndefined();
    expect(trade.contract).not.toHaveProperty('currency');
    expect(trade).toMatchObject({ pnlFromExchange: 10, fees: 0.1, contract: { pointValue: 1 } });
    expect(initialRiskUsd(stored(trade))).toBeCloseTo(10, 6);
  });
});

describe('what the program may send', () => {
  const good = { deals: [deal({}), deal({ time: at('2026-12-22T16:00:00'), type: 'sell', entry: 'out', price: 2654, profit: 40 })] };

  it('writes only trades the journal rules accept', () => {
    const cases = [
      read(good),
      read({ ...good, symbol: 'Volatility 75 Index with a very long name' }, { symbols: [] }),
      read({ ...good, symbol: 'GBPJPY' }, { symbols: [] }),
      read({ ...good, symbol: '#AAPL' }, { symbols: [{ name: '#AAPL', digits: 0, contract: 0, tick: 0, tickValue: 0, profit: '' }] }),
    ];
    for (const result of cases) {
      const t = stored(only(result));
      expect(t.pair.length).toBeGreaterThan(0);
      expect(t.pair.length).toBeLessThanOrEqual(30);
      expect(t.entryPrice).toBeGreaterThan(0);
      expect(t.quantity).toBeGreaterThan(0);
      expect(t.stopLoss).toBeGreaterThanOrEqual(0);
      expect(t.fees).toBeGreaterThanOrEqual(0);
      expect(['long', 'short']).toContain(t.direction);
      for (const key of ['contracts', 'pointValue', 'tickSize']) expect(t.contract[key]).toBeGreaterThan(0);
      for (const key of ['pnl', 'netPnl', 'pnlPercent', 'positionSize']) expect(Number.isFinite(t[key])).toBe(true);
    }
  });

  it('skips a position it cannot read, and does not guess', () => {
    for (const deals of [
      [],
      [deal({ price: 'x' }), good.deals[1]],
      [deal({ volume: -1 }), good.deals[1]],
      [deal({ type: 'balance' }), good.deals[1]],
      [deal({ time: 0 }), good.deals[1]],
      [deal({ deal: '' }), good.deals[1]],
      Array.from({ length: 501 }, () => deal({})),
    ]) {
      expect(read({ deals })).toEqual({ trades: [], open: false, skipped: true });
    }
  });

  it('skips an exit whose entry is no longer in the history', () => {
    expect(read({ deals: [good.deals[1]] })).toEqual({ trades: [], open: false, skipped: true });
  });

  it('refuses a message that is not one', () => {
    const body = { account: ACCOUNT, positions: [] };
    expect(readMt5Message(body)).toMatchObject({ start: false, done: 0, account: { login: '5012345', demo: false } });
    for (const bad of [
      null, 'text', [], {}, { ...body, account: { ...ACCOUNT, login: '0' } }, { ...body, account: { ...ACCOUNT, login: 'abc' } },
      { ...body, account: { ...ACCOUNT, server: '' } }, { ...body, positions: Array.from({ length: 41 }, () => ({})) },
    ]) expect(readMt5Message(bad)).toBeNull();
  });

  it('drops control characters from names', () => {
    const message = readMt5Message({ account: { ...ACCOUNT, company: 'Bro\u0000ker\n' }, positions: [] });
    expect(message.account.company).toBe('Broker');
    expect(readMt5Message({ account: { ...ACCOUNT, mode: 'demo' } }).account.demo).toBe(true);
  });
});

describe('next to the HTML report', () => {
  const row = (fields) => ({
    ticket: '900100', openTime: '2026.12.22 15:30:00', closeTime: '2026.12.22 17:05:30', direction: 'long', lots: 0.1, symbol: 'XAUUSD.r',
    openPrice: 2650.1, closePrice: 2660.1, stopLoss: 2645.1, takeProfit: 0, commission: -0.7, taxes: 0, swap: 0, profit: 100, ...fields,
  });

  it('does not import a position that already came in by itself', () => {
    const synced = stored(only(read({
      deals: [deal({ price: 2650.1 }), deal({ time: at('2026-12-22T17:05:30'), type: 'sell', entry: 'out', price: 2660.1, profit: 100 })],
    })));
    const plan = buildMtImportTrades([row(), row({ ticket: '900101' })], { existingTrades: [synced] });
    expect(plan.counts).toEqual({ duplicate: 1 });
    expect(plan.trades).toHaveLength(1);
    // A hand-written trade that happens to carry the same number is not it.
    expect(buildMtImportTrades([row()], { existingTrades: [{ ...synced, source: 'manual' }] }).trades).toHaveLength(1);
  });

  it('prices a yen pair from a report in the money of the account too', () => {
    const plan = buildMtImportTrades([row({
      symbol: 'USDJPY', direction: 'short', lots: 1, openPrice: 150, closePrice: 149.5, stopLoss: 150.4, commission: 0, profit: 334.45,
    }), row({ ticket: '900102' })]);
    expect(plan.trades[0].contract.pointValue).toBe(668.9);
    expect(initialRiskUsd(stored(plan.trades[0]))).toBeCloseTo(267.56, 4);
    // The listed value stays when the report agrees with it.
    expect(plan.trades[1].contract.pointValue).toBe(100);
  });
});
