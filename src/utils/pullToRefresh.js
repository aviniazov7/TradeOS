// The page is pulled down to refresh it, and the line beside "TradeOS" in the phone header
// climbs with the finger. The pull changes on every move, so it goes straight to CSS (see
// .brand-line in index.css) and the header is not rendered again.

/** All of the line is hidden. A little more than its length, so its round end is hidden too. */
const HIDDEN = 1.05;
/** One climb of the line, the length of `brand-climb` in index.css. */
export const CLIMB_MS = 650;

const root = () => document.documentElement;

/** `share`: 0 when the pull starts, 1 when letting go refreshes the page. */
export function showPull(share) {
  root().dataset.pull = 'pulling';
  root().style.setProperty('--brand-line', String(Number((HIDDEN * (1 - Math.min(Math.max(share, 0), 1))).toFixed(3))));
}

/** The line climbs again and again until `endPull`. */
export function showRefreshing() {
  root().dataset.pull = 'refreshing';
  root().style.removeProperty('--brand-line');
}

/** The line is in its place. After a pull that was let go too early, it goes there by itself. */
export function endPull() {
  delete root().dataset.pull;
  root().style.removeProperty('--brand-line');
}

/** How long until the line is whole again, so that it does not stop in the middle of a climb. */
export function restOfClimb(sinceMs) {
  return Math.max(1, Math.ceil(sinceMs / CLIMB_MS)) * CLIMB_MS - sinceMs;
}
