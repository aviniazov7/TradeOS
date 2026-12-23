// Chart colors: the site's theme, unless the user picked their own.

export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Heebo", "Segoe UI", Arial, sans-serif';

/** A chart narrower than this (px) has no room for every number. */
export const NARROW = 420;

/** Where the words of the axes stand (px): from the left on the price axis, from the top on the time axis. */
export const AXIS = { pad: 6, top: 8, height: 26 };
/** The box of a number on an axis. */
export const TAG = { style: 'fill', size: 11, family: FONT, borderSize: 0, borderRadius: 2, paddingLeft: AXIS.pad, paddingRight: AXIS.pad, paddingTop: 4, paddingBottom: 4 };

/** 74752 → '74,752.00', like the numbers of the price axis. */
export const priceText = (price, decimals = 2) => price.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const cssVar = (style, name, fallback) => style.getPropertyValue(name).trim() || fallback;

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** Dark text on a light tag, white on any other. The user picks the colors, white candles too. */
export const ink = (color) => (luminance(color) > 0.6 ? '#0b0b0c' : '#ffffff');
/** The `color` of a text that is written on its own background with ink(). See registerReplayParts. */
export const INK = 'ink';

/** '#30d158', 0.15 → 'rgba(48, 209, 88, 0.15)' */
export function alpha(hex, opacity) {
  const n = parseInt(hex.slice(1), 16);
  return Number.isFinite(n) ? `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})` : hex;
}

const DARK = { text: '#c8cdd6', soft: '#8e8e93', grid: 'rgba(255, 255, 255, 0.06)', edge: 'rgba(255, 255, 255, 0.14)', tag: '#3a3a3c' };
const LIGHT = { text: '#3f4854', soft: '#6e6e73', grid: 'rgba(0, 0, 0, 0.07)', edge: 'rgba(0, 0, 0, 0.18)', tag: '#6e6e73' };

/** Every color a pane needs, from the page theme and the user's choices. */
export function readChartColors(look, root = document.documentElement) {
  const style = getComputedStyle(root);
  const pageIsLight = root.classList.contains('light');
  // A light background on a dark page needs dark text, and the other way round.
  const light = look.background ? luminance(look.background) > 0.5 : pageIsLight;
  return {
    ...(light ? LIGHT : DARK),
    background: look.background || (pageIsLight ? '#ffffff' : '#0b0b0c'),
    up: look.up || cssVar(style, '--status-profit', '#30d158'),
    down: look.down || cssVar(style, '--status-loss', '#ff453a'),
    profit: cssVar(style, '--status-profit', '#30d158'),
    loss: cssVar(style, '--status-loss', '#ff453a'),
    accent: cssVar(style, '--accent', '#2997ff'),
    warning: cssVar(style, '--status-warning', '#ff9f0a'),
    medium: cssVar(style, '--news-medium', '#ff9f0a'),
  };
}

/** Colors → KLineChart styles. The words over the chart are not its own: see chartLegend.js. */
export function chartStyles(colors, look) {
  const { up, down, soft, text, grid, edge } = colors;
  const words = { family: FONT, size: 11 };
  const gridLine = { show: true, size: 1, color: grid, style: 'solid' };
  const axis = { axisLine: { show: true, color: edge, size: 1 }, tickLine: { show: false, length: 0 } };
  const cross = { line: { color: soft, size: 1 }, text: { ...TAG, color: '#ffffff', backgroundColor: colors.tag, borderColor: colors.tag } };
  return {
    grid: { show: look.grid, horizontal: gridLine, vertical: gridLine },
    candle: {
      type: look.candles,
      bar: {
        upColor: up, downColor: down, noChangeColor: soft,
        upBorderColor: up, downBorderColor: down, noChangeBorderColor: soft,
        upWickColor: up, downWickColor: down, noChangeWickColor: soft,
      },
      area: {
        lineColor: colors.accent, lineSize: 2,
        backgroundColor: [{ offset: 0, color: alpha(colors.accent, 0.02) }, { offset: 1, color: alpha(colors.accent, 0.2) }],
        point: { show: false },
      },
      priceMark: {
        high: { show: false },
        low: { show: false },
        // The line is the library's, the tag is ours: it stands clear of the tags of a trade.
        last: { upColor: up, downColor: down, noChangeColor: soft, line: { style: 'dashed', dashedValue: [1, 3], size: 1 }, text: { show: false } },
      },
      tooltip: { showRule: 'none' },
    },
    indicator: {
      bars: [{ style: 'fill', borderSize: 0, upColor: alpha(up, 0.4), downColor: alpha(down, 0.4), noChangeColor: soft }],
      tooltip: { showRule: 'none' },
    },
    xAxis: { ...axis, size: AXIS.height, tickText: { ...words, color: text, marginStart: AXIS.top - axis.axisLine.size } },
    yAxis: { ...axis, tickText: { ...words, color: text, marginStart: AXIS.pad - axis.axisLine.size, marginEnd: AXIS.pad } },
    separator: { size: 1, color: edge },
    // `wide` is ours: see registerReplayParts.
    crosshair: { horizontal: { ...cross, text: { ...cross.text, wide: true } }, vertical: cross },
    overlay: {
      point: { color: colors.accent, borderColor: alpha(colors.accent, 0.35), activeColor: colors.accent, activeBorderColor: alpha(colors.accent, 0.35) },
      line: { color: colors.accent, size: 1 },
      rect: { color: alpha(colors.accent, 0.12), borderColor: colors.accent, borderSize: 1 },
      polygon: { color: colors.accent },
      circle: { color: alpha(colors.accent, 0.12), borderColor: colors.accent },
      text: { family: FONT, size: 11, color: '#ffffff', backgroundColor: colors.accent, borderColor: colors.accent },
    },
  };
}
