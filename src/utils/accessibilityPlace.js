import { useSyncExternalStore } from 'react';

// The accessibility button floats in the bottom corner of every page. On a phone that
// corner can be taken, as in a chat that has its send button there. Such a page gives the
// button a place of its own: an element with `ref={setAccessibilityPlace}`.

let place = null;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setAccessibilityPlace(element) {
  place = element;
  listeners.forEach((listener) => listener());
}

/** The element the open page gave the button, or null. */
export const useAccessibilityPlace = () => useSyncExternalStore(subscribe, () => place);
