/**
 * Save the latest version of something without writing on every change.
 * `save(data)` waits a while, `save(data, true)` only a moment, and `flush()`
 * writes now what is still waiting. Only the last version is written.
 */
export function createDelayedSaver(write, { soon = 1000, later = 30000 } = {}) {
  let waiting = null;
  let timer = null;
  let due = Infinity;

  function flush() {
    clearTimeout(timer);
    timer = null;
    due = Infinity;
    if (!waiting) return;
    const { data } = waiting;
    waiting = null;
    write(data);
  }

  return {
    save(data, urgent = false) {
      waiting = { data };
      const at = Date.now() + (urgent ? soon : later);
      if (at >= due) return;
      clearTimeout(timer);
      due = at;
      timer = setTimeout(flush, at - Date.now());
    },
    flush,
  };
}
