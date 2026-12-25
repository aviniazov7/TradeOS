import { useEffect, useState } from 'react';
import { readNewsTable } from '../utils/econNews';

// The table is a file of its own that ships with the app: nothing is asked
// from a server, and it is only downloaded by whoever needs it.
let table = null;
let loading = null;
function load() {
  loading ??= import('../data/econNews.json')
    .then((file) => { table = readNewsTable(file.default); return table; })
    .catch((err) => { loading = null; throw err; });
  return loading;
}

/** The economic news (see econNews.js), or null until they are here. */
export function useEconNews(wanted = true) {
  const [news, setNews] = useState(table);
  useEffect(() => {
    if (!wanted || news) return undefined;
    let left = false;
    load().then((next) => { if (!left) setNews(next); }, (err) => console.warn('econ news:', err?.message || err));
    return () => { left = true; };
  }, [wanted, news]);
  return wanted ? news : null;
}
