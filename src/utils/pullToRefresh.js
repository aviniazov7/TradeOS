// The page is pulled down to refresh it, and the line beside "TradeOS" in the phone header
// climbs with the finger. The pull changes on every move, so it goes straight to CSS (see
// .brand-line in index.css) and the header is not rendered again.

/** All of the line is hidden. A little more than its length, so its round end is hidden too. */
const HIDDEN = 1.05;
const CLIMB = 'tradeos_climb';

const root = () => document.documentElement;

/** `share`: 0 when the pull starts, 1 when letting go refreshes the page. */
export function showPull(share) {
  root().dataset.pull = 'pulling';
  root().style.setProperty('--brand-line', String(Number((HIDDEN * (1 - Math.min(Math.max(share, 0), 1))).toFixed(3))));
}

/** The line climbs again and again until the page is replaced, and once more on the new page. */
export function showRefreshing() {
  root().dataset.pull = 'refreshing';
  root().style.removeProperty('--brand-line');
  try { sessionStorage.setItem(CLIMB, '1'); } catch { /* private mode */ }
}

/** Let go too early: the line goes on to its place by itself. */
export function endPull() {
  delete root().dataset.pull;
  root().style.removeProperty('--brand-line');
}

/** True on the page that a pull has just loaded. */
export function cameFromPull() {
  try { return sessionStorage.getItem(CLIMB) === '1'; } catch { return false; }
}
export function forgetPull() {
  try { sessionStorage.removeItem(CLIMB); } catch { /* private mode */ }
}
