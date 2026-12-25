import { describe, expect, it } from 'vitest';
import { computeTradeFields, initialRiskUsd, isInDollars, safePnl, signedTradeR, tradeNetPercent } from './calculations';
import { getContractSpec } from './constants';
import { buildStoredTrade } from './tradeDoc';
import {
  contractNotional, dayOf, foreignQuote, listedContract, makeRateOn, rateNumber, rateText, rateYears,
  tradeInDollars, tradesInDollars, withDollarContract,
} from './tradeCurrency';

/** A trade as the form of the live site stored it: every amount in the quote currency. */
function typed(pair, { entry, stop, exit, lots = 0.1, direction = 'long', fees = 0, ...more }) {
  const { pointValue, tickSize, currency } = getContractSpec(pair);
  const trade = {
    id: pair, pair, assetClass: 'futures_cme', direction, status: exit ? 'closed' : 'open', quantity: lots, leverage: 1,
    entryPrice: entry, stopLoss: stop, originalStopLoss: stop, exitPrice: exit || 0, fees,
    contract: { symbol: pair, pointValue, tickSize, contracts: lots, kind: 'cfd', currency },
    entryDate: '2026-12-21T08:00:00.000Z', exitDate: exit ? '2026-12-21T10:00:00.000Z' : null, ...more,
  };
  const notional = entry * pointValue * lots;
  return { ...trade, ...computeTradeFields(trade), positionSize: notional, margin: notional };
}
const usdJpy = (more) => typed('USDJPY', { entry: 150, stop: 149, exit: 152, ...more });

const RATES = [{
  JPY: { '2026-12-18': 0.0062, '2026-12-21': 0.00625 },
  EUR: { '2026-12-21': 1.07 },
  GBP: { '2026-12-21': 1.28 },
}];
const rateOn = makeRateOn(RATES);

describe('a trade in yen, turned into dollars', () => {
  it('takes the rate from its own closing price', () => {
    const trade = tradeInDollars(usdJpy());
    // 2 yen × 100,000 × 0.1 lot = 20,000 yen, at 152 yen a dollar.
    expect(trade.pnl).toBeCloseTo(20000 / 152, 8);
    expect(trade.netPnl).toBeCloseTo(131.5789, 4);
    expect(safePnl(trade)).toBeCloseTo(131.5789, 4);
    expect(trade.contract).toMatchObject({ currency: 'USD', quote: 'JPY', contracts: 0.1 });
    expect(trade.contract.pointValue).toBeCloseTo(657.8947, 4);
    expect(trade.contract.usdRate).toBeCloseTo(1 / 152, 10);
  });

  it('has the R that its prices say', () => {
    const win = tradeInDollars(usdJpy());
    const loss = tradeInDollars(usdJpy({ exit: 149 }));
    const short = tradeInDollars(typed('USDCAD', { entry: 1.4, stop: 1.41, exit: 1.37, direction: 'short' }));
    expect(signedTradeR(win)).toBeCloseTo(2, 8);
    expect(signedTradeR(loss)).toBeCloseTo(-1, 8);
    expect(signedTradeR(short)).toBeCloseTo(3, 8);
    expect(initialRiskUsd(win)).toBeCloseTo(10000 / 152, 6);
  });

  it('keeps the percent of the price move and the result', () => {
    const before = usdJpy();
    const after = tradeInDollars(before);
    expect(after.pnlPercent).toBe(before.pnlPercent);
    expect(tradeNetPercent(after)).toBeCloseTo(tradeNetPercent(before), 8);
    expect(after.result).toBe('win');
  });

  it('turns the costs as well, because the form asked for them in yen', () => {
    const trade = tradeInDollars(usdJpy({ fees: 1520, commission: 1520, swap: 0 }));
    expect(trade.fees).toBeCloseTo(10, 8);
    expect(trade.commission).toBeCloseTo(10, 8);
    expect(trade.netPnl).toBeCloseTo((20000 - 1520) / 152, 8);
  });

  it('counts a lot of USDJPY as 100,000 dollars at any price', () => {
    expect(tradeInDollars(usdJpy()).positionSize).toBeCloseTo(10000, 4);
    expect(tradeInDollars(typed('USDCHF', { entry: 0.9, stop: 0.89, exit: 0.92, lots: 2 })).margin).toBeCloseTo(200000, 3);
  });

  it('prices a running trade by its entry, and leaves its result open', () => {
    const trade = tradeInDollars(usdJpy({ exit: 0 }));
    expect(trade.contract.usdRate).toBeCloseTo(1 / 150, 10);
    expect(initialRiskUsd(trade)).toBeCloseTo(10000 / 150, 6);
    expect(trade.result).toBeNull();
  });

  it('turns the measured excursion, which is money too', () => {
    const trade = tradeInDollars(usdJpy({ mae: 5000, mfe: 25000, maeR: 0.5 }));
    expect(trade.mae).toBeCloseTo(5000 / 152, 8);
    expect(trade.mfe).toBeCloseTo(25000 / 152, 8);
    expect(trade.maeR).toBe(0.5);
  });

  it('is done once: a trade in dollars comes back as it is', () => {
    const once = tradeInDollars(usdJpy());
    expect(tradeInDollars(once)).toBe(once);
  });
});

describe('a cross, and an index outside the US', () => {
  const cross = () => typed('EURJPY', { entry: 163, stop: 162, exit: 165 });

  it('takes the rate of the day it closed', () => {
    const trade = tradeInDollars(cross(), rateOn);
    expect(trade.netPnl).toBeCloseTo(20000 * 0.00625, 8);
    expect(signedTradeR(trade)).toBeCloseTo(2, 8);
    expect(trade.positionSize).toBeCloseTo(163 * 10000 * 0.00625, 6);
    const dax = tradeInDollars(typed('GER40', { entry: 24000, stop: 23900, exit: 24250, lots: 2 }), rateOn);
    expect(dax.netPnl).toBeCloseTo(500 * 1.07, 8);
    expect(signedTradeR(dax)).toBeCloseTo(2.5, 8);
    expect(tradeInDollars(typed('EURGBP', { entry: 0.83, stop: 0.829, exit: 0.832 }), rateOn).netPnl).toBeCloseTo(20 * 1.28, 6);
  });

  it('stays in its own currency while there is no rate, and its R is right all the same', () => {
    const trade = cross();
    const waiting = tradeInDollars(trade, () => 0);
    expect(waiting).toBe(trade);
    expect(isInDollars(waiting)).toBe(false);
    expect(safePnl(waiting)).toBe(0);
    expect(initialRiskUsd(waiting)).toBe(0);
    expect(signedTradeR(waiting)).toBeCloseTo(2, 8);
    // A declared risk is in dollars, so it says nothing about an amount in yen.
    expect(signedTradeR({ ...waiting, stopLoss: 0, originalStopLoss: 0, riskAmount: 100, rrRatio: 0 })).toBeNull();
  });

  it('asks only for the years that some trade waits for', () => {
    expect(rateYears([usdJpy(), typed('EURUSD', { entry: 1.1, stop: 1.09, exit: 1.12 }), { id: 'coin', pair: 'BTCUSDT' }])).toEqual([]);
    expect(rateYears([cross(), { ...cross(), exitDate: '2025-01-02T10:00:00Z' }, { ...cross(), exitDate: null, entryDate: null }])).toEqual([2025, 2026]);
    expect(rateYears([tradeInDollars(cross(), rateOn)])).toEqual([]);
  });
});

describe('the rate of a day', () => {
  it('takes the last day before a weekend, and gives up after a week', () => {
    expect(rateOn('JPY', '2026-12-21')).toBe(0.00625);
    expect(rateOn('JPY', '2026-12-20')).toBe(0.0062);
    expect(rateOn('JPY', '2026-12-28')).toBe(0.00625);
    expect(rateOn('JPY', '2026-12-29')).toBe(0);
    expect(rateOn('JPY', '2026-12-17')).toBe(0);
    expect(rateOn('NZD', '2026-12-21')).toBe(0);
    expect(rateOn('JPY', '')).toBe(0);
  });

  it('looks in every table, and skips one that did not arrive', () => {
    const both = makeRateOn([null, { JPY: { '2025-12-31': 0.0064 } }, ...RATES]);
    expect(both('JPY', '2026-01-02')).toBe(0.0064);
    expect(both('JPY', '2026-12-21')).toBe(0.00625);
  });

  it('reads a day from every shape a date comes in', () => {
    const date = new Date('2026-12-21T23:30:00.000Z');
    expect([date, date.getTime(), date.toISOString(), { toDate: () => date }].map(dayOf)).toEqual(Array(4).fill('2026-12-21'));
    expect([null, undefined, '', 'soon'].map(dayOf)).toEqual(['', '', '', '']);
  });
});

describe('trades that came from a broker', () => {
  // Its profit is already in dollars. Only the listed value of a point is in yen.
  const imported = (more) => {
    const { currency, ...contract } = usdJpy().contract;
    expect(currency).toBe('JPY');
    return { ...usdJpy(), contract, pnlFromExchange: 131.4, pnl: 131.4, fees: 0.7, netPnl: 130.7, ...more };
  };

  it('keeps the money the broker paid, and takes the rate from it', () => {
    const trade = tradeInDollars(imported());
    expect(trade).toMatchObject({ pnl: 131.4, fees: 0.7, netPnl: 130.7 });
    expect(trade.contract.usdRate).toBeCloseTo(131.4 / 20000, 10);
    // It used to be 130.7 dollars over a risk of 10,000 yen: 0.01R.
    expect(signedTradeR(imported())).toBeLessThan(0.02);
    expect(signedTradeR(trade)).toBeCloseTo(130.7 / 65.7, 6);
  });

  it('falls back to the price when the profit is too little to divide', () => {
    const trade = tradeInDollars(imported({ pnlFromExchange: 0.4, pnl: 0.4, fees: 0, netPnl: 0.4 }));
    expect(trade.netPnl).toBe(0.4);
    expect(trade.contract.usdRate).toBeCloseTo(1 / 152, 10);
  });

  it('goes on counting the money when no rate can be found', () => {
    // Closed with no exit price in the file, on a cross, and the rates are not here.
    const { currency, ...contract } = typed('EURJPY', { entry: 163, stop: 162, exit: 165 }).contract;
    const trade = imported({ pair: 'EURJPY', contract, exitPrice: 0 });
    expect(currency).toBe('JPY');
    for (const read of [tradeInDollars(trade), withDollarContract(trade)]) {
      expect(read).toBe(trade);
      expect(safePnl(read)).toBe(130.7);
    }
  });

  it('does not touch a contract that has its own point value', () => {
    const own = imported({ contract: { symbol: 'USDJPY', pointValue: 660, tickSize: 0.001, contracts: 0.1 } });
    expect(foreignQuote(own)).toBe('');
    expect(tradeInDollars(own)).toBe(own);
  });
});

describe('MetaTrader on an account that is not in dollars', () => {
  // Gold, 10 dollars up on one lot. The broker paid 920 euros and charged 6.40 and 1.10.
  const euro = (more) => ({
    ...typed('XAUUSD', { entry: 2650, stop: 2640, exit: 2660, lots: 1 }), accountCurrency: 'EUR',
    pnlFromExchange: 920, pnl: 920, commission: 6.4, swap: 1.1, fees: 7.5, netPnl: 912.5,
    contract: { symbol: 'XAUUSD', pointValue: 92, tickSize: 0.01, contracts: 1, kind: 'cfd', currency: 'EUR' }, ...more,
  });

  it('turns every amount at the rate of the day, also what the broker paid', () => {
    const trade = tradeInDollars(euro(), rateOn);
    expect(trade.pnl).toBeCloseTo(920 * 1.07, 8);
    expect(trade.pnlFromExchange).toBe(trade.pnl);
    expect(trade).toMatchObject({ commission: 6.85, swap: 1.18, fees: 8.03, accountCurrency: 'EUR' });
    expect(trade.netPnl).toBeCloseTo(920 * 1.07 - 8.03, 8);
    expect(trade.contract).toMatchObject({ pointValue: 98.44, currency: 'USD', quote: 'EUR', usdRate: 1.07 });
    expect(signedTradeR(trade)).toBeCloseTo(912.47 / 920, 3);
    expect(tradeInDollars(trade, rateOn)).toBe(trade);
  });

  it('needs the rate of its day, and is counted only when there is one', () => {
    expect(rateYears([euro()])).toEqual([2026]);
    const waiting = tradeInDollars(euro(), () => 0);
    expect(waiting).toEqual(euro());
    expect(safePnl(waiting)).toBe(0);
    expect(signedTradeR(waiting)).toBeCloseTo(912.5 / 920, 8);
    // There are no rates for the zloty at all.
    expect(isInDollars(tradeInDollars(euro({ accountCurrency: 'PLN', contract: { ...euro().contract, currency: 'PLN' } }), rateOn))).toBe(false);
  });

  it('is never turned in halves: a trade that is saved while it waits keeps all of its amounts', () => {
    const trade = euro();
    expect(withDollarContract(trade, rateOn)).toBe(trade);
  });

  it('takes the rate from the price when the pair is that same currency', () => {
    const cad = typed('USDCAD', { entry: 1.4, stop: 1.39, exit: 1.42 });
    const trade = tradeInDollars({ ...cad, accountCurrency: 'CAD', pnlFromExchange: 200 }, () => 0);
    expect(trade.pnl).toBeCloseTo(200 / 1.42, 6);
    expect(trade.positionSize).toBeCloseTo(10000, 4);
  });
});

describe('a trade with no currency on it (a CSV file, the API)', () => {
  const bare = (more) => {
    const { contract, ...trade } = usdJpy(more);
    return { ...trade, contract: { symbol: 'USDJPY', pointValue: contract.pointValue, tickSize: 0.001, contracts: 0.1 } };
  };

  it('does not count yen as dollars', () => {
    expect(safePnl(bare())).toBe(20000);
    expect(safePnl(tradeInDollars(bare()))).toBeCloseTo(131.5789, 4);
  });

  it('takes the costs as dollars, and works out the result again', () => {
    const trade = tradeInDollars(bare({ exit: 150.05, fees: 5 }));
    expect(trade.fees).toBe(5);
    expect(trade.netPnl).toBeCloseTo(500 / 150.05 - 5, 8);
    expect(trade.result).toBe('loss');
  });

  it('names the currency when the rate is not known, so it is left out of the dollars', () => {
    const { currency, ...contract } = typed('EURJPY', { entry: 163, stop: 162, exit: 165 }).contract;
    const trade = tradeInDollars({ ...typed('EURJPY', { entry: 163, stop: 162, exit: 165 }), contract, fees: 2 });
    expect(trade.contract).toMatchObject({ currency, costs: 'USD' });
    expect(safePnl(trade)).toBe(0);
    // The rate arrives later, also after the trade was saved like this. The two dollars stay two dollars.
    const later = tradeInDollars(trade, rateOn);
    expect(later.fees).toBe(2);
    expect(later.netPnl).toBeCloseTo(125 - 2, 8);
    expect(later.contract).not.toHaveProperty('costs');
  });
});

describe('a trade on its way to the journal', () => {
  const draft = (more) => {
    const { pnl, pnlPercent, rrRatio, netPnl, result, positionSize, margin, ...rest } = usdJpy(more);
    expect([pnl, pnlPercent, rrRatio, netPnl, result, positionSize, margin]).toHaveLength(7);
    return rest;
  };

  it('is stored in dollars, with its costs as they were typed', () => {
    const stored = buildStoredTrade(withDollarContract(draft({ fees: 1.58 })), { journalId: 'j1' });
    expect(stored.pnl).toBeCloseTo(131.5789, 4);
    expect(stored.fees).toBe(1.58);
    expect(stored.netPnl).toBeCloseTo(130, 2);
    expect(stored.positionSize).toBeCloseTo(10000, 4);
    expect(tradeInDollars(stored)).toBe(stored);
  });

  it('says which currency it is in while the rate is not known', () => {
    const { currency, ...contract } = getContractSpec('EURJPY');
    const trade = { ...draft(), pair: 'EURJPY', contract: { ...contract, contracts: 0.1 } };
    expect(withDollarContract(trade).contract).toMatchObject({ currency, costs: 'USD', pointValue: 100000 });
    // The form names the currency itself, and then its costs are in it as well.
    const named = { ...trade, contract: { ...trade.contract, currency } };
    expect(withDollarContract(named)).toBe(named);
    expect(withDollarContract(trade, rateOn).contract).toMatchObject({ currency: 'USD', quote: 'JPY', usdRate: 0.00625 });
  });

  it('gets another rate when it is closed again at another price', () => {
    const first = withDollarContract(draft());
    expect(listedContract(first.contract)).toEqual(draft().contract);
    const again = withDollarContract({ ...first, exitPrice: 160, contract: listedContract(first.contract) });
    expect(again.contract.usdRate).toBeCloseTo(1 / 160, 10);
  });

  it('leaves dollars, coins and shares alone', () => {
    const gold = typed('XAUUSD', { entry: 2000, stop: 1990, exit: 2010 });
    const coin = { id: 'c', pair: 'BTCUSDT', assetClass: 'crypto', quantity: 1, entryPrice: 100, exitPrice: 110, pnl: 10, netPnl: 10 };
    const future = { ...gold, pair: 'MGC', contract: { symbol: 'MGC', pointValue: 10, tickSize: 0.1, contracts: 1 } };
    for (const trade of [gold, coin, future]) {
      expect(withDollarContract(trade, rateOn)).toBe(trade);
      expect(tradeInDollars(trade, rateOn)).toBe(trade);
    }
    expect(contractNotional(gold)).toBe(2000 * 100 * 0.1);
  });
});

describe('a list of trades', () => {
  it('is the same list while nothing in it had to be turned', () => {
    const list = [tradeInDollars(usdJpy()), { id: 'coin', pair: 'BTCUSDT' }];
    expect(tradesInDollars(list, rateOn)).toBe(list);
    const old = [...list, usdJpy()];
    const out = tradesInDollars(old, rateOn);
    expect(out).not.toBe(old);
    expect(out[0]).toBe(old[0]);
    expect(isInDollars(out[2])).toBe(true);
  });
});

describe('the rate as text', () => {
  it('is written the way the market writes the pair', () => {
    expect(rateText(tradeInDollars(usdJpy()).contract)).toBe('1 USD = 152.00 JPY');
    expect(rateText({ quote: 'CAD', usdRate: 1 / 1.4335 })).toBe('1 USD = 1.4335 CAD');
    expect(rateText({ quote: 'EUR', usdRate: 1.07124 })).toBe('1 EUR = 1.0712 USD');
    expect(rateNumber({ quote: 'EUR', usdRate: 1.07124 })).toBe('1.0712');
    expect(rateNumber({ currency: 'USD' })).toBe('');
    expect(rateText({ currency: 'USD' })).toBe('');
    expect(rateText(undefined)).toBe('');
  });
});
