import { describe, expect, it } from 'vitest';
import { newestSaved, readSavedReplay, replayTradeRecord, toSavedReplay } from './replaySession';
import { closeByHand, enterAtMarket, followExit, runCandle } from './replayEngine';
import { sessionForDate } from './backtestForm';

const ENTRY = Date.parse('2026-11-11T13:35Z');
const trade = (over = {}) => ({ id: 'x1', direction: 'long', type: 'stop', entry: 4100, stop: 4095, targets: [{ price: 4115, fraction: 0.5, toEntry: true }, { price: 4130, fraction: 0.5 }], ...over });

describe('a replayed trade as a backtest record', () => {
  it('fills what the manual form asks for, and more', () => {
    let position = enterAtMarket(trade(), 4100, ENTRY);
    ({ position } = runCandle({ position }, { t: ENTRY, o: 4100, h: 4116, l: 4098, c: 4114 }));
    ({ position } = runCandle({ position }, { t: ENTRY + 300000, o: 4114, h: 4120, l: 4099, c: 4101 }));
    const follow = { ...followExit(position), best: 4128 };
    const record = replayTradeRecord({
      position, symbol: 'XAUUSD', timeframe: '5m', strategy: 'Breakout', trigger: '', decimals: 2, feed: 'GC', runId: 'run1', chart: 'packed', follow,
    });
    expect(record).toMatchObject({
      pair: 'XAUUSD', direction: 'long', strategy: 'Breakout', trigger: '', timeframe: '5m', date: new Date(ENTRY).toISOString(),
      session: sessionForDate(new Date(ENTRY)), rResult: 1.5, result: 'win', maxR: 3.2, stopDistancePct: 0.122,
      source: 'replay', replayId: 'x1', replayRun: 'run1', entryPrice: 4100, stopLoss: 4095, takeProfit: 4130, exitPrice: 4107.5,
      exitDate: new Date(ENTRY + 300000).toISOString(), exitReason: 'breakeven', maeR: 0.4, potentialR: 5.6, chart: 'packed',
    });
    expect(record.exits).toEqual([
      { price: 4115, percent: 50, date: new Date(ENTRY).toISOString(), reason: 'target', r: 3 },
      { price: 4100, percent: 50, date: new Date(ENTRY + 300000).toISOString(), reason: 'breakeven', r: 0 },
    ]);
    // Firestore refuses undefined, and the rules cap a trade at 60 fields.
    expect(Object.values(record)).not.toContain(undefined);
    expect(Object.keys(record).length).toBeLessThan(50);
  });

  it('keeps the economic news that go with it, with what was known when it closed', () => {
    const at = Date.parse('2026-11-11T13:30Z');
    const news = [
      { id: 'cpi', kind: 'cpi', at, values: [0.4, 3.7], previous: [0.2, null] },
      { id: 'fomc', kind: 'fomc', at: at + 5.5 * 3600000, values: [4, 4.25], previous: [3.75, 4] },
    ];
    const position = closeByHand(enterAtMarket(trade({ targets: [] }), 4100, ENTRY), 1, 4105, ENTRY + 600000);
    const record = (more) => replayTradeRecord({ position, symbol: 'XAUUSD', timeframe: '5m', decimals: 2, clock: ENTRY + 600000, ...more });
    expect(record({ news }).news).toEqual([
      { kind: 'cpi', at: '2026-11-11T13:30:00.000Z', values: [0.4, 3.7], previous: [0.2, null] },
      { kind: 'fomc', at: '2026-11-11T19:00:00.000Z', values: [], previous: [3.75, 4] },
    ]);
    expect(record()).not.toHaveProperty('news');
  });

  it('calls a loss a loss and a flat trade breakeven', () => {
    const record = (price) => replayTradeRecord({ position: closeByHand(enterAtMarket(trade({ targets: [] }), 4100, ENTRY), 1, price, ENTRY + 1), symbol: 'XAUUSD', timeframe: '5m', decimals: 2 });
    expect(record(4095)).toMatchObject({ rResult: -1, result: 'loss', takeProfit: null, exitReason: 'manual' });
    expect(record(4100)).toMatchObject({ rResult: 0, result: 'breakeven', maxR: 0, potentialR: 0 });
  });
});

describe('the saved place', () => {
  const session = {
    symbol: 'XAUUSD', source: { id: 'worker', symbol: 'GC', asset: 'futures' }, timeframes: ['4H', '5m'], base: '5m', clock: ENTRY, position: null, ticket: undefined, runId: 'r',
  };

  it('is read back with its market and its price source', () => {
    const saved = readSavedReplay(toSavedReplay(session, 5));
    expect(saved).toMatchObject({ clock: ENTRY, timeframes: ['4H', '5m'], updatedAt: 5, ticket: null, follows: [], drawings: [] });
    expect(saved.market.kind).toBe('metal');
    expect(saved.source).toMatchObject({ id: 'worker', symbol: 'GC' });
    expect('ticket' in toSavedReplay(session)).toBe(false);
  });

  it('is ignored when it cannot be opened again', () => {
    const good = toSavedReplay(session);
    for (const bad of [null, {}, { ...good, v: 9 }, { ...good, symbol: 'GER40' }, { ...good, clock: 'x' }, { ...good, timeframes: ['3m'] }, { ...good, source: { id: 'gone' } }, { ...good, base: '7m' }]) {
      expect(readSavedReplay(bad)).toBeNull();
    }
  });

  it('takes the newer copy of this device and the account', () => {
    expect(newestSaved({ updatedAt: 1 }, { updatedAt: 2 }).updatedAt).toBe(2);
    expect(newestSaved({ updatedAt: 3 }, { updatedAt: 2 }).updatedAt).toBe(3);
    expect(newestSaved(null, { updatedAt: 2 }).updatedAt).toBe(2);
    expect(newestSaved(null, null)).toBeNull();
  });
});
