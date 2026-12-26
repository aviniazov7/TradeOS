import { useEffect, useState } from 'react';

/**
 * The simulator over the whole window: always on a computer, and on a phone
 * when it is asked for. On a computer "full screen" is the browser's own.
 * @returns { covers, on, toggle } where `toggle` is null in a browser that has none
 */
export function useFullScreen(wide) {
  const [asked, setAsked] = useState(false);
  const [browser, setBrowser] = useState(() => Boolean(document.fullscreenElement));
  const covers = wide || asked;

  // The app's own bars step aside. See index.css.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-replay-full', covers);
    return () => document.documentElement.removeAttribute('data-replay-full');
  }, [covers]);

  useEffect(() => {
    const changed = () => setBrowser(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      // The button that turns it off is gone with the simulator.
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  if (!wide) return { covers, on: asked, toggle: () => setAsked((v) => !v) };
  return {
    covers,
    on: browser,
    // Refused by the browser: the simulator fills the window as it is.
    toggle: document.fullscreenEnabled ? () => (browser ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}) : null,
  };
}
