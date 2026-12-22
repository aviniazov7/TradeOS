// How the replay looks and behaves for this user: panes, indicators, colors,
// levels and the last order settings. One small document for all journals.
// The strategy being tested belongs to the journal, so it is not here.

import { REPLAY_TIMEFRAMES } from './replayMarket';

export const TIMEFRAME_OPTIONS = REPLAY_TIMEFRAMES.map((tf) => ({ value: tf, label: tf, dir: 'ltr' }));
export const MAX_PANES = 4;
export const MAX_INDICATORS = 8;
export const MAX_TARGETS = 5;

// The share of the left charts in the width, and of the top ones in the height.
export const PANE_SIZES = { 2: { x: 0.5 }, 3: { x: 0.64, y: 0.5 }, 4: { x: 0.5, y: 0.5 } };
const SMALLEST_PANE = 0.18;
export const paneShare = (v) => Number(Math.min(1 - SMALLEST_PANE, Math.max(SMALLEST_PANE, v)).toFixed(3));

// `main` sits on the candles, the others open a strip below them. `volume`
// needs a source that reports volume. `tf` takes a second, higher timeframe.
export const INDICATORS = [
  { id: 'ema', name: 'EMA', label: 'ממוצע נע EMA', main: true, params: [{ label: 'אורך', value: 50, min: 2, max: 500 }], color: '#f59e0b' },
  { id: 'sma', name: 'SMA', label: 'ממוצע נע פשוט SMA', main: true, params: [{ label: 'אורך', value: 200, min: 2, max: 500 }], color: '#a78bfa' },
  { id: 'hema', name: 'EMA', label: 'EMA מטווח זמן גבוה', main: true, tf: true, params: [{ label: 'אורך', value: 50, min: 2, max: 500 }], color: '#22d3ee' },
  { id: 'boll', name: 'BB', label: 'רצועות בולינגר', main: true, params: [{ label: 'אורך', value: 20, min: 2, max: 500 }, { label: 'סטיות', value: 2, min: 0.5, max: 5, step: 0.5 }], color: '#60a5fa' },
  { id: 'vwap', name: 'VWAP', label: 'VWAP יומי', main: true, volume: true, params: [], color: '#f472b6' },
  { id: 'vol', name: 'VOL', label: 'נפח מסחר', volume: true, params: [], color: null },
  { id: 'rsi', name: 'RSI', label: 'RSI', params: [{ label: 'אורך', value: 14, min: 2, max: 200 }], color: '#a78bfa' },
  { id: 'macd', name: 'MACD', label: 'MACD', params: [{ label: 'מהיר', value: 12, min: 2, max: 200 }, { label: 'איטי', value: 26, min: 2, max: 500 }, { label: 'אות', value: 9, min: 1, max: 100 }], color: '#38bdf8' },
  { id: 'stoch', name: 'Stoch', label: 'סטוכסטי', params: [{ label: '%K', value: 14, min: 1, max: 200 }, { label: 'החלקה', value: 1, min: 1, max: 50 }, { label: '%D', value: 3, min: 1, max: 50 }], color: '#38bdf8' },
  { id: 'atr', name: 'ATR', label: 'ATR', params: [{ label: 'אורך', value: 14, min: 1, max: 200 }], color: '#f59e0b' },
];
export const indicatorType = (id) => INDICATORS.find((x) => x.id === id) || null;

// up/down null: the site's own profit and loss colors, in both themes.
export const LOOK_PRESETS = [
  { id: 'site', label: 'TradeOS', up: null, down: null },
  { id: 'classic', label: 'קלאסי', up: '#089981', down: '#f23645' },
  { id: 'blue', label: 'כחול ואדום', up: '#2962ff', down: '#f23645' },
  { id: 'gray', label: 'לבן ואפור', up: '#d7dbe3', down: '#5c6675' },
];
export const CANDLE_TYPES = [
  { value: 'candle_solid', label: 'נרות מלאים' },
  { value: 'candle_up_stroke', label: 'נרות חלולים' },
  { value: 'ohlc', label: 'ברים' },
  { value: 'area', label: 'קו' },
];
export const SPEEDS = [1, 2, 5, 10, 20];

const DEFAULTS = {
  v: 1,
  layout: 3,
  panes: [
    { tf: '5m', indicators: [{ key: 'a', id: 'hema', params: [50], tf: '4H', color: '#22d3ee' }] },
    { tf: '30m', indicators: [] },
    { tf: '4H', indicators: [{ key: 'b', id: 'ema', params: [50], color: '#f59e0b' }] },
    { tf: '1D', indicators: [] },
  ],
  look: { up: null, down: null, background: null, grid: true, candles: 'candle_solid' },
  levels: { previous: true, today: true, until: 15 * 60 },
  jump: 15 * 60,
  speed: 2,
  draw: { color: '#2997ff', magnet: true },
  // The exits the next trade starts with, and if the first one moves the stop to the entry.
  order: { targets: [{ r: 3, percent: 100 }], toEntry: true },
};

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const hexOr = (v, fallback) => (isHex(v) ? v : fallback);
const between = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const flag = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/** One indicator on a pane, with every value inside its limits. Null for an unknown type. */
export function cleanIndicator(raw) {
  const type = indicatorType(raw?.id);
  if (!type) return null;
  const out = {
    key: String(raw.key || Math.random().toString(36).slice(2, 9)).slice(0, 20),
    id: type.id,
    params: type.params.map((p, i) => {
      const v = between(Number(raw.params?.[i] ?? NaN), p.min, p.max, p.value);
      return p.step ? v : Math.round(v);
    }),
    color: hexOr(raw.color, type.color),
  };
  if (type.tf) out.tf = REPLAY_TIMEFRAMES.includes(raw.tf) ? raw.tf : '4H';
  return out;
}

const cleanPane = (raw, fallback) => ({
  tf: REPLAY_TIMEFRAMES.includes(raw?.tf) ? raw.tf : fallback.tf,
  indicators: (Array.isArray(raw?.indicators) ? raw.indicators : fallback.indicators).map(cleanIndicator).filter(Boolean).slice(0, MAX_INDICATORS),
});

const cleanTarget = (raw) => ({ r: between(raw?.r, 0.1, 100, 3), percent: Math.round(between(raw?.percent, 1, 100, 50)) });

/** Saved preferences with every missing or broken value replaced by the default. */
export function readReplayPrefs(data) {
  const d = data?.v === 1 ? data : {};
  return {
    v: 1,
    layout: Math.round(between(d.layout, 1, MAX_PANES, DEFAULTS.layout)),
    panes: DEFAULTS.panes.map((fallback, i) => cleanPane(d.panes?.[i], fallback)),
    sizes: Object.fromEntries(Object.entries(PANE_SIZES).map(([count, fallback]) => [
      count, Object.fromEntries(Object.entries(fallback).map(([axis, share]) => [axis, paneShare(between(d.sizes?.[count]?.[axis], 0, 1, share))])),
    ])),
    look: {
      up: hexOr(d.look?.up, null),
      down: hexOr(d.look?.down, null),
      background: hexOr(d.look?.background, null),
      grid: flag(d.look?.grid, true),
      candles: CANDLE_TYPES.some((c) => c.value === d.look?.candles) ? d.look.candles : DEFAULTS.look.candles,
    },
    levels: {
      previous: flag(d.levels?.previous, true),
      today: flag(d.levels?.today, true),
      until: Math.round(between(d.levels?.until, 0, 1439, DEFAULTS.levels.until)),
    },
    jump: Math.round(between(d.jump, 0, 1439, DEFAULTS.jump)),
    speed: SPEEDS.includes(d.speed) ? d.speed : DEFAULTS.speed,
    draw: { color: hexOr(d.draw?.color, DEFAULTS.draw.color), magnet: flag(d.draw?.magnet, DEFAULTS.draw.magnet) },
    order: {
      targets: (Array.isArray(d.order?.targets) ? d.order.targets : DEFAULTS.order.targets).slice(0, MAX_TARGETS).map(cleanTarget),
      toEntry: flag(d.order?.toEntry, DEFAULTS.order.toEntry),
    },
  };
}

/** Timeframes on screen, and higher ones an indicator reads from. */
export const shownTimeframes = (prefs) => prefs.panes.slice(0, prefs.layout).map((p) => p.tf);
export const helperTimeframes = (prefs) => prefs.panes.slice(0, prefs.layout).flatMap((p) => p.indicators.filter((x) => x.tf).map((x) => x.tf));

/** The same preferences with these timeframes on screen. */
export const withTimeframes = (prefs, tfs) => ({
  ...prefs,
  layout: tfs.length,
  panes: prefs.panes.map((p, i) => (tfs[i] ? { ...p, tf: tfs[i] } : p)),
});
