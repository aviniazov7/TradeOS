// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

const parts = vi.hoisted(() => ({ overlays: {}, indicators: {}, locales: {}, figures: {} }));
vi.mock('klinecharts', async (original) => ({
  ...await original(),
  registerFigure: (x) => { parts.figures[x.name] = x; },
  registerOverlay: (x) => { parts.overlays[x.name] = x; },
  registerIndicator: (x) => { parts.indicators[x.name] = x; },
  registerLocale: (name, x) => { parts.locales[name] = x; },
}));

import { chartDate, registerReplayParts } from './chartParts';
import { chartStyles } from './chartTheme';

beforeAll(() => { registerReplayParts(); registerReplayParts(); });

const bounding = { width: 600, height: 300 };
const withIndicators = (count) => ({ getIndicators: () => Array(count).fill({}), getOverlays: () => [], getSymbol: () => ({ pricePrecision: 2 }) });

describe('dates on the chart', () => {
  it('are written the way they are read here', () => {
    const at = new Date(2026, 10, 9, 15, 5).getTime();
    expect(chartDate(at, 'MM-DD', '5m', 'crypto')).toBe('09/11');
    expect(chartDate(at, 'YYYY-MM-DD', '5m', 'crypto')).toBe('09/11/2026');
    expect(chartDate(at, 'YYYY-MM', '5m', 'crypto')).toBe('11/2026');
    expect(chartDate(at, 'HH:mm', '5m', 'crypto')).toBe('15:05');
    expect(chartDate(at, 'YYYY-MM-DD HH:mm', '5m', 'crypto')).toBe('09/11/2026 15:05');
  });

  it('name a daily gold candle by its trading day', () => {
    // Monday's gold day opens on Sunday at 18:00 in New York.
    expect(chartDate(Date.parse('2026-11-08T23:00:00Z'), 'YYYY-MM-DD', '1D', 'metal')).toBe('09/11/2026');
  });
});

describe('a level on the chart', () => {
  const draw = (y, { x = 0, indicators = 0, width = bounding.width, low } = {}) => parts.overlays.replayLevel.createPointFigures({
    chart: withIndicators(indicators), bounding: { ...bounding, width }, coordinates: [{ x, y }],
    overlay: { points: [{ value: 3679.7 }], extendData: { color: '#fff', text: 'גבוה אתמול', low } },
  });

  it('has its name and price above the line', () => {
    const [line, name] = draw(150);
    expect(line.type).toBe('line');
    expect(name.attrs).toMatchObject({ text: 'גבוה אתמול · 3,679.70', x: 4, y: 148, align: 'left', baseline: 'bottom' });
    // A phone has room for the name only.
    expect(draw(150, { width: 340 })[1].attrs.text).toBe('גבוה אתמול');
  });

  it('has the name of a low under the line, away from the candles', () => {
    expect(draw(150, { low: true })[1].attrs).toMatchObject({ y: 152, baseline: 'top' });
    expect(draw(290, { low: true })[1].attrs).toMatchObject({ y: 288, baseline: 'bottom' });
  });

  it('keeps its name inside the chart when the day has just begun', () => {
    expect(draw(150, { x: 480 })[1].attrs).toMatchObject({ x: 596, align: 'right' });
  });

  it('never writes its name over the numbers of the candle or of an indicator', () => {
    expect(draw(25)).toHaveLength(1);
    expect(draw(45)).toHaveLength(2);
    expect(draw(45, { indicators: 1 })).toHaveLength(1);
    expect(draw(60, { indicators: 2 })).toHaveLength(1);
    // To the right of them there is room, below the line when it is at the very top.
    expect(draw(25, { x: 400 })[1].attrs).toMatchObject({ y: 23, baseline: 'bottom' });
    expect(draw(6, { x: 400 })[1].attrs).toMatchObject({ y: 8, baseline: 'top' });
  });
});

describe('a line of the trade', () => {
  const draw = (extendData) => parts.overlays.replayLine.createPointFigures({
    chart: withIndicators(0), bounding, yAxis: { convertToPixel: (v) => v }, coordinates: [{ x: 0, y: 100 }],
    overlay: { id: 'a', name: 'replayLine', groupId: 'trade', points: [{ value: 100 }], extendData: { color: '#fff', text: 'סטופ', ...extendData } },
  });

  it('can be held only when it can be dragged', () => {
    expect(draw({ grab: 7 }).find((f) => f.type === 'rect').attrs).toMatchObject({ y: 93, height: 14 });
    expect(draw({ grab: 0 }).some((f) => f.type === 'rect')).toBe(false);
  });
});

describe('a price on its tag', () => {
  // KLineChart's own text on a pretend canvas, which keeps the colors it was painted with.
  function painted(styles) {
    const seen = {};
    const ctx = new Proxy({}, {
      get: (state, key) => {
        if (key === 'fillText') return () => { seen.text = state.fillStyle; };
        if (key === 'fill' || key === 'fillRect') return () => { seen.tag = state.fillStyle; };
        return () => {};
      },
    });
    parts.figures.text.draw(ctx, { x: 0, y: 0, width: 60, height: 16, text: '61,328.67' }, styles);
    return seen;
  }
  const lastPrice = (up) => {
    const { upColor, text } = chartStyles({ up, down: '#ffffff', soft: '#8e8e93', accent: '#2997ff' }, { candles: 'ohlc' }).candle.priceMark.last;
    return painted({ ...text, style: 'fill', backgroundColor: upColor });
  };

  it('is dark on white and grey candles, and white on strong colors', () => {
    expect(lastPrice('#ffffff')).toEqual({ tag: '#ffffff', text: '#0b0b0c' });
    expect(lastPrice('#d7dbe3')).toEqual({ tag: '#d7dbe3', text: '#0b0b0c' });
    expect(lastPrice('#30d158').text).toBe('#0b0b0c');
    for (const color of ['#ff453a', '#089981', '#2962ff', '#5c6675', '#000000']) expect(lastPrice(color).text, color).toBe('#ffffff');
  });

  it('is written the same way on a line of the trade', () => {
    const [label] = parts.overlays.replayLine.createYAxisFigures({
      chart: withIndicators(0), yAxis: { convertToPixel: (v) => v }, coordinates: [{ x: 0, y: 100 }],
      overlay: { id: 'a', name: 'replayLine', groupId: 'trade', points: [{ value: 100 }], extendData: { color: '#f5c518', text: 'כניסה' } },
    });
    expect(painted(label.styles)).toEqual({ tag: '#f5c518', text: '#0b0b0c' });
  });

  it('keeps the color of a text that has one', () => {
    expect(painted({ style: 'fill', color: '#c8cdd6', backgroundColor: '#ffffff' }).text).toBe('#c8cdd6');
  });
});

describe('indicators', () => {
  const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i * 60000, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 5 }));

  it('give the chart one value a candle', () => {
    for (const [name, params] of [['replay_ema', [20]], ['replay_sma', [20]], ['replay_boll', [20, 2]], ['replay_rsi', [14]], ['replay_macd', [12, 26, 9]], ['replay_stoch', [14, 3, 3]], ['replay_atr', [14]], ['replay_vol', []], ['replay_vwap', []]]) {
      const { calc, figures } = parts.indicators[name];
      const out = calc(bars, { calcParams: params, extendData: { kind: 'crypto' } });
      expect(out, name).toHaveLength(60);
      for (const { key } of figures) expect(Number.isFinite(out.at(-1)[key]), `${name}.${key}`).toBe(true);
    }
  });

  it('show the average of a higher timeframe on a lower one', () => {
    const higher = Array.from({ length: 80 }, (_, i) => ({ t: (i - 79) * 3600000, o: 50, h: 51, l: 49, c: 50 }));
    const out = parts.indicators.replay_hema.calc(bars, { calcParams: [50], extendData: { tf: '1H', kind: 'crypto', higher: () => higher } });
    expect(out).toHaveLength(60);
    expect(parts.indicators.replay_hema.calc(bars, { calcParams: [50] }).every((x) => x.value === null)).toBe(true);
  });
});
