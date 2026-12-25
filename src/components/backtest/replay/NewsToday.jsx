import { formatDateShort } from '../../../utils/formatters';
import { NewsRows } from '../TradeNews';
import { panelTitle } from './fields';

/**
 * The economic news of the day the simulation is in. What is still ahead says
 * when it comes, and nothing more.
 * @param covered the table knows everything about this day
 * @param trade   { has(event), toggle(event), full } when there is a trade to add them to
 * @param attach  the ones that come out during a trade join it by themselves
 */
export default function NewsToday({ list, covered, clock, trade, attach }) {
  return (
    <section data-guide="news" data-testid="news-today">
      <h4 className={`${panelTitle} mb-1.5 flex items-center justify-between`}>חדשות היום <span dir="ltr" className="font-normal text-text-muted">{formatDateShort(clock)}</span></h4>
      {list.length > 0
        ? <NewsRows list={list} clock={clock} trade={trade} />
        : <p className="text-xs text-text-muted">{covered ? 'אין היום חדשות חשובות.' : 'אין לנו נתוני חדשות לתאריך הזה.'}</p>}
      {list.length > 0 && (attach || !trade) && (
        <p className="mt-1.5 text-[11px] text-text-muted">{attach ? 'מה שיוצא בזמן עסקה פתוחה מתווסף אליה לבד.' : 'אחרי שבוחרים לונג או שורט אפשר להוסיף אותן לעסקה.'}</p>
      )}
    </section>
  );
}
