import { useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useEconNews } from '../../hooks/useEconNews';
import { MAX_TRADE_NEWS, NEWS, byRank, byTime, fittingNews, isOut, localDay, newsCovered, newsFits, newsFor, newsNumbers, newsPlace, readTradeNews, spanText, toggledNews } from '../../utils/econNews';
import { formatDate, formatDateShort, formatTime } from '../../utils/formatters';

// Economic news the way they look everywhere in the backtest: a red dot moves
// the market strongly, an amber one less. The words next to it say the same.

/** `out` false: a ring, for one that has not happened yet. */
export function NewsDot({ kind, out = true, className = 'w-2 h-2' }) {
  const color = NEWS[kind].high ? 'var(--status-loss)' : 'var(--news-medium)';
  return <span aria-hidden className={`inline-block shrink-0 rounded-full ${className}`} style={out ? { background: color } : { boxShadow: `inset 0 0 0 1.5px ${color}` }} />;
}

/**
 * On or off a trade.
 * @param trade { has(event), toggle(event), full }
 */
export function NewsToggle({ event, trade, className = '' }) {
  const added = trade.has(event);
  const full = trade.full && !added;
  const Icon = added ? Check : Plus;
  return (
    <button
      type="button" aria-pressed={added} aria-label={`${NEWS[event.kind].name}: בעסקה`} disabled={full} onClick={() => trade.toggle(event)}
      title={full ? `עד ${MAX_TRADE_NEWS} חדשות לעסקה` : added ? 'הסרה מהעסקה' : 'הוספה לעסקה'}
      className={`shrink-0 h-7 px-2 inline-flex items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${added
        ? 'border-accent-primary/40 bg-accent-primary/10 text-accent-primary'
        : 'border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover'} ${className}`}
    >
      <Icon className="w-3 h-3" /> {added ? 'נוסף' : 'הוסף'}
    </button>
  );
}

/** What it printed, next to the time before. */
export function NewsNumbers({ event, out = true }) {
  const rows = newsNumbers(event, out);
  if (!rows.length) return null;
  const [result, before] = [rows.some((x) => x.value), rows.some((x) => x.previous)];
  const head = 'ps-4 pb-1 text-left text-[10px] font-normal text-text-muted';
  const cell = 'ps-4 py-0.5 text-left whitespace-nowrap num-mono';
  return (
    <table className="w-full text-xs">
      <thead>
        <tr>
          <th scope="col" className="pb-1"><span className="sr-only">נתון</span></th>
          {result && <th scope="col" className={head}>תוצאה</th>}
          {before && <th scope="col" className={head}>קודם</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => (
          <tr key={x.label}>
            <th scope="row" className="w-full py-0.5 text-right font-normal text-text-secondary">{x.label}</th>
            {result && <td className={`${cell} font-bold text-text-primary`}><span dir="ltr">{x.value || '-'}</span></td>}
            {before && <td className={`${cell} text-text-muted`}><span dir="ltr">{x.previous || '-'}</span></td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One release in full. `note`: something to say about its time, such as where it falls in a trade. `corner`: a button at the end of its name. */
export function NewsDetails({ event, out = true, note, corner, children }) {
  const { name, code, currency, high, about, fields } = NEWS[event.kind];
  const unknown = out && fields.length > 0 && !event.values.some(Number.isFinite);
  return (
    <article className="space-y-2" data-news={event.kind}>
      <header>
        <div className="flex items-center gap-2">
          <NewsDot kind={event.kind} out={out} />
          <h4 className="min-w-0 flex-1 text-sm font-bold leading-snug text-text-primary">{name}</h4>
          <span dir="ltr" className="shrink-0 px-1.5 py-0.5 rounded-md bg-bg-tertiary text-[11px] font-semibold text-text-secondary">{code}</span>
          {corner}
        </div>
        <p className="mt-0.5 ps-4 text-[11px] text-text-muted">
          {about && 'בערך '}<span dir="ltr">{formatDate(event.at)} {formatTime(event.at)}</span> · {currency} · חשיבות {high ? 'גבוהה' : 'בינונית'}
        </p>
        {note && <p className="ps-4 text-[11px] font-semibold text-accent-primary">{note}</p>}
      </header>
      {unknown && <p className="text-[11px] text-text-muted">התוצאה לא נמצאת בטבלה שלנו.</p>}
      <NewsNumbers event={event} out={out} />
      {children}
    </article>
  );
}

/** What there is to say about a release in one line. Numbers that have no room are left for the open row, `shown`. */
function InShort({ event, out, clock, shown }) {
  const { code, about, fields } = NEWS[event.kind];
  return (
    <span className="min-w-0 h-4 flex flex-wrap gap-x-2 overflow-hidden leading-4">
      <span dir="ltr">{code}</span>
      {!out && <span className="text-accent-primary whitespace-nowrap">{about && 'בערך '}בעוד {spanText(event.at - clock)}</span>}
      {!shown && newsNumbers(event, out).filter((x) => x.value).map((x) => (
        <span key={x.label} className="whitespace-nowrap">{fields.length > 1 && `${x.label} `}<b dir="ltr" className="font-semibold text-text-secondary">{x.value}</b></span>
      ))}
    </span>
  );
}

/**
 * Releases one under the other. Pressing one shows its numbers.
 * @param clock what comes after it is still ahead
 * @param trade { has(event), toggle(event), full } when there is a trade to add them to
 */
export function NewsRows({ list, clock = Infinity, trade }) {
  const [open, setOpen] = useState(null);
  const dated = list.length > 1 && localDay(list[0].at).to <= list[list.length - 1].at;
  return (
    <ul className="rounded-xl border border-border-primary divide-y divide-border-primary">
      {list.map((event) => {
        const { name, high } = NEWS[event.kind];
        const out = isOut(event, clock);
        const more = newsNumbers(event, out).length > 0;
        const shown = more && open === event.id;
        const Row = more ? 'button' : 'div';
        const press = more && { type: 'button', 'aria-expanded': shown, onClick: () => setOpen(shown ? null : event.id) };
        return (
          <li key={event.id} data-news={event.kind}>
            <div className="flex items-center gap-2 px-2 py-1.5">
              <Row {...press} className={`group flex-1 min-w-0 flex items-start gap-2 text-right ${more ? 'cursor-pointer' : ''}`}>
                <span dir="ltr" className="w-8 shrink-0 pt-px text-[11px] num-mono text-text-muted">{formatTime(event.at)}{dated && <span className="block">{formatDateShort(event.at)}</span>}</span>
                <NewsDot kind={event.kind} out={out} className="mt-1.5 w-2 h-2" />
                <span className="flex-1 min-w-0">
                  <span className={`block text-[13px] leading-snug ${high ? 'font-semibold text-text-primary' : 'text-text-secondary'}`}>{name}<span className="sr-only">, חשיבות {high ? 'גבוהה' : 'בינונית'}</span></span>
                  <span className="flex items-center gap-1.5 text-[11px] text-text-muted">
                    <InShort event={event} out={out} clock={clock} shown={shown} />
                    {more && <ChevronDown aria-hidden className={`w-3 h-3 shrink-0 transition-transform group-hover:text-text-primary ${shown ? 'rotate-180' : ''}`} />}
                  </span>
                </span>
              </Row>
              {trade && <NewsToggle event={event} trade={trade} />}
            </div>
            {shown && <div className="pb-2 pe-2 ps-16"><NewsNumbers event={event} out={out} /></div>}
          </li>
        );
      })}
    </ul>
  );
}

const chip = 'inline-flex items-center gap-1 rounded-full border whitespace-nowrap font-semibold';

/** The news of a trade in one line: the strongest first, and how many more there are. */
export function NewsChips({ trade, max = MAX_TRADE_NEWS }) {
  const news = readTradeNews(trade).sort(byRank);
  if (!news.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="trade-news-chips">
      {news.slice(0, max).map((e) => (
        <span key={e.id} title={[NEWS[e.kind].name, newsPlace(e.at, trade)].filter(Boolean).join(', ')} className={`${chip} h-5 px-1.5 border-border-primary text-[10px] text-text-secondary`}>
          <NewsDot kind={e.kind} className="w-1.5 h-1.5" /><span dir="ltr">{NEWS[e.kind].code}</span>
        </span>
      ))}
      {news.length > max && <span dir="ltr" className="text-[10px] text-text-muted">+{news.length - max}</span>}
    </span>
  );
}

/** The news of a trade in full, for its details window. `wide`: side by side, under the chart. */
export function TradeNewsList({ trade, wide }) {
  const news = readTradeNews(trade);
  if (!news.length) return null;
  return (
    <section data-testid="trade-news">
      <h3 className="mb-1.5 text-xs font-semibold text-text-secondary">חדשות כלכליות</h3>
      <ul className={`grid gap-2 ${wide ? 'sm:grid-cols-2' : ''} ${wide && news.length > 2 ? 'xl:grid-cols-3' : ''}`}>
        {news.map((e) => (
          // A result that was still ahead when the trade closed was not saved with it.
          <li key={e.id} className="rounded-lg bg-bg-tertiary/50 p-2.5"><NewsDetails event={e} out={e.values.length > 0 || !NEWS[e.kind].fields.length} note={newsPlace(e.at, trade)} /></li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The news of the day of a trade that is typed in by hand, to add to it. One line
 * says how many there are, and opens the list.
 * @param trade    { pair, date, exitDate, news }
 * @param onChange (news) the list to save with the trade
 */
export function NewsPicker({ trade, onChange }) {
  const table = useEconNews();
  const [open, setOpen] = useState(false);
  if (!table || !Number.isFinite(Date.parse(trade.date))) return null;
  const added = fittingNews(trade);
  const has = (event) => added.some((e) => e.id === event.id);
  const list = [...added, ...newsFor(table, trade.pair).filter((e) => newsFits(e, trade) && !has(e))].sort(byTime);
  const target = { has, toggle: (event) => onChange(toggledNews(trade, event)), full: added.length >= MAX_TRADE_NEWS };
  if (!list.length) {
    return (
      <p data-testid="news-picker" className="text-[11px] text-text-muted">
        {newsCovered(table, trade.pair, Date.parse(trade.date)) ? 'אין ביום הזה חדשות חשובות.' : 'אין לנו נתוני חדשות לתאריך הזה.'}
      </p>
    );
  }
  return (
    <div data-testid="news-picker">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-border-primary bg-bg-tertiary px-3 text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer">
        חדשות כלכליות באותו יום
        <span className="rounded-full bg-accent-primary/15 px-1.5 text-[11px] font-bold leading-5 text-accent-primary">{added.length ? `${added.length} בעסקה` : list.length}</span>
        <ChevronDown aria-hidden className={`ms-auto w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-1.5 max-h-56 md:max-h-36 overflow-y-auto"><NewsRows list={list} trade={target} /></div>}
    </div>
  );
}
