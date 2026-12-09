// Builds the two-flag forex marks (public/logos/symbols/<pair>.svg) for every
// cross between the eight listed currencies, and the single-flag index marks.
// Each currency's 24x24 flag art is read from the hand-made major-pair files,
// so every cross matches their look. Run: node scripts/build-flag-pairs.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../public/logos/symbols/', import.meta.url));

// Which side of which major file holds each currency's flag.
const SOURCES = {
  EUR: ['eurusd', 'base'], GBP: ['gbpusd', 'base'], AUD: ['audusd', 'base'], NZD: ['nzdusd', 'base'],
  USD: ['eurusd', 'quote'], JPY: ['usdjpy', 'quote'], CAD: ['usdcad', 'quote'], CHF: ['usdchf', 'quote'],
};

export function flagArt(svg, side) {
  const re = new RegExp(`<g clip-path="url\\(#${side}\\)">\\s*<g transform="[^"]*">([\\s\\S]*?)</g>\\s*</g>`);
  const m = svg.match(re);
  if (!m) throw new Error(`no ${side} flag`);
  return m[1];
}

function ring(cx) {
  return `<circle cx="${cx}" cy="16" r="9.15" fill="none" stroke="#0c0c0e" stroke-width="1.7"/><circle cx="${cx}" cy="16" r="8.3" fill="none" stroke="#f4f5f7" stroke-width="0.7"/>`;
}

/** Base flag in front (left), quote behind (right): the layout of the majors. */
export function pairSvg(baseArt, quoteArt) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" fill="none">
    <clipPath id="quote"><circle cx="21.8" cy="16" r="9.15"/></clipPath>
    <g clip-path="url(#quote)">
      <g transform="translate(12.650 6.850) scale(0.76250)">${quoteArt}</g>
    </g>
    ${ring('21.8')}
    <clipPath id="base"><circle cx="10.2" cy="16" r="9.15"/></clipPath>
    <g clip-path="url(#base)">
      <g transform="translate(1.050 6.850) scale(0.76250)">${baseArt}</g>
    </g>
    ${ring('10.2')}</svg>
`;
}

export function singleFlagSvg(id, art) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" fill="none">
    <clipPath id="${id}"><circle cx="16" cy="16" r="16"/></clipPath>
    <g clip-path="url(#${id})">
      <g transform="scale(1.333333)">${art}</g>
    </g>
    <circle cx="16" cy="16" r="15.35" fill="none" stroke="#0c0c0e" stroke-width="1.3"/>
    </svg>
`;
}

// Same list as FOREX_CROSSES in src/utils/constants.js.
export const CROSSES = [
  'EURGBP', 'EURJPY', 'EURCHF', 'EURAUD', 'EURCAD', 'EURNZD',
  'GBPJPY', 'GBPCHF', 'GBPAUD', 'GBPCAD', 'GBPNZD',
  'AUDJPY', 'AUDCHF', 'AUDCAD', 'AUDNZD',
  'NZDJPY', 'NZDCHF', 'NZDCAD',
  'CADJPY', 'CADCHF', 'CHFJPY',
];

const GERMANY = '<rect width="24" height="8" fill="#000000"/><rect y="8" width="24" height="8" fill="#DD0000"/><rect y="16" width="24" height="8" fill="#FFCE00"/>';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (name) => readFileSync(`${DIR}${name}.svg`, 'utf8');
  const art = Object.fromEntries(Object.entries(SOURCES).map(([ccy, [file, side]]) => [ccy, flagArt(read(file), side)]));
  for (const pair of CROSSES) {
    writeFileSync(`${DIR}${pair.toLowerCase()}.svg`, pairSvg(art[pair.slice(0, 3)], art[pair.slice(3)]));
  }
  writeFileSync(`${DIR}de-flag.svg`, singleFlagSvg('de', GERMANY));
  writeFileSync(`${DIR}uk-flag.svg`, singleFlagSvg('uk', art.GBP));
  console.log(`wrote ${CROSSES.length} pairs + de-flag + uk-flag`);
}
