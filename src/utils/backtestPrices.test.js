import { describe, expect, it } from 'vitest';
import {
  EMPTY_PRICES, MAX_EXITS, addExit, exitsProblem, followPrices, hasPrices, isAdvancedJournal, measuredByPrices, measuredExits,
  priceScale, pricesProblem, pricesToForm, pricesToSave, readExits, removeExit,
} from './backtestPrices';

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
    expect(pricesToForm({ ...long, takeProfit: null })).toEqual({ entryPrice: 200, stopLoss: 199, takeProfit: '', exitPrice: 203, exits: [] });
  });

  it('never touches the prices of the simulator', () => {
    expect(pricesToSave(form(), { ...long, source: 'replay' })).toEqual({});
  });

  describe('closed in parts', () => {
    // Half at 6R, and the rest at 18R: 12R for the whole trade.
    const parts = { ...short, stopLoss: 4404, takeProfit: 4380, exitPrice: '', exits: [{ price: '4376', percent: '50' }, { price: '4328', percent: '' }] };

    it('measures each part, and the whole trade by the size of each', () => {
      expect(measuredExits(parts)).toEqual([{ price: 4376, percent: 50, r: 6 }, { price: 4328, percent: 50, r: 18 }]);
      expect(measuredByPrices(parts)).toEqual({ stopDistancePct: 0.091, rResult: 12 });
      const thirds = { ...long, exits: [{ price: 202, percent: 70 }, { price: 204, percent: 20 }, { price: 199, percent: 10 }] };
      expect(measuredByPrices(thirds).rResult).toBe(2.1);
    });

    it('gives the last exit what the others left', () => {
      const percents = (...typed) => readExits({ exits: typed.map((percent) => ({ price: 1, percent })) }).map((x) => x.percent);
      expect(percents('25', '')).toEqual([25, 75]);
      expect(percents('33.33', '33.33', '')).toEqual([33.33, 33.33, 33.34]);
      expect(percents('50', '80')).toEqual([50, 50]);
      // Nothing left for the last one, or a part without a size.
      expect(percents('100', '')).toEqual([100, null]);
      expect(percents('60', '70', '')).toEqual([60, null, null]);
      expect(percents('', '')).toEqual([null, null]);
      expect(percents('-5', '')).toEqual([null, null]);
    });

    it('says nothing about the whole until every part has a price', () => {
      const half = { ...parts, exits: [{ price: '4376', percent: '50' }, { price: '', percent: '' }] };
      expect(measuredByPrices(half)).toEqual({ stopDistancePct: 0.091, rResult: null });
      expect(measuredExits(half).map((x) => x.r)).toEqual([6, null]);
      expect(exitsProblem(half)).toBe('חסר מחיר באחת היציאות.');
      expect(exitsProblem(parts)).toBe('');
      expect(exitsProblem(form())).toBe('');
      // Opened and left empty: a trade without exits.
      expect(exitsProblem({ ...half, exits: addExit(form()) })).toBe('');
      const over = { ...parts, exits: [{ price: 1, percent: 100 }, { price: 1, percent: '' }] };
      expect(exitsProblem(over)).toBe('האחוזים של היציאות לא מסתדרים: לאחרונה לא נשאר כלום.');
      expect(pricesProblem(over)).toBe('צריך אחוז לכל יציאה, וביחד פחות מ-100. השאר הולך לאחרונה.');
      expect(pricesProblem(parts)).toBe('');
    });

    it('fills the R while the exits are typed, and leaves an R that was typed', () => {
      const start = typed(form({ direction: 'short' }), { entryPrice: '4400', stopLoss: '4404', exitPrice: '4376' });
      expect(start.rResult).toBe(6);
      const split = typed(start, { exits: addExit(start) });
      expect(split.exits).toEqual([{ price: '4376', percent: 50 }, { price: '', percent: '' }]);
      expect(split.rResult).toBe('');
      const done = typed(split, { exits: [split.exits[0], { price: '4328', percent: '' }] });
      expect(done).toMatchObject({ rResult: 12, result: 'win' });
      expect(typed({ ...done, rResult: '11.5' }, { exits: parts.exits.slice(0, 1).concat({ price: '4400', percent: '' }) }).rResult).toBe('11.5');
    });

    it('splits the last part again, and goes back to one exit', () => {
      const three = { ...parts, exits: addExit(parts) };
      expect(readExits(three).map((x) => x.percent)).toEqual([50, 25, 25]);
      expect(three.exits.map((x) => x.price)).toEqual(['4376', '4328', '']);
      expect(removeExit(three, 2)).toEqual({ exits: [{ price: '4376', percent: '50' }, { price: '4328', percent: 25 }] });
      expect(removeExit(parts, 0)).toEqual({ exits: [], exitPrice: '4328' });
      let many = parts;
      for (let i = 0; i < 9; i += 1) many = { ...many, exits: addExit(many) };
      expect(many.exits).toHaveLength(MAX_EXITS);
      expect(readExits(many).reduce((sum, x) => sum + x.percent, 0)).toBeCloseTo(100, 6);
    });

    it('saves the exits with their average, reads them back, and clears them', () => {
      const saved = pricesToSave(parts);
      expect(saved).toEqual({ entryPrice: 4400, stopLoss: 4404, takeProfit: 4380, exitPrice: 4352, exits: [{ price: 4376, percent: 50 }, { price: 4328, percent: 50 }] });
      expect(measuredByPrices({ ...saved, direction: 'short' }).rResult).toBe(12);
      const again = { direction: 'short', ...pricesToForm(saved) };
      expect(again.exits).toEqual(saved.exits);
      expect(pricesToSave(again, saved)).toEqual(saved);
      expect(pricesToSave({ ...again, exits: [], exitPrice: '4376' }, saved)).toMatchObject({ exitPrice: 4376, exits: null });
      expect(pricesToSave({ ...again, exits: addExit(form()) }, saved)).toMatchObject({ exitPrice: null, exits: null });
      // A trade that never had parts gets no new field.
      expect(pricesToSave(form({ exitPrice: '203', entryPrice: '200' }))).toEqual({ entryPrice: 200, exitPrice: 203 });
    });

    it('puts every part on the line', () => {
      expect(priceScale(parts)).toEqual({ entry: 5.3, exit: 68.4, targetR: 5, exitR: 12, parts: [{ at: 36.8, r: 6 }, { at: 100, r: 18 }], target: 31.6, furthestR: 18 });
    });

    it('leaves the exits of the simulator to the simulator', () => {
      const replay = { ...short, source: 'replay', exitPrice: 4391, exits: [{ price: 4390, percent: 50, r: 2 }, { price: 4392, percent: 50, r: 1.6 }] };
      expect(measuredByPrices(replay).rResult).toBe(1.8);
      expect(pricesToSave(form(), replay)).toEqual({});
    });
  });

  it('knows an advanced journal by the choice, and until there is one by its trades', () => {
    expect(isAdvancedJournal({ advanced: true }, [])).toBe(true);
    expect(isAdvancedJournal({ advanced: false }, [long])).toBe(false);
    expect(isAdvancedJournal({}, [{ rResult: 2 }, long])).toBe(true);
    expect(isAdvancedJournal({}, [{ rResult: 2 }])).toBe(false);
    expect(isAdvancedJournal(null)).toBe(false);
    // The simulator writes prices in every journal.
    expect(hasPrices({ ...long, source: 'replay' })).toBe(false);
    expect(hasPrices({ entryPrice: null, stopLoss: 0 })).toBe(false);
  });

  it('puts the trade on a line from the stop to the target', () => {
    // 1R of risk and 4R to the target: the entry is a fifth of the way.
    expect(priceScale(long)).toEqual({ entry: 20, exit: 80, targetR: 4, exitR: 3 });
    expect(priceScale(short)).toEqual({ entry: 16.7, exit: 83.3, targetR: 5, exitR: 4 });
    // Closed further than the target, and worse than the stop: the line grows to hold them.
    expect(priceScale({ ...long, exitPrice: 208 })).toEqual({ entry: 11.1, exit: 100, targetR: 4, exitR: 8, target: 55.6, furthestR: 8 });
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
