import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chartNote, chartTimeframes, entryFit, firstTimeframe, floatingResult, freshness, priceShift, tradeDrawing, tradeMarket, tradeTimes, waitsForEntry,
} from './tradeChart';

const utc = (text) => Date.parse(`${text}Z`);
const MIN = 60000;
const HOUR = 60 * MIN;
const NOW = utc('2026-12-23T12:00');

const trade = (over = {}) => ({
  pair: 'BTCUSDT', assetClass: 'crypto', direction: 'long', status: 'closed', orderType: 'market', entryPrice: 100, stopLoss: 95, originalStopLoss: 95, exitPrice: 110,
  quantity: 2, positionSize: 200, entryDate: new Date('2026-12-20T10:07:00Z'), exitDate: new Date('2026-12-20T15:30:00Z'), ...over,
});
const cfd = (symbol, over = {}) => trade({ pair: symbol, assetClass: 'futures_cme', contract: { symbol, kind: 'cfd', pointValue: 1, contracts: 1, currency: 'USD' }, ...over });
const open = (over = {}) => trade({ status: 'open', exitPrice: 0, exitDate: null, ...over });
const flat = (t, low, high) => ({ t, o: low, h: high, l: low, c: high });

describe('where the prices of a trade come from', () => {
  const from = (t) => { const m = tradeMarket(t); return m && { kind: m.kind, near: Boolean(m.near), sources: m.sources.map((s) => `${s.id} ${s.asset || s.category || ''} ${s.symbol}`.replace(/ +/g, ' ')) }; };

  it('a coin is on the exchange', () => {
    expect(from(trade())).toEqual({ kind: 'crypto', near: false, sources: ['bybit linear BTCUSDT', 'bybit spot BTCUSDT', 'binance BTCUSDT'] });
    expect(from(trade({ pair: 'BTC/USDT' })).sources[0]).toBe('bybit linear BTCUSDT');
    // At a broker too.
    expect(from(cfd('BTCUSD'))).toMatchObject({ kind: 'crypto', near: false });
    // Not in our list, and priced in another coin.
    expect(from(trade({ pair: 'NEWCOIN' })).sources).toContain('bybit linear NEWCOINUSDT');
    expect(from(trade({ pair: 'ETHBTC' })).sources).toContain('bybit spot ETHBTC');
    expect(from(trade({ pair: 'KPEPEUSDT' })).sources.at(-1)).toBe('bybit linear 1000PEPEUSDT');
  });

  it('gold is on the exchange first, and then by its future', () => {
    expect(from(cfd('XAUUSD'))).toEqual({ kind: 'metal', near: true, sources: ['bybit linear XAUUSDT', 'worker futures GC'] });
  });

  it('forex, indices, futures and shares are on Yahoo', () => {
    expect(from(cfd('EURUSD'))).toEqual({ kind: 'forex', near: false, sources: ['worker stocks EURUSD=X'] });
    expect(from(cfd('NAS100'))).toEqual({ kind: 'index', near: true, sources: ['worker futures NQ'] });
    expect(from(cfd('GER40'))).toEqual({ kind: 'world', near: true, sources: ['worker futures GER40'] });
    expect(from(trade({ pair: 'MES', assetClass: 'futures_cme' }))).toEqual({ kind: 'future', near: true, sources: ['worker futures MES'] });
    expect(from(trade({ pair: 'ESH7', assetClass: 'futures_cme' })).sources).toEqual(['worker futures ES']);
    expect(from(trade({ pair: 'AAPL', assetClass: 'stocks' }))).toEqual({ kind: 'stock', near: false, sources: ['worker stocks AAPL'] });
    // ES is also a share, and in a journal of shares it is one.
    expect(from(trade({ pair: 'ES', assetClass: 'stocks' })).kind).toBe('stock');
    expect(from(trade({ pair: 'BRK.B', assetClass: 'stocks' }))).toEqual({ kind: 'stock', near: false, sources: ['worker stocks BRK-B'] });
    expect(from(trade({ pair: 'TEVA.TA', assetClass: 'stocks' })).kind).toBe('world');
    expect(tradeMarket(trade({ pair: 'PENNY', assetClass: 'stocks', entryPrice: 0.42 })).decimals).toBe(4);
  });

  it('is nowhere for the demo, and for a contract nobody serves', () => {
    expect(tradeMarket(trade({ demo: true }))).toBeNull();
    expect(tradeMarket(trade({ pair: '6E', assetClass: 'futures_cme' }))).toBeNull();
    expect(tradeMarket(null)).toBeNull();
  });
});

describe('when a trade went in and out', () => {
  it('takes every fill with its own time', () => {
    const times = tradeTimes(trade({
      entries: [{ price: 100, quantity: 1, date: new Date('2026-12-20T10:07:00Z') }, { price: 98, quantity: 1, date: null }],
      exits: [{ price: 105, percent: 50, date: { toDate: () => new Date('2026-12-20T12:00:00Z') } }, { price: 110, percent: 50, date: null }],
    }));
    expect(times).toEqual({
      open: false, days: false, entryAt: utc('2026-12-20T10:07'), closedAt: utc('2026-12-20T15:30'),
      entries: [{ at: utc('2026-12-20T10:07'), price: 100 }, { at: utc('2026-12-20T10:07'), price: 98 }],
      exits: [{ at: utc('2026-12-20T12:00'), price: 105, percent: 50 }, { at: utc('2026-12-20T15:30'), price: 110, percent: 50 }],
    });
  });

  it('knows an open trade, and one whose close nobody wrote down', () => {
    expect(tradeTimes(open())).toMatchObject({ open: true, closedAt: null, exits: [] });
    expect(tradeTimes(open({ status: 'partial', exits: [{ price: 105, percent: 50, date: new Date('2026-12-20T12:00:00Z') }] }))).toMatchObject({ open: true, closedAt: null, exits: [{ at: utc('2026-12-20T12:00') }] });
    expect(tradeTimes(trade({ exitDate: null }))).toMatchObject({ open: false, closedAt: null, exits: [{ at: null, price: 110 }] });
    // A close before the entry is a mistake. It is drawn at the entry.
    expect(tradeTimes(trade({ exitDate: new Date('2026-12-20T09:00:00Z') })).closedAt).toBe(utc('2026-12-20T10:07'));
    expect(tradeTimes(trade({ entryPrice: 0 }))).toBeNull();
    expect(tradeTimes(trade({ entryDate: 'soon' }))).toBeNull();
  });

  it('puts a date without an hour in the evening of that day', () => {
    const times = tradeTimes(trade({ entryDate: '2026-12-15', exitDate: '2026-12-18' }));
    expect(times.days).toBe(true);
    expect([new Date(times.entryAt).getDate(), new Date(times.entryAt).getHours()]).toEqual([15, 18]);
    expect(chartTimeframes({ market: tradeMarket(trade()), source: tradeMarket(trade()).sources[0], times, own: '15m', now: NOW })).toEqual(['1D']);
  });
});

describe('the timeframes of a trade', () => {
  const frames = (t, now = NOW) => { const market = tradeMarket(t); return chartTimeframes({ market, source: market.sources.at(-1), times: tradeTimes(t), own: t.timeframe, now }); };
  const first = (t, fits = 100, now = NOW) => firstTimeframe({ timeframes: frames(t, now), times: tradeTimes(t), kind: tradeMarket(t).kind, own: t.timeframe, fits, now });
  const lasting = (ms, over = {}) => trade({ exitDate: new Date(utc('2026-12-20T10:07') + ms), ...over });

  it('are what the source still has for its dates', () => {
    expect(frames(trade())).toEqual(['1m', '5m', '15m', '1H', '4H', '1D']);
    expect(frames(trade({ timeframe: '30m' }))).toEqual(['1m', '5m', '15m', '30m', '1H', '4H', '1D']);
    const old = { entryDate: new Date('2026-09-10T10:00:00Z'), exitDate: new Date('2026-09-10T15:00:00Z') };
    expect(frames(cfd('EURUSD', old))).toEqual(['1H', '4H', '1D']);
    expect(frames(cfd('EURUSD', { ...old, status: 'open', exitPrice: 0, exitDate: null }))).toEqual(['1m', '5m', '15m', '1H', '4H', '1D']);
    // Three weeks by the minute are thirty thousand candles.
    expect(frames(lasting(21 * 24 * HOUR), utc('2027-02-01T00:00'))).toEqual(['15m', '1H', '4H', '1D']);
  });

  it('begin with the one it was planned on, when that shows the trade well', () => {
    expect(first(trade({ timeframe: '15m' }))).toBe('15m');
    expect(first(trade({ timeframe: '4H' }))).toBe('5m'); // one candle and a bit
    expect(first(lasting(5 * 24 * HOUR, { timeframe: '15m' }), 100, utc('2026-12-28T00:00'))).toBe('4H');
  });

  it('or with the finest one the screen has room for', () => {
    expect([20 * MIN, 2 * HOUR, 9 * HOUR, 30 * HOUR].map((ms) => first(lasting(ms)))).toEqual(['1m', '5m', '15m', '1H']);
    // On a phone the same trades need longer candles.
    expect([20 * MIN, 2 * HOUR, 9 * HOUR, 30 * HOUR].map((ms) => first(lasting(ms), 32))).toEqual(['1m', '15m', '1H', '4H']);
    // Six days of a share are thirty hours of trading.
    expect(first(trade({ pair: 'AAPL', assetClass: 'stocks', entryDate: new Date('2026-12-08T15:00:00Z'), exitDate: new Date('2026-12-14T18:00:00Z') }))).toBe('1H');
  });

  it('do not go down to minutes for a trade that has just been opened', () => {
    expect(first(open({ entryDate: new Date(NOW - 3 * MIN) }))).toBe('5m');
    expect(first(open({ entryDate: new Date(NOW - 3 * MIN), timeframe: '1H' }))).toBe('1H');
    // In and out in one minute: nobody wrote the real time.
    expect(first(lasting(0))).toBe('15m');
  });
});

describe('a future that stands in for another price', () => {
  const at = utc('2026-12-16T13:07');
  const candles = [flat(at - 2 * MIN, 2660, 2661), flat(at - MIN, 2661, 2662), flat(at, 2662, 2664), flat(at + MIN, 2663, 2665), flat(at + 90 * MIN, 2680, 2682)];

  it('is moved so its candles pass through the fills', () => {
    const shift = priceShift([{ at, price: 2650 }], candles, '1m');
    expect(shift).toBe(-13); // 2661 to 2665 around that minute
    // The exit narrows it down: at 2667.5 the candle is 2680 to 2682.
    expect(priceShift([{ at, price: 2650 }, { at: at + 90 * MIN, price: 2667.5 }], candles, '1m')).toBe(-13.5);
    // An exit that does not agree with the entry is left out.
    expect(priceShift([{ at, price: 2650 }, { at: at + 90 * MIN, price: 2700 }], candles, '1m')).toBe(-13);
  });

  it('stays where it is when it agrees, or when the trade is somewhere else', () => {
    expect(priceShift([{ at, price: 2662.5 }], candles, '1m')).toBe(0);
    expect(priceShift([{ at, price: 2300 }], candles, '1m')).toBeNull();
    expect(priceShift([{ at: at + 10 * HOUR, price: 2650 }], candles, '1m')).toBeNull();
    expect(priceShift([{ at: null, price: 2650 }], candles, '1m')).toBeNull();
  });
});

describe('the trade against the market', () => {
  const at = utc('2026-12-20T10:07');
  const candles = [flat(utc('2026-12-20T10:00'), 99, 101), flat(utc('2026-12-20T10:15'), 100, 104)];
  const fit = (price, over = {}) => entryFit({ times: tradeTimes(trade({ entryPrice: price })), candles, tf: '15m', kind: 'crypto', ...over });

  it('tells an entry that was not traded at that time', () => {
    expect(fit(100)).toBe('ok');
    expect(fit(101.1)).toBe('ok');
    expect(fit(108)).toBe('off');
    expect(fit(10)).toBe('far');
    expect(fit(900)).toBe('far');
    expect(entryFit({ times: { entries: [{ at: at + 9 * HOUR, price: 100 }] }, candles, tf: '15m', kind: 'crypto' })).toBeNull();
    // Sunday, when a share does not trade: nothing to compare with.
    expect(fit(108, { kind: 'stock' })).toBe('ok');
  });

  it('knows a limit order that was not reached yet', () => {
    const waits = (over, list = candles) => { const t = open({ orderType: 'limit', ...over }); return waitsForEntry({ trade: t, times: tradeTimes(t), candles: list, tf: '15m' }); };
    expect(waits({ entryPrice: 90 })).toBe(true);
    expect(waits({ entryPrice: 100.5 })).toBe(false);
    // Reached only before it was written down.
    expect(waits({ entryPrice: 90 }, [flat(at - 2 * HOUR, 88, 92), ...candles])).toBe(true);
    expect(waits({ entryPrice: 90, limitTriggered: true })).toBe(false);
    expect(waits({ entryPrice: 90, orderType: 'market' })).toBe(false);
    // A position of an exchange, with an average price of several fills.
    expect(waits({ entryPrice: 90, source: 'bybit' })).toBe(false);
    // The price jumped over it.
    expect(waits({ entryPrice: 90 }, [flat(at + HOUR, 80, 85)])).toBe(false);
  });

  it('believes the journal about the candle an order was written in', () => {
    // Written seven minutes into a candle that was at its price, and is above it again.
    const wrote = { ...flat(at - 7 * 60000, 89, 104), c: 103 };
    const t = open({ orderType: 'limit', entryPrice: 90 });
    const waits = (over, list) => waitsForEntry({ trade: { ...t, ...over }, times: tradeTimes(t), candles: list, tf: '15m' });
    expect(waits({}, [wrote])).toBe(false);
    expect(waits({ limitTriggered: false }, [wrote])).toBe(true);
    expect(waits({ limitTriggered: false }, [{ ...wrote, c: 89.5 }])).toBe(false);
    expect(waits({ limitTriggered: false }, [wrote, flat(at + 8 * 60000, 89, 104)])).toBe(false);
  });

  it('says what an open trade makes now', () => {
    expect(floatingResult(open(), 107.5)).toEqual({ pnl: 15, r: 1.5 });
    expect(floatingResult(open({ direction: 'short', stopLoss: 105, originalStopLoss: 105 }), 107.5)).toEqual({ pnl: -15, r: -1.5 });
    expect(floatingResult(open({ stopLoss: 0, originalStopLoss: 0, quantity: 0, positionSize: 0 }), 107.5)).toEqual({ pnl: null, r: null });
    // Half a lot of gold: 50 dollars a dollar.
    expect(floatingResult(cfd('XAUUSD', { status: 'open', entryPrice: 2650, stopLoss: 2645, originalStopLoss: 2645, contract: { symbol: 'XAUUSD', kind: 'cfd', pointValue: 100, contracts: 0.5, currency: 'USD' } }), 2652)).toEqual({ pnl: 100, r: 0.4 });
    expect(floatingResult(open(), null)).toBeNull();
  });
});

describe('what is drawn of a trade', () => {
  const draw = (t, options) => { const { lines, box, marks } = tradeDrawing(t, tradeTimes(t), options); return { lines: lines.map((l) => [l.words, l.number, l.price, l.tone, l.dashed].join(' ').replace(/ +/g, ' ')), box, marks }; };
  const at = utc('2026-12-20T10:07');
  const out = utc('2026-12-20T15:30');

  it('an open one: the entry, the stop and the targets in R', () => {
    const { lines, box, marks } = draw(open({ tps: [115, 107.5], stopLoss: 95 }));
    expect(lines).toEqual(['כניסה 100 entry false', 'סטופ -1R 95 stop false', 'TP1 +1.5R 107.5 target false', 'TP2 +3R 115 target false']);
    expect(box).toEqual({ at, until: null, entry: 100, stop: 95, target: 115 });
    expect(marks).toEqual({ entries: [{ at, price: 100 }], exits: [] });
  });

  it('an open one with its stop moved past the entry has nothing at risk', () => {
    const { lines, box } = draw(open({ stopLoss: 102.5, originalStopLoss: 95, takeProfit: 120 }));
    expect(lines).toEqual(['כניסה 100 entry false', 'סטופ +0.5R 102.5 stop false', 'יעד +4R 120 target false']);
    expect(box.stop).toBeUndefined();
  });

  it('an order that waits has no way in yet', () => {
    const { lines, marks } = draw(open({ orderType: 'limit' }), { waits: true });
    expect(lines[0]).toBe('כניסה בלימיט 100 entry true');
    expect(marks.entries).toEqual([]);
  });

  it('a closed one: the first stop, and where it went out', () => {
    const { lines, box, marks } = draw(trade({ stopLoss: 101, originalStopLoss: 95 }));
    expect(lines).toEqual(['כניסה 100 entry false', 'סטופ 95 stop true', 'יציאה 110 profit false']);
    expect(box).toEqual({ at, until: out, entry: 100, stop: 95, target: 110 });
    expect(marks.exits).toEqual([{ at: out, price: 110, tone: 'profit' }]);
  });

  it('a short that lost at its stop has one line there', () => {
    const { lines, box } = draw(trade({ direction: 'short', stopLoss: 105, originalStopLoss: 105, exitPrice: 105.1 }));
    expect(lines).toEqual(['כניסה 100 entry false', 'יציאה בסטופ 105.1 loss false']);
    expect(box).toMatchObject({ stop: 105, target: undefined });
  });

  it('partial exits by the names of the details, and fills at one price together', () => {
    const exits = [{ price: 105, percent: 30 }, { price: 105, percent: 20 }, { price: 95, percent: 50 }];
    expect(draw(trade({ exits })).lines).toEqual(['כניסה 100 entry false', 'TP1 50% 105 profit false', 'יציאה בסטופ 50% 95 loss false']);
    const many = [103, 105, 107, 109].map((price) => ({ price, percent: 25 }));
    const drawn = draw(trade({ exits: many, exitPrice: 106 }));
    expect(drawn.lines).toEqual(['כניסה 100 entry false', 'סטופ 95 stop true', 'יציאה ממוצעת 106 profit false']);
    expect(drawn.marks.exits.map((e) => e.price)).toEqual([103, 105, 107, 109]);
    expect(drawn.box.target).toBeCloseTo(109);
  });

  it('a target that was not reached, and a loss with no stop', () => {
    expect(draw(trade({ tps: [108, 120] })).lines.at(-1)).toBe('יעד 120 target true');
    expect(draw(trade({ stopLoss: 0, originalStopLoss: 0, exitPrice: 90 })).box).toMatchObject({ stop: 90, target: undefined });
    // Nobody wrote when it closed: a line and no mark.
    expect(draw(trade({ exitDate: null })).marks.exits).toEqual([]);
  });
});

describe('the words around the chart', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
  afterEach(() => { vi.useRealTimers(); });
  const note = (t, over = {}) => { const market = tradeMarket(t); return chartNote({ market, source: market.sources.at(-1), times: tradeTimes(t), fit: 'ok', now: NOW, ...over }); };

  it('explain only what is worth knowing', () => {
    expect(note(trade())).toBeNull();
    expect(note(trade(), { fit: 'off' })).toContain('לא מתאים לשעה שנרשמה');
    expect(note(cfd('NAS100'))).toBe('המחירים לפי חוזה נאסד"ק (NQ), מותאמים למחיר של העסקה.');
    expect(note(cfd('NAS100', { status: 'open', exitPrice: 0, exitDate: null }))).toBe('המחירים לפי חוזה נאסד"ק (NQ), באיחור של כ-10 דקות.');
    expect(note(trade({ pair: 'TEVA.TA', assetClass: 'stocks', status: 'open', exitPrice: 0, exitDate: null }))).toBe('המחירים באיחור של כ-15 דקות.');
    const gold = tradeMarket(cfd('XAUUSD'));
    expect(chartNote({ market: gold, source: gold.sources[0], times: tradeTimes(cfd('XAUUSD')), fit: 'ok', now: NOW })).toBeNull();
    const old = { entryDate: new Date('2026-09-10T10:00:00Z'), exitDate: new Date('2026-09-10T15:00:00Z') };
    expect(note(cfd('EURUSD', old))).toBe('לעסקה מלפני יותר מ-60 יום יש רק נרות של שעה ומעלה.');
    expect(note(trade(old))).toBeNull();
  });

  it('say that it is live only while the price streams in', () => {
    const state = (t, streaming, now = NOW) => { const market = tradeMarket(t); return freshness({ source: market.sources[0], kind: market.kind, streaming, now }); };
    expect([state(trade(), true), state(trade(), false)]).toEqual(['live', null]);
    expect(state(cfd('EURUSD'), false)).toBeNull();
    // A Saturday: the exchange of coins is open, and the market of gold is not.
    const saturday = utc('2026-12-19T12:00');
    expect([state(trade(), true, saturday), state(cfd('XAUUSD'), true, saturday), state(trade({ pair: 'AAPL', assetClass: 'stocks' }), false, saturday)]).toEqual(['live', 'closed', 'closed']);
  });
});
