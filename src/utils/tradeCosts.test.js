import { describe, expect, it } from 'vitest';
import { computeTradeFields } from './calculations';
import {
  costFields, costInputs, costsToSave, formCosts, sumTradeCosts, tradeCosts, typedNumber,
} from './tradeCosts';

// Made-up gold trade: 10 points x $100 x 0.1 lot = $100 before costs.
const gold = {
  pair: 'XAUUSD', direction: 'long', assetClass: 'futures_cme', status: 'closed',
  entryPrice: 2000, exitPrice: 2010, stopLoss: 1995, quantity: 0.1, leverage: 1, fees: 0,
  contract: { symbol: 'XAUUSD', pointValue: 100, tickSize: 0.01, contracts: 0.1, kind: 'cfd' },
};

describe('sumTradeCosts', () => {
  it('adds commission and swap in dollars, with a swap that was paid as a minus', () => {
    expect(sumTradeCosts([])).toBe(0);
    expect(sumTradeCosts([{ fees: 2 }, { fees: 3, commission: 1, swap: 2 }, { fees: 0, commission: 1, swap: -5 }])).toBe(1);
    expect(sumTradeCosts([{ fees: 2 }, { fees: 500, contract: { currency: 'JPY' } }, { fees: 1, contract: { currency: 'USD' } }])).toBe(3);
  });
});

describe('tradeCosts', () => {
  it('reads commission and swap while they add up to the total', () => {
    expect(tradeCosts({ fees: 3.5, commission: 1.5, swap: 2 }))
      .toEqual({ commission: 1.5, swap: 2, total: 3.5, split: true });
    expect(tradeCosts({ fees: 0, commission: 0, swap: 0 }))
      .toEqual({ commission: 0, swap: 0, total: 0, split: true });
  });

  it('keeps a swap paid to the trader that is larger than the commission', () => {
    expect(tradeCosts({ fees: 0, commission: 0.5, swap: -2 }))
      .toEqual({ commission: 0.5, swap: -2, total: -1.5, split: true });
  });

  it('gives an older trade its fees as the commission and no swap', () => {
    expect(tradeCosts({ fees: 5 })).toEqual({ commission: 5, swap: 0, total: 5, split: false });
    expect(tradeCosts({ fees: '1.5' })).toEqual({ commission: 1.5, swap: 0, total: 1.5, split: false });
    for (const trade of [{ fees: 0 }, {}, null, { fees: 'x' }]) {
      expect(tradeCosts(trade)).toEqual({ commission: 0, swap: 0, total: 0, split: false });
    }
  });

  it('believes the total when a later write changed only the total', () => {
    expect(tradeCosts({ fees: 9, commission: 1.5, swap: 2 }))
      .toEqual({ commission: 9, swap: 0, total: 9, split: false });
  });
});

describe('costFields', () => {
  it('stores a total that is never negative, without float noise', () => {
    expect(costFields(0.1, 0.2)).toEqual({ commission: 0.1, swap: 0.2, fees: 0.3 });
    expect(costFields(0.5, -2)).toEqual({ commission: 0.5, swap: -2, fees: 0 });
    expect(Object.is(costFields(-0, -0).swap, 0)).toBe(true);
  });
});

describe('net P&L of a stored trade', () => {
  it('is the price P&L less the commission and the swap', () => {
    const out = computeTradeFields({ ...gold, ...costFields(1.5, 2) });
    expect(out.pnl).toBeCloseTo(100, 8);
    expect(out.netPnl).toBeCloseTo(96.5, 8);
  });

  it('is above the price P&L when the broker paid more swap than it charged', () => {
    const out = computeTradeFields({ ...gold, ...costFields(0.5, -2) });
    expect(out.pnl).toBeCloseTo(100, 8);
    expect(out.netPnl).toBeCloseTo(101.5, 8);
  });

  it('turns a small win into a loss, and a small loss into a win, by the costs', () => {
    expect(computeTradeFields({ ...gold, exitPrice: 2000.1, ...costFields(3, 0) }).result).toBe('loss');
    expect(computeTradeFields({ ...gold, exitPrice: 1999.9, ...costFields(0, -3) }).result).toBe('win');
  });

  it('is what it was for a trade that only has fees, or none', () => {
    expect(computeTradeFields({ ...gold, fees: 7 }).netPnl).toBeCloseTo(93, 8);
    expect(computeTradeFields(gold).netPnl).toBeCloseTo(100, 8);
  });
});

describe('formCosts', () => {
  it('takes commission and swap as costs, 0 while they are empty', () => {
    expect(formCosts({})).toEqual({
      commission: 0, swap: 0, fees: 0, total: 0, fromNet: false, brokerNet: null,
    });
    expect(formCosts({ commission: '1.5', swap: '2', gross: 100 }))
      .toMatchObject({ commission: 1.5, swap: 2, fees: 3.5, total: 3.5 });
  });

  it('reads a minus, the way brokers print a charge, as a cost', () => {
    expect(formCosts({ commission: '-1.5', swap: '-2', gross: 100 }))
      .toMatchObject({ commission: 1.5, swap: 2, total: 3.5 });
  });

  it('takes a swap marked as credit off the costs, whatever its sign', () => {
    for (const swap of ['2', '-2']) {
      expect(formCosts({ commission: '0.5', swap, swapCredit: true, gross: 100 }))
        .toMatchObject({ commission: 0.5, swap: -2, fees: 0, total: -1.5 });
    }
  });

  it('works out the commission from the net the broker shows', () => {
    expect(formCosts({ commission: '9', swap: '2', brokerNet: '96.8', gross: 100 }))
      .toEqual({ commission: 1.2, swap: 2, fees: 3.2, total: 3.2, fromNet: true, brokerNet: 96.8 });
    expect(formCosts({ brokerNet: '-41.3', gross: -40 })).toMatchObject({ commission: 1.3, total: 1.3 });
    expect(formCosts({ brokerNet: '0', gross: 1.3 })).toMatchObject({ commission: 1.3, brokerNet: 0 });
  });

  it('puts the net over the commission preset, and the preset over the typed commission', () => {
    expect(formCosts({ commission: '9', presetCommission: 4, gross: 100 }).commission).toBe(4);
    expect(formCosts({ commission: '9', presetCommission: 0, gross: 100 }).commission).toBe(0);
    expect(formCosts({ presetCommission: 4, brokerNet: '99', gross: 100 }).commission).toBe(1);
  });

  it('waits with the net until there is a gross P&L', () => {
    expect(formCosts({ commission: '0.7', brokerNet: '96.8' }))
      .toMatchObject({ commission: 0.7, fromNet: false, brokerNet: null });
  });

  it('keeps a net above the gross as a credit', () => {
    const costs = formCosts({ brokerNet: '100.5', gross: 100 });
    expect(costs).toMatchObject({ commission: -0.5, fees: 0, total: -0.5 });
    expect(computeTradeFields({ ...gold, ...costsToSave(costs) }).netPnl).toBeCloseTo(100.5, 8);
  });

  it('gives back exactly the typed net, whatever the prices left behind the decimals', () => {
    for (const [entryPrice, exitPrice, size, net] of [
      [2000.13, 2004.58, 0.09, 39.3], [1999.99, 1987.31, 0.03, -38.77], [2411.4, 2411.41, 1, 0.13],
    ]) {
      const trade = {
        ...gold, entryPrice, exitPrice, quantity: size, contract: { ...gold.contract, contracts: size },
      };
      const { pnl } = computeTradeFields(trade);
      const saved = { ...trade, ...costsToSave(formCosts({ brokerNet: String(net), gross: pnl })) };
      expect(computeTradeFields(saved).netPnl).toBeCloseTo(net, 7);
    }
  });
});

describe('costsToSave', () => {
  const typed = (input) => formCosts({ gross: 100, ...input });

  it('writes the total and its parts on a new trade, 0 by default', () => {
    expect(costsToSave(typed({}))).toEqual({ fees: 0, commission: 0, swap: 0 });
    expect(costsToSave(typed({ commission: '1.5', swap: '2' }))).toEqual({ fees: 3.5, commission: 1.5, swap: 2 });
  });

  it('leaves a trade from before the split in the shape it had', () => {
    expect(costsToSave(typed({ commission: '5' }), { fees: 5 })).toEqual({ fees: 5 });
    expect(costsToSave(typed({}), { fees: 0 })).toEqual({ fees: 0 });
  });

  it('adds the parts to an older trade once it needs them', () => {
    expect(costsToSave(typed({ commission: '5', swap: '1' }), { fees: 5 })).toEqual({ fees: 6, commission: 5, swap: 1 });
    expect(costsToSave(typed({ swap: '3', swapCredit: true }), { fees: 0 })).toEqual({ fees: 0, commission: 0, swap: -3 });
  });

  it('remembers a net typed from the broker, and forgets it once it is gone', () => {
    expect(costsToSave(typed({ brokerNet: '98' }))).toEqual({ fees: 2, commission: 2, swap: 0, brokerNet: 98 });
    expect(costsToSave(typed({ commission: '2' }), { fees: 2, commission: 2, swap: 0, brokerNet: 98 }))
      .toEqual({ fees: 2, commission: 2, swap: 0, brokerNet: null });
  });
});

describe('costInputs - a stored trade back in the form', () => {
  const reopened = (trade) => formCosts({ gross: 100, ...costInputs(trade) });

  it('shows the fees of an older trade as its commission, and nothing when it had none', () => {
    expect(costInputs({ fees: 5, netPnl: 95 })).toEqual({ commission: '5', swap: '', swapCredit: false, brokerNet: '' });
    expect(costInputs({ fees: 0, netPnl: 100 })).toEqual({ commission: '', swap: '', swapCredit: false, brokerNet: '' });
    expect(costInputs({ fees: 5.079000000030001 }).commission).toBe('5.079');
  });

  it('shows the swap as a plain number with its direction', () => {
    expect(costInputs({ fees: 3.5, commission: 1.5, swap: 2 })).toMatchObject({ commission: '1.5', swap: '2', swapCredit: false });
    expect(costInputs({ fees: 0, commission: 0.5, swap: -2 })).toMatchObject({ commission: '0.5', swap: '2', swapCredit: true });
  });

  it('shows a net typed from the broker only while it is still the net of the trade', () => {
    expect(costInputs({ fees: 2, commission: 2, swap: 0, brokerNet: 98, netPnl: 98.0000000001 }).brokerNet).toBe('98');
    expect(costInputs({ fees: 2, commission: 2, swap: 0, brokerNet: 98, netPnl: 97 }).brokerNet).toBe('');
    expect(costInputs({ fees: 2, commission: 2, swap: 0, brokerNet: null, netPnl: 97 }).brokerNet).toBe('');
  });

  it('opens and saves again without moving the costs', () => {
    for (const costs of [[1.5, 2], [0.5, -2], [0, 0], [-0.5, 0], [-0.5, 2], [0.3, -0.3]]) {
      const fields = costFields(...costs);
      const trade = { ...fields, netPnl: 100 - costs[0] - costs[1] };
      expect(costsToSave(reopened(trade), trade)).toMatchObject(fields);
    }
    expect(costsToSave(reopened({ fees: 7, netPnl: 93 }), { fees: 7 })).toEqual({ fees: 7 });
  });
});

describe('typedNumber', () => {
  it('is null until there is a number', () => {
    expect([typedNumber(''), typedNumber('-'), typedNumber(undefined)]).toEqual([null, null, null]);
    expect([typedNumber('0'), typedNumber('-12.4'), typedNumber(3)]).toEqual([0, -12.4, 3]);
  });
});
