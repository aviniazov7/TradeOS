import { useMemo, useState } from 'react';
import { useEconNews } from '../../../hooks/useEconNews';
import { MAX_TRADE_NEWS, NEWS, byTime, mainNews, newsCovered, newsDuring, newsFor, newsOfDay } from '../../../utils/econNews';

const NONE = [];
const NO_PICKS = { add: NONE, drop: NONE };
const ids = (list) => (Array.isArray(list) ? list.filter((id) => typeof id === 'string').slice(0, 50) : NONE);

/**
 * The economic news in the simulator: the ones to mark on the charts, those of
 * today, and the ones that go with the trade.
 *
 * What comes out during a trade joins it by itself, unless the user turned that
 * off. What the user adds or takes off by hand always wins.
 *
 * @param prefs { on, all, attach }
 * @param start { add, drop } what the user added and took off before the page was closed
 */
export function useSimulatorNews({ symbol, prefs, start }) {
  const { on, all, attach } = prefs;
  const table = useEconNews(on);
  const [picks, setPicks] = useState(() => ({ add: ids(start?.add), drop: ids(start?.drop) }));
  const every = useMemo(() => (table ? newsFor(table, symbol) : NONE), [table, symbol]);
  const list = useMemo(() => (all ? every : every.filter(({ kind }) => NEWS[kind].high)), [every, all]);

  return {
    ready: Boolean(table),
    list,
    picks,
    today: (clock) => newsOfDay(list, clock),
    covered: (clock) => Boolean(table) && newsCovered(table, symbol, clock),
    /** The news of a trade that was open { from, to }. */
    during: ({ from, to }) => {
      const byHand = every.filter((e) => picks.add.includes(e.id));
      const alone = attach ? newsDuring(list, { from, to }).filter((e) => !picks.add.includes(e.id) && !picks.drop.includes(e.id)) : NONE;
      return [...byHand, ...mainNews(alone)].slice(0, MAX_TRADE_NEWS).sort(byTime);
    },
    pick: ({ id }, added) => setPicks(({ add, drop }) => {
      const [others, dropped] = [add.filter((x) => x !== id), drop.filter((x) => x !== id)];
      return added ? { add: [...others, id], drop: dropped } : { add: others, drop: [...dropped, id] };
    }),
    /** A new trade begins with nothing picked. */
    restart: () => setPicks(NO_PICKS),
  };
}
