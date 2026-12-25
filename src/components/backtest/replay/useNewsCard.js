import { useEffect, useRef, useState } from 'react';

const LEAVE_MS = 200; // the way from the mark to the card

/**
 * The card of the news mark that the pointer is on. A press keeps it open, and
 * stops the simulation so the mark does not run away from under it. Another
 * press closes it, and so does the simulation when it moves on.
 * @returns { card, show(paneId, mark | null, pressed), hold, leave, close }
 *   card: { pane, key, events, x, top, bottom, pressed } or null
 */
export function useNewsCard({ replay, playing, pause }) {
  const [card, setCard] = useState(null);
  const timer = useRef(null);
  const hold = () => clearTimeout(timer.current);
  const close = () => { hold(); setCard(null); };
  const leave = () => {
    hold();
    timer.current = setTimeout(() => setCard((now) => (now?.pressed ? now : null)), LEAVE_MS);
  };

  useEffect(() => replay.onChange(({ type }) => { if (type !== 'trade') setCard(null); }), [replay]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    card,
    hold,
    leave,
    close,
    show: (pane, mark, pressed) => {
      if (pressed) {
        hold();
        pause();
        setCard((now) => (now?.pressed && now.pane === pane && now.key === mark.key ? null : { ...mark, pane, pressed }));
      } else if (!mark) {
        leave();
      } else if (!playing) {
        hold();
        setCard((now) => (now?.pressed ? now : { ...mark, pane, pressed }));
      }
    },
  };
}
