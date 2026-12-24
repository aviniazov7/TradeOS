import { useLayoutEffect, useRef, useState } from 'react';

/** Between the box and the bottom bar. */
const GAP = 8;

/**
 * How tall a box can be on this screen: from where it starts down to the bottom bar, or
 * to the end of the page where there is no bar. Whatever is above the box (a banner, a
 * header that grew a line) is measured, so nothing here guesses its height.
 *
 * `room` is null until it is measured. `slack` is what the page keeps empty under its
 * content for the bar. A box that already ends above the bar can give it back, and then
 * the page has nothing to scroll.
 */
export function useRoomBelow() {
  const ref = useRef(null);
  const [space, setSpace] = useState({ room: null, slack: 0 });

  useLayoutEffect(() => {
    const scroller = ref.current?.closest('#app-scroll');
    const page = scroller?.querySelector('main');
    if (!page) return undefined;
    const measure = () => {
      if (!ref.current) return;
      // Offsets, because a page that is still sliding in has a moving rectangle.
      let top = 0;
      for (let node = ref.current; node && node !== scroller; node = node.offsetParent) top += node.offsetTop;
      const padding = parseFloat(getComputedStyle(page).paddingBottom) || 0;
      const bar = document.querySelector('[data-bottom-bar]');
      const covered = bar?.getClientRects().length
        ? scroller.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + GAP
        : padding;
      const room = Math.floor(scroller.clientHeight - covered - top);
      const slack = Math.max(0, Math.round(padding - covered));
      setSpace((now) => (now.room === room && now.slack === slack ? now : { room, slack }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(scroller);
    watch.observe(page);
    return () => watch.disconnect();
  }, []);

  return { ref, ...space };
}
