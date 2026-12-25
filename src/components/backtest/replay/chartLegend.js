// What lies over a chart: its name and the numbers of one candle in the corner,
// a row for every indicator, the name once more, large and faint, behind the
// candles, and the way back to the last candle. They are elements of the page
// and not paint, so they can be pressed.

import { FONT } from './chartTheme';

const drawing = (inner) => `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${inner}</svg>`;
const ICONS = {
  grip: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="9" cy="19" r="1.7"/><circle cx="15" cy="5" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="15" cy="19" r="1.7"/></svg>',
  end: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h11M11 6l6 6-6 6M20 5v14"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  edit: drawing('<path d="M4 7h7M19 7h1M4 17h1M13 17h7"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>'),
  remove: drawing('<path d="M6 6l12 12M18 6L6 18"/>'),
};
// The chart listens for these on an element around the buttons.
const PRESSES = ['mousedown', 'touchstart', 'click', 'dblclick'];

function add(tag, className, parent) {
  const node = document.createElement(tag);
  node.className = className;
  parent?.append(node);
  return node;
}

/** One span for each part { text, label, color, bold }. Only what is different is touched. */
function write(parent, parts) {
  while (parent.childElementCount > parts.length) parent.lastElementChild.remove();
  parts.forEach(({ text, label = '', color = '', bold = false }, i) => {
    // The letter before a price keeps the color of the words.
    const span = parent.children[i] || add('span', 'whitespace-nowrap before:content-[attr(data-label)] before:text-[var(--words)]', parent);
    if (span.textContent !== text) span.textContent = text;
    if (span.dataset.label !== label) span.dataset.label = label;
    if (span.dataset.color !== color) { span.dataset.color = color; span.style.color = color; }
    span.classList.toggle('font-semibold', bold);
  });
}

function button(parent, { icon, label, className, onPress }) {
  const node = add('button', `grid place-items-center cursor-pointer ${className}`, parent);
  node.type = 'button';
  node.title = label;
  node.setAttribute('aria-label', label);
  node.innerHTML = ICONS[icon];
  for (const type of PRESSES) node.addEventListener(type, (e) => e.stopPropagation());
  // The focus stays where it was, so the arrow keys go on moving the simulation.
  node.addEventListener('mousedown', (e) => e.preventDefault());
  if (onPress) node.addEventListener('click', onPress);
  return node;
}
const small = 'w-[18px] h-[18px] rounded opacity-70 hover:opacity-100 focus-visible:opacity-100';

const sizes = new WeakMap(); // chart → the size of its legend, in px

/** Down to where (px) the words in the corner reach, for something that begins at `x`. */
export const legendEnd = (chart, x) => {
  const size = sizes.get(chart);
  return size && x < size.width ? size.height : 0;
};
export const setLegendSize = (chart, size) => { sizes.set(chart, size); };

/**
 * @param host    the pane it is written on
 * @param onPress (key, 'edit' | 'remove') a button of an indicator's row
 */
export function createLegend(host, onPress) {
  const box = add('div', 'absolute top-0 left-0 z-[3] max-w-full pt-1 pl-2 pr-1 flex flex-col items-start text-[11px] leading-[18px] tabular-nums pointer-events-none select-none', host);
  box.dir = 'ltr';
  box.style.fontFamily = FONT;
  const top = add('div', 'flex items-start', box);
  const words = add('div', 'min-w-0', top);
  const heads = [0, 1, 2].map(() => add('div', 'w-fit max-w-full flex flex-wrap items-baseline gap-x-2 px-0.5 rounded bg-[var(--legend)]', words));
  const rows = new Map(); // key → { root, words }
  let shape = '';
  let size = { width: 0, height: 0 };
  let grip = null;

  function newRow(key, name) {
    const root = add('div', 'group flex items-center gap-x-2 h-[18px] px-0.5 rounded bg-[var(--legend)] pointer-events-auto', box);
    const values = add('div', 'flex items-baseline gap-x-1.5', root);
    // A finger has nothing to hover with. It finds the same in the list of the indicators.
    const buttons = add('div', 'hidden [@media(hover:hover)]:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100', root);
    button(buttons, { icon: 'edit', label: `הגדרות ${name}`, className: small, onPress: () => onPress(key, 'edit') });
    button(buttons, { icon: 'remove', label: `הסרת ${name}`, className: small, onPress: () => onPress(key, 'remove') });
    return { root, values, name };
  }

  return {
    /** A handle before the name, to move the window by. See useMovePane. */
    setGrip(on) {
      if (on === Boolean(grip)) return;
      shape = '';
      if (on) {
        grip = button(null, { icon: 'grip', label: 'העברת החלון למקום אחר, בגרירה או בחצים', className: 'w-[18px] h-[18px] -ml-1 shrink-0 rounded opacity-60 hover:opacity-100 focus-visible:opacity-100 pointer-events-auto touch-none !cursor-grab' });
        grip.dataset.grip = '';
        top.prepend(grip);
      } else {
        grip.remove();
        grip = null;
      }
    },
    /**
     * @param lines up to three lines of [{ text, label, color, bold }]
     * @param list  [{ key, name, values: [{ text, color }] }], a row for each
     * @param width of the pane, in px
     * @returns { width, height } when it takes more or less room than before, or null
     */
    show({ lines, list, color, background, width }) {
      if (box.dataset.color !== color + background) {
        box.dataset.color = color + background;
        box.style.color = color;
        box.style.setProperty('--words', color);
        box.style.setProperty('--legend', background);
      }
      heads.forEach((head, i) => write(head, lines[i] || []));
      for (const [key, row] of rows) {
        const now = list.find((x) => x.key === key);
        if (now?.name === row.name) continue;
        row.root.remove();
        rows.delete(key);
      }
      for (const { key, name, values } of list) {
        if (!rows.has(key)) rows.set(key, newRow(key, name));
        write(rows.get(key).values, [{ text: name }, ...values]);
      }
      // Every digit is as wide as another, so the room it takes depends on how
      // many there are. Measuring it on every move of the pointer is not free.
      const next = [width, lines[0]?.[0].text, ...lines.map((parts) => parts.map((p) => p.text.length).join()), ...list.map((x) => [x.name, ...x.values.map((v) => v.text.length)].join())].join('|');
      if (next === shape) return null;
      shape = next;
      const before = size;
      size = { width: box.offsetWidth, height: box.offsetHeight };
      return size.width === before.width && size.height === before.height ? null : size;
    },
    remove: () => box.remove(),
  };
}

/** The name of the chart behind its candles. */
export function createWatermark(host) {
  const box = add('div', 'absolute inset-0 z-[1] grid place-items-center overflow-hidden font-semibold whitespace-nowrap pointer-events-none select-none', host);
  box.dir = 'ltr';
  box.style.fontFamily = FONT;
  box.setAttribute('aria-hidden', 'true');
  return {
    show({ text, color, width, height }) {
      if (box.textContent !== text) box.textContent = text;
      box.style.color = color;
      // As large as fits, up to the size of a headline.
      box.style.fontSize = `${Math.round(Math.max(16, Math.min(88, width / 8, height / 3)))}px`;
    },
  };
}

/** A round button in the corner, for when the last candle is out of sight, or the trade the chart is about. */
export function createEndButton(host, onPress, { icon = 'end', label = 'לנר האחרון' } = {}) {
  const node = button(host, { icon, label, className: 'absolute right-3 bottom-8 z-[3] w-8 h-8 rounded-full border border-border-hover bg-bg-overlay text-text-secondary hover:text-text-primary shadow-lg', onPress });
  node.hidden = true;
  return { show: (on) => { node.hidden = !on; } };
}
