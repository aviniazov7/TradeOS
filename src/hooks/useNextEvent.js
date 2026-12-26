import { useEffect, useState } from 'react';
import { onRefresh } from '../utils/pageRefresh';

const WORKER_URL = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The next strong release of the coming week. A week with none has the next one of any size. */
export const pickNext = (events, now) => {
  const ahead = events.filter((event) => event.at > now);
  return ahead.find((event) => event.strong && event.at < now + WEEK_MS) || ahead[0] || null;
};

/** The next economic release (see nextEvents.js), null when none is known, or undefined while it loads. */
export function useNextEvent(now) {
  const [events, setEvents] = useState();
  useEffect(() => {
    let gone = false;
    const load = () => import('../utils/nextEvents')
      .then(({ loadEventsAhead }) => loadEventsAhead(WORKER_URL, (next) => { if (!gone) setEvents(next); }))
      .catch(() => { if (!gone) setEvents((known) => known || []); });
    load();
    const offRefresh = onRefresh(load);
    return () => { gone = true; offRefresh(); };
  }, []);
  return events && pickNext(events, now);
}
