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

  it('is not the last price: the tags of a trade would cover it, and its line stays when the price is out of sight', () => {
    expect(styles.candle.priceMark.last.show).toBe(false);
  });

  it('is none of the words over it', () => {
    expect([styles.candle.tooltip.showRule, styles.indicator.tooltip.showRule]).toEqual(['none', 'none']);
  });
});
