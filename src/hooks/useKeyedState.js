import { useCallback, useState } from 'react';

// State that belongs to one key: a user id, a wallet, a request.
//
// When `key` changes, the state is rebuilt with `init(key, previousValue)` in
// the same render, so no frame shows the previous key's data and no effect has
// to call setState just to reset it. `previousValue` is undefined on mount; it
// lets a hook keep the old rows on screen while the new ones load.
//
// The returned setter only writes while its key is current. A late answer for
// an old key (a slow fetch, a listener that fired before cleanup) is dropped.
// It takes a value or an updater, like a useState setter.
export function useKeyedState(key, init) {
  const [state, setState] = useState(() => ({ key, value: init(key, undefined) }));
  let current = state;
  if (!Object.is(state.key, key)) {
    current = { key, value: init(key, state.value) };
    setState(current);
  }

  const set = useCallback((next) => {
    setState((s) => {
      if (!Object.is(s.key, key)) return s;
      const value = typeof next === 'function' ? next(s.value) : next;
      return Object.is(value, s.value) ? s : { key, value };
    });
  }, [key]);

  return [current.value, set];
}
