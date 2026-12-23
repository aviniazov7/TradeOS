// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { chartStyles, readChartColors } from './chartTheme';

const LOOK = { up: '#00aa00', down: '#aa0000', background: null, grid: true, candles: 'candle_solid' };

describe('what the chart library draws by itself', () => {
  const styles = chartStyles(readChartColors(LOOK), LOOK);

  it('is not the arrows with the highest and the lowest price, over the candles', () => {
    const { high, low } = styles.candle.priceMark;
    expect([high.show, low.show]).toEqual([false, false]);
  });

  it('is the line of the last price without its tag, which the tags of a trade would cover', () => {
    const { last } = styles.candle.priceMark;
    expect(last.text.show).toBe(false);
    expect(last.show).not.toBe(false);
    expect(last).toMatchObject({ upColor: '#00aa00', downColor: '#aa0000' });
  });

  it('is none of the words over it', () => {
    expect([styles.candle.tooltip.showRule, styles.indicator.tooltip.showRule]).toEqual(['none', 'none']);
  });
});
