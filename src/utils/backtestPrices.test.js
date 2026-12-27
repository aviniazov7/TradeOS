import { describe, expect, it } from 'vitest';
import { EMPTY_PRICES, followPrices, measuredByPrices, priceScale, pricesProblem, pricesToForm, pricesToSave } from './backtestPrices';

const long = { direction: 'long', entryPrice: 200, stopLoss: 199, takeProfit: 204, exitPrice: 203 };
const short = { direction: 'short', entryPrice: 4400, stopLoss: 4405, takeProfit: 4375, exitPrice: 4380 };
const form = (over) => ({ direction: 'long', stopDistancePct: '', rResult: '', result: 'win', ...EMPTY_PRICES, ...over });
/** The form as it is after typing these one by one. */
const typed = (start, fields) => Object.entries(fields).reduce((f, [key, value]) => followPrices(f, { ...f, [key]: value }), start);

describe('the prices of a backtest trade typed in by hand', () => {
  it('measures the stop and the R, for both directions', () => {
    expect(measuredByPrices(long)).toEqual({ stopDistancePct: 0.5, rResult: 3 });
    expect(measuredByPrices(short)).toEqual({ stopDistancePct: 0.114, rResult: 4 });
    expect(measuredByPrices({ ...long, exitPrice: 199 }).rResult).toBe(-1);
    expect(Object.is(measuredByPrices({ ...long, exitPrice: 199.9999 }).rResult, 0)).toBe(true);
  });

  it('says nothing when a price is missing or the stop is on the wrong side', () => {
    expect(measuredByPrices({ ...long, stopLoss: '' })).toEqual({ stopDistancePct: null, rResult: null });
    expect(measuredByPrices({ ...long, exitPrice: '' })).toEqual({ stopDistancePct: 0.5, rResult: null });
    expect(measuredByPrices({ ...long, direction: 'short' })).toEqual({ stopDistancePct: null, rResult: null });
    expect(measuredByPrices({ ...long, stopLoss: 200 })).toEqual({ stopDistancePct: null, rResult: null });
  });

  it('fills the stop, the R and the result while the prices are typed', () => {
    const f = typed(form(), { entryPrice: '200', stopLoss: '199', exitPrice: '198' });
    expect(f).toMatchObject({ stopDistancePct: 0.5, rResult: -2, result: 'loss' });
    expect(typed(f, { exitPrice: '200' })).toMatchObject({ rResult: 0, result: 'breakeven' });
    // Cleared with the price it was measured by.
    expect(typed(f, { stopLoss: '' })).toMatchObject({ stopDistancePct: '', rResult: '' });
    expect(typed(f, { direction: 'short' })).toMatchObject({ stopDistancePct: '', rResult: '' });
  });

  it('leaves what the user typed, also a result of zero', () => {
    const prices = { entryPrice: '200', stopLoss: '199', exitPrice: '203' };
    expect(typed(form({ rResult: 4.72, stopDistancePct: 0.1 }), prices)).toMatchObject({ rResult: 4.72, stopDistancePct: 0.1, result: 'win' });
    expect(typed(form({ rResult: 0, result: 'breakeven' }), prices)).toMatchObject({ rResult: 0, result: 'breakeven', stopDistancePct: 0.5 });
    // Half was taken earlier: typed after the prices, and kept when the target is added.
    const own = { ...typed(form(), prices), rResult: '2.4' };
    expect(typed(own, { takeProfit: '204', exitPrice: '203.5' }).rResult).toBe('2.4');
  });

  it('saves only prices that are there, and clears one that was removed', () => {
    expect(pricesToSave(form())).toEqual({});
    expect(pricesToSave(form({ entryPrice: '200', stopLoss: '-3', takeProfit: 'x' }))).toEqual({ entryPrice: 200 });
    expect(pricesToSave(form({ entryPrice: '200' }), long)).toEqual({ entryPrice: 200, stopLoss: null, takeProfit: null, exitPrice: null });
    expect(pricesToForm({ ...long, takeProfit: null })).toEqual({ entryPrice: 200, stopLoss: 199, takeProfit: '', exitPrice: 203 });
  });

  it('never touches the prices of the simulator', () => {
    expect(pricesToSave(form(), { ...long, source: 'replay' })).toEqual({});
  });

  it('puts the trade on a line from the stop to the target', () => {
    // 1R of risk and 4R to the target: the entry is a fifth of the way.
    expect(priceScale(long)).toEqual({ entry: 20, exit: 80, targetR: 4, exitR: 3 });
    expect(priceScale(short)).toEqual({ entry: 16.7, exit: 83.3, targetR: 5, exitR: 4 });
    // Closed further than the target, and worse than the stop: the line grows to hold them.
    expect(priceScale({ ...long, exitPrice: 208 })).toEqual({ entry: 11.1, exit: 100, targetR: 4, exitR: 8 });
    expect(priceScale({ ...long, exitPrice: 198 })).toMatchObject({ exit: 0, exitR: -2 });
    expect(priceScale({ ...long, exitPrice: '' })).toEqual({ entry: 20, exit: null, targetR: 4, exitR: null });
  });

  it('has no line without a stop, or with nothing to measure to', () => {
    expect(priceScale({ ...long, stopLoss: '' })).toBeNull();
    expect(priceScale({ ...long, stopLoss: 201 })).toBeNull();
    expect(priceScale({ ...long, takeProfit: '', exitPrice: '' })).toBeNull();
    expect(priceScale({ ...long, takeProfit: 150, exitPrice: '' })).toBeNull();
  });

  it('explains prices that do not fit the direction', () => {
    expect(pricesProblem(long)).toBe('');
    expect(pricesProblem(short)).toBe('');
    expect(pricesProblem({ ...long, stopLoss: 201 })).toBe('ב-Long הסטופ צריך להיות מתחת לכניסה.');
    expect(pricesProblem({ ...short, takeProfit: 4500 })).toBe('ב-Short היעד צריך להיות מתחת לכניסה.');
    expect(pricesProblem({ direction: 'long', stopLoss: 5 })).toBe('');
  });
});
