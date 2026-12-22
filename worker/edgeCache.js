// Where this Worker keeps its Cache API entries. Use edgeCache instead of
// caches.default (lint enforces it).
//
// trade-os, trade-os-staging and tradeos-alerts sit on one workers.dev
// subdomain, and caches.default is a single store for all of them. Production
// served prices and news briefs that staging had saved, and shared its locks
// and counters. Staging now has a cache of its own. Production and the alerts
// cron stay together on caches.default: the news brief lock is meant for both.

const STAGING_WORKER = 'trade-os-staging';
let onStaging = false;

// A Worker cannot read its own name, so the host it was called on tells which
// one it is. An isolate runs a single Worker, so all its requests agree.
export function setEdgeCacheHost(hostname) {
  onStaging = hostname.includes(STAGING_WORKER);
}

function call(method, args) {
  if (!onStaging) return caches.default[method](...args);
  return caches.open(STAGING_WORKER).then((cache) => cache[method](...args));
}

export const edgeCache = {
  match: (...args) => call('match', args),
  put: (...args) => call('put', args),
  delete: (...args) => call('delete', args),
};
