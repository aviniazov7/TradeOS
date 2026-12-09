import { tickerCoinKey, tickerMarkUrls } from './tickerMarks';
// Every flag SVG under public/logos/symbols (majors, crosses, index flags).
const FILES = import.meta.glob('../../public/logos/symbols/*.svg', { query: '?raw', import: 'default', eager: true });

// Flag art is in the JS bundle as a data URI. An <img src="/logos/...svg">
// fetches after paint, so a menu of forex symbols pops in one flag at a time.
// A data URI stays an <img> (clip-path ids stay inside that image document).
const RAW = Object.fromEntries(
  Object.entries(FILES)
    .filter(([path]) => !path.endsWith('/silver-coin.svg'))
    .map(([path, svg]) => [`/logos/symbols/${path.split('/').pop()}`, svg]),
);

function toDataUri(svg) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const DATA = Object.fromEntries(
  Object.entries(RAW).map(([url, svg]) => [url, toDataUri(svg)]),
);

/** Inlined flag for this symbol, or '' when the mark is not a flag SVG. */
export function inlineFlagSrc(symbol) {
  const url = tickerMarkUrls(tickerCoinKey(symbol))[0];
  return (url && DATA[url]) || '';
}

let warmed = false;

/** Decode every flag before a symbol menu asks for it. */
export function preloadFlagSvgs() {
  if (warmed || typeof Image === 'undefined') return;
  warmed = true;
  for (const src of Object.values(DATA)) {
    const img = new Image();
    img.decoding = 'sync';
    img.src = src;
  }
}

preloadFlagSvgs();
