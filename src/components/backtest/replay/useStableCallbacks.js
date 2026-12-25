import { useEffect, useRef, useState } from 'react';

/**
 * One object that never changes, whose functions always run their newest
 * version. For long-lived listeners such as a chart, which must not be built
 * again because a callback is new on every render.
 */
export function useStableCallbacks(callbacks) {
  const newest = useRef(callbacks);
  useEffect(() => { newest.current = callbacks; });
  const [stable] = useState(() => Object.fromEntries(
    Object.keys(callbacks).map((name) => [name, (...args) => newest.current[name](...args)]),
  ));
  return stable;
}
