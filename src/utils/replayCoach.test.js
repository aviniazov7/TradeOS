import { describe, expect, it } from 'vitest';
import { chartFacts, coachFacts, coachNote, coachSections } from './replayCoach';
import { draftOrder } from './replayDraft';
import { createReplay } from './replayController';
import { replayTradeRecord } from './replaySession';
import { TF_MS, aggregateCandles, resolveReplayMarket } from './replayMarket';

const FIVE = TF_MS['5m'];
const START = Date.parse('2026-11-11T12:00Z'); // 14:00 in Israel, a Wednesday
const candle = (t, o, c, v = 10) => ({ t, o, h: Math.max(o, c) + 1, l: Math.min(o, c) - 1, c, v });
/** count candles of `size`, each one closing `step` away from the one before. */
const walk = (count, step, from = 40000) => Array.from({ length: count }, (_, i) => candle(i * FIVE, from + i * step, from + (i + 1) * step));

describe('one chart in numbers', () => {
  it('says which way it goes', () => {
    expect(chartFacts(walk(120, 3))).toMatchObject({ trend: 'up', ema50: 'rising', highs: 'higher', lows: 'higher', rsi14: 100 });
    expect(chartFacts(walk(120, -3))).toMatchObject({ trend: 'down', ema50: 'falling', highs: 'lower', lows: 'lower', rsi14: 0 });
    const flat = Array.from({ length: 120 }, (_, i) => candle(i * FIVE, 100 + (i % 2), 100 + ((i + 1) % 2)));
    expect(chartFacts(flat)).toMatchObject({ trend: 'mixed', ema50: 'flat' });
  });

  it('measures the last candles against the average one', () => {
    const candles = walk(60, 0).map((c) => ({ ...c, h: c.o + 5, l: c.o - 5 }));
    candles.push({ t: 60 * FIVE, o: 40000, h: 40004, l: 39980, c: 39990, v: 30 });
    const facts = chartFacts(candles);
    expect(facts.lastCandles).toHaveLength(6);
    const [body, upper, lower] = facts.lastCandles.at(-1);
    expect(body).toBeCloseTo(-0.9, 1);
    expect(upper).toBeCloseTo(0.4, 1);
    expect(lower).toBeCloseTo(0.9, 1);
    expect(facts.volumeVsAverage).toBe(3);
  });

  it('leaves the volume of a candle that is still open out', () => {
    const candles = [...walk(60, 1), candle(60 * FIVE, 40060, 40061, 1)];
    expect(chartFacts(candles, true)).toMatchObject({ volumeVsAverage: 1, lastCandleStillOpen: true });
    expect(chartFacts(candles).lastCandleStillOpen).toBeUndefined();
  });

  it('has nothing to say about a few candles', () => {
    expect(chartFacts(walk(20, 1))).toBeNull();
    expect(chartFacts([])).toBeNull();
  });
});

/** BTC going up 6 a candle until START and down 10 a candle after it. */
async function open({ timeframes = ['5m', '30m'] } = {}) {
  const market = resolveReplayMarket('BTCUSDT');
  const five = [];
  for (let t = START - 12 * TF_MS['1D'], price = 67890; t < START + TF_MS['1D']; t += FIVE) {
    const next = price + (t < START ? 6 : -10);
    five.push({ t, o: price, h: Math.max(price, next) + 4, l: Math.min(price, next) - 4, c: next, v: 5 });
    price = next;
  }
  const replay = createReplay({
    market, source: market.sources[0], clock: START, timeframes, now: () => START + TF_MS['1D'], sleep: async () => {}, newId: () => 't1',
    windowMs: (_s, tf) => 1000 * TF_MS[tf],
    fetchRange: async ({ tf, from, to }) => aggregateCandles(five, tf, market.kind).filter((c) => c.t >= from && c.t < to),
  });
  await replay.prepare();
  const now = (patch) => ({
    replay, timeframes, until: 900, drawings: [], tags: { strategy: '', trigger: '' }, order: null, trades: [], runTrades: [], last: null,
    price: replay.state().price, clock: replay.state().clock, ...patch,
  });
  return { replay, now };
}

const past = (patch) => ({ source: 'replay', replayRun: 'r1', strategy: 'Break', direction: 'long', session: 'London', result: 'win', rResult: 2, maxR: 3, maeR: 0.4, potentialR: 5, exitReason: 'target', date: '2026-10-01T09:00:00.000Z', ...patch });

describe('what the AI is told', () => {
  it('describes every chart, the hour and the levels', async () => {
    const { now } = await open();
    const { at, facts } = coachFacts('market', now({ drawings: [{ name: 'drawHorizontal', points: [{ t: START, v: 90000 }] }, { name: 'drawTrend', points: [] }] }));
    expect(at).toBe(START);
    expect(Object.keys(facts.charts)).toEqual(['30m', '5m']);
    expect(facts.charts['5m']).toMatchObject({ trend: 'up' });
    expect(facts.when.weekday).toBe('Wednesday');
    expect(facts.levels.map((l) => l.name)).toEqual(expect.arrayContaining(['גבוה אתמול', 'נמוך אתמול', 'קו שסימנת']));
    expect(facts.levels.find((l) => l.name === 'נמוך אתמול').distancePct).toBeLessThan(0);
    expect(facts.plan).toBeUndefined();
  });

  it('never gives away the period: no date and no price', async () => {
    const { replay, now } = await open();
    const { price, decimals } = replay.state();
    const trade = draftOrder({ direction: 'long', entry: null, stop: price - 60, targets: [{ r: 2, percent: 100 }], toEntry: true }, price, decimals);
    for (const question of ['market', 'setup']) {
      const text = JSON.stringify(coachFacts(question, now({ order: { stage: 'preparing', trade }, drawings: [{ name: 'drawHorizontal', points: [{ t: START, v: price + 300 }] }] })).facts);
      expect(text).not.toMatch(/202\d|11-11|11\/11/);
      // The market trades around 90,000. Nothing sent comes near it.
      const numbers = text.replace(/"[^"]*"/g, '').match(/-?\d+(\.\d+)?/g).map(Number);
      expect(Math.max(...numbers.map(Math.abs))).toBeLessThan(1000);
    }
  });

  it('checks a planned trade against the trend, the levels and past results', async () => {
    const { replay, now } = await open();
    const { price, decimals } = replay.state();
    const plan = (direction) => {
      const s = direction === 'long' ? 1 : -1;
      const trade = draftOrder({ direction, entry: null, stop: price - 50 * s, targets: [{ r: 2, percent: 50 }, { r: 4, percent: 50 }], toEntry: true }, price, decimals);
      return coachFacts('setup', now({
        order: { stage: 'preparing', trade },
        tags: { strategy: 'Break', trigger: 'Close' },
        trades: [past(), past({ rResult: -1, result: 'loss', direction: 'short' }), past({ strategy: 'Other', rResult: 9 })],
        drawings: [{ name: 'drawHorizontal', points: [{ t: START, v: price + 75 }] }],
      })).facts;
    };
    const long = plan('long');
    expect(long.plan).toMatchObject({ stage: 'preparing', entry: 'market', trend: { '30m': 'with', '5m': 'with' }, plannedR: 3, stopMovesToEntryAfterFirstTarget: true, targets: [{ r: 2, percent: 50 }, { r: 4, percent: 50 }] });
    expect(long.plan.levelsInR).toContainEqual({ name: 'קו שסימנת', r: 1.5 });
    // A 5m candle here is 14 high.
    expect(long.plan.stopInAtr).toBeCloseTo(50 / 14, 0);
    expect(long.history).toMatchObject({ strategy: 'Break', all: { trades: 2, winRatePct: 50, avgR: 0.5 }, sameDirection: { trades: 1, avgR: 2 } });
    expect(plan('short').plan.trend).toEqual({ '30m': 'against', '5m': 'against' });
  });

  it('knows how an open trade is doing', async () => {
    const { replay, now } = await open();
    const { price } = replay.state();
    replay.place({ direction: 'short', entry: price, stop: price + 50, targets: [{ price: price - 100, fraction: 0.5, toEntry: true }, { price: price - 400, fraction: 0.5 }], timeframe: '5m' });
    for (let i = 0; i < 12; i += 1) await replay.step('5m');
    const { facts } = coachFacts('setup', now({ order: { stage: 'open', trade: replay.state().position } }));
    expect(facts.plan).toMatchObject({ stage: 'open', nowR: 2.4, bankedR: 1, openPercent: 50, stopIs: 'at the entry', heldMinutes: 60, targets: [{ r: 8, percent: 50 }] });
    expect(facts.plan.plannedR).toBeUndefined();
  });

  it('judges a closed trade by what was on the screen at its entry', async () => {
    const { replay, now } = await open();
    const { price } = replay.state();
    const atEntry = coachFacts('market', now()).facts;
    replay.place({ direction: 'long', entry: price, stop: price - 50, targets: [{ price: price + 150, fraction: 1 }], timeframe: '5m' });
    let closed;
    replay.onChange(({ events = [] }) => { closed ||= events.find((e) => e.type === 'closed'); });
    while (!closed) await replay.step('5m');
    const last = replayTradeRecord({ position: closed.trade, symbol: 'BTCUSDT', timeframe: '5m', strategy: 'Break', decimals: 1, feed: 'Bybit', runId: 'r1' });
    // A long way down after it.
    for (let i = 0; i < 60; i += 1) await replay.step('5m');
    const { at, tradeId, facts } = coachFacts('trade', now({ last, trades: [last, past()] }));
    expect(tradeId).toBe('t1');
    expect(at).toBe(START);
    expect(facts.charts).toEqual(atEntry.charts);
    expect(facts.when).toEqual(atEntry.when);
    expect(facts.trade).toMatchObject({ direction: 'long', r: -1, worstR: 1, plannedR: 3, trend: { '5m': 'with' }, exits: [{ percent: 100, r: -1, reason: 'stop' }] });
    expect(facts.trade.minutesSinceExit).toBeGreaterThan(290);
    // The trade itself is not part of the history it is compared with.
    expect(facts.history.all).toMatchObject({ trades: 1, avgR: 2 });
  });

  it('sums up a simulation', async () => {
    const { now } = await open();
    const runTrades = [
      past({ date: '2026-10-03T09:00:00.000Z', rResult: -1, result: 'loss', potentialR: 0.5, exitReason: 'stop', direction: 'short' }),
      past({ date: '2026-10-01T09:00:00.000Z' }),
      past({ date: '2026-10-02T09:00:00.000Z', rResult: -1, result: 'loss', potentialR: 0, exitReason: 'stop', session: 'New York' }),
    ];
    const { facts } = coachFacts('run', now({ runTrades }));
    expect(facts.run).toMatchObject({
      trades: 3, totalR: 0, winRatePct: 33, profitFactor: 1, maxLossStreak: 2,
      leftOnTableR: 1.83, // (3 + 1.5 + 1) / 3
      byExit: { target: { trades: 1 }, stop: { trades: 2, avgR: -1 } },
      byDirection: { long: { trades: 2 }, short: { trades: 1 } },
    });
    expect(facts.run.list.map((t) => t.r)).toEqual([-1, -1, 2]);
    expect(facts.charts).toBeUndefined();
  });
});

describe('the answer', () => {
  const text = '**חוזקות**\n• המגמה **עולה**\n\n**חולשות**\n• הסטופ צפוף\n**המלצות לפעולה**\n• חכה לסגירת נר';

  it('gets titles that fit the question', () => {
    expect(coachSections('setup', text)).toEqual([
      { title: 'מה טוב בעסקה', tone: 'good', bullets: ['המגמה **עולה**'] },
      { title: 'מה מסוכן בה', tone: 'bad', bullets: ['הסטופ צפוף'] },
      { title: 'מה לשנות', tone: 'next', bullets: ['חכה לסגירת נר'] },
    ]);
  });

  it('is shown also when the model answered in another shape', () => {
    expect(coachSections('market', 'השוק עולה.\n\nחכה.')).toEqual([{ title: '', tone: 'next', bullets: ['השוק עולה.', 'חכה.'] }]);
  });

  it('turns into a plain note for the trade', () => {
    expect(coachNote(coachSections('trade', text))).toBe('תחקור AI\nמה עשית טוב:\n• המגמה עולה\nמה פחות טוב:\n• הסטופ צפוף\nלעסקה הבאה:\n• חכה לסגירת נר');
  });
});
