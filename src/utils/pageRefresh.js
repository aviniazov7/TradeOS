// The page is pulled down to refresh it. What comes from outside (prices, balances, news) is
// asked for again, and takes the place of what is on the screen. The page itself is not loaded
// again: that showed a black screen, and lost what was typed and not saved yet. Trades and
// journals need nothing here, because they are always live.

const loaders = new Set();

/**
 * `load` runs on every refresh until the returned function is called. A loader keeps the old
 * data on the screen while it waits, and when it fails.
 */
export function onRefresh(load) {
  loaders.add(load);
  return () => { loaders.delete(load); };
}

/** Ends when every loader has answered, well or badly. A slow one is not waited for. */
export function refreshData(limitMs = 6_000) {
  const all = Promise.allSettled([...loaders].map(async (load) => load()));
  let timer;
  const limit = new Promise((done) => { timer = setTimeout(done, limitMs); });
  return Promise.race([all, limit]).finally(() => clearTimeout(timer));
}

// Every build of the site gives its main script a name of its own.
const MAIN_SCRIPT = /<script[^>]*\stype="module"[^>]*\ssrc="(\/assets\/[^"]+)"/;

/**
 * An open page goes on with the version it was opened with, and a refresh is how people get the
 * next one. True only when the site answers with another version.
 */
export async function newVersionIsOut(limitMs = 4_000) {
  const running = document.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute('src');
  if (!running) return false; // the development server
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), limitMs);
  try {
    // With this mark the service worker stays out, and does not answer with its offline copy.
    const res = await fetch('/index.html?__tos_net=1', { cache: 'no-store', signal: stop.signal });
    const served = res.ok ? MAIN_SCRIPT.exec(await res.text())?.[1] : null;
    return Boolean(served) && served !== running;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
