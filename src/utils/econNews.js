// Economic news in the backtest: what each release is, which ones matter to a
// symbol, when its result may be shown, and which ones belong to a trade.
//
// Pure. The table is src/data/econNews.json, loaded by useEconNews. News that
// were saved with a trade are shown without it. See docs/ECON_NEWS.md.

import { DAY_MS, TF_MS, resolveReplayMarket } from './replayMarket';

const MIN = TF_MS['1m'];
const HOUR = TF_MS['1H'];

const percent = (v) => `${v.toFixed(1)}%`;
const rate = (v) => `${v}%`;
// The table keeps thousands: 214 → 214K, 7739 → 7.74M.
const count = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(2)}M` : `${v}K`);
const range = (low, [, high]) => (Number.isFinite(high) ? `${low}%-${high}%` : rate(low));

const release = (rank, code, name, fields, more) => ({ rank, code, name, fields, currency: 'USD', high: true, top: false, ...more });
const decision = (rank, code, currency, where, more) => release(rank, code, `החלטת הריבית ${where}`, [['ריבית', rate]], { currency, top: true, ...more });

/**
 * Every kind of news, by its name in the table.
 *   rank      which one gives its name to a candle that has a few
 *   high      moves the market strongly. top: the few that decide a day
 *   fields    what each number of its row is
 *   series    kinds that continue one another, for "the time before"
 *   sudden    was not on any calendar, so it is a secret until it happens
 *   about     its hour is not fixed
 */
export const NEWS = {
  fomc: release(1, 'FOMC', 'החלטת הריבית של הפד', [['ריבית', range]], { top: true }),
  fomcExtra: release(1, 'FOMC', 'החלטת ריבית פתאומית של הפד', [['ריבית', range]], { top: true, series: 'fomc', sudden: true }),
  nfp: release(2, 'NFP', 'דוח התעסוקה בארה״ב', [['משרות חדשות', count], ['אבטלה', percent], ['שכר לשעה, חודשי', percent]], { top: true }),
  cpi: release(3, 'CPI', 'מדד המחירים לצרכן', [['חודשי', percent], ['שנתי', percent], ['ליבה, חודשי', percent], ['ליבה, שנתי', percent]], { top: true }),
  pce: release(4, 'PCE', 'מדד מחירי ההוצאה לצריכה פרטית', [['חודשי', percent], ['ליבה, חודשי', percent], ['ליבה, שנתי', percent]], { top: true }),
  ecb: decision(5, 'ECB', 'EUR', 'באירופה'),
  boe: decision(5, 'BoE', 'GBP', 'בבריטניה'),
  boj: decision(5, 'BoJ', 'JPY', 'ביפן', { about: true }),
  snb: decision(5, 'SNB', 'CHF', 'בשווייץ'),
  boc: decision(5, 'BoC', 'CAD', 'בקנדה'),
  rba: decision(5, 'RBA', 'AUD', 'באוסטרליה'),
  rbnz: decision(5, 'RBNZ', 'NZD', 'בניו זילנד'),
  gdp: release(6, 'GDP', 'התוצר בארה״ב, אומדן ראשון', [['קצב שנתי', percent]]),
  ppi: release(7, 'PPI', 'מדד המחירים ליצרן', [['חודשי', percent], ['שנתי', percent]]),
  retail: release(8, 'Retail', 'מכירות קמעונאיות', [['חודשי', percent]]),
  gdp2: release(9, 'GDP', 'התוצר בארה״ב, אומדן שני', [['קצב שנתי', percent]], { high: false, series: 'gdp' }),
  gdp3: release(9, 'GDP', 'התוצר בארה״ב, אומדן שלישי', [['קצב שנתי', percent]], { high: false, series: 'gdp' }),
  minutes: release(10, 'Minutes', 'פרוטוקול ישיבת הריבית של הפד', [], { high: false }),
  jolts: release(11, 'JOLTS', 'משרות פנויות בארה״ב', [['משרות', count]], { high: false }),
  claims: release(12, 'Claims', 'תביעות אבטלה שבועיות', [['תביעות', count]], { high: false }),
  durable: release(13, 'Durable', 'הזמנות מוצרים בני קיימא', [['חודשי', percent]], { high: false }),
  housing: release(14, 'Housing', 'התחלות ואישורי בנייה', [['התחלות', count], ['אישורים', count]], { high: false }),
  homes: release(15, 'Homes', 'מכירות בתים חדשים', [['קצב שנתי', count]], { high: false }),
};

export const NEWS_NAMES = Object.keys(NEWS);
const rankOf = ({ kind }) => NEWS[kind].rank;
export const byTime = (a, b) => a.at - b.at || rankOf(a) - rankOf(b);
export const byRank = (a, b) => rankOf(a) - rankOf(b) || a.at - b.at;

/**
 * The table → every release in order of time, as { id, kind, at, values, previous }.
 * `previous` is what the release before it printed, and empty when that is not known.
 */
export function readNewsTable({ updated, from, events }) {
  const list = NEWS_NAMES.flatMap((kind) => (events[kind] || []).map(([at, ...values]) => ({ id: `${kind}@${at}`, kind, at: Date.parse(at), values }))).sort(byTime);
  const last = {};
  for (const e of list) {
    const series = NEWS[e.kind].series || e.kind;
    e.previous = last[series] || [];
    last[series] = e.values;
  }
  return { list, from: { USD: Date.parse(from.USD), other: Date.parse(from.other) }, until: Date.parse(updated) + DAY_MS };
}

// ── Which news matter to a symbol ──────────────────────────────────────

const INDEX_CURRENCY = { GER40: 'EUR', UK100: 'GBP' };

/** The currencies whose news move a symbol. Whatever is not a currency pair trades against the dollar. */
export function newsCurrencies(symbol) {
  const market = resolveReplayMarket(symbol);
  const name = String(market?.symbol || symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (market?.kind === 'forex') return [name.slice(0, 3), name.slice(3)];
  return INDEX_CURRENCY[name] ? [INDEX_CURRENCY[name], 'USD'] : ['USD'];
}

/** The news of a symbol, or only the ones that move it strongly. */
export function newsFor(table, symbol, all = true) {
  const currencies = newsCurrencies(symbol);
  return table.list.filter(({ kind }) => currencies.includes(NEWS[kind].currency) && (all || NEWS[kind].high));
}

/** What a chart has room for: the higher its timeframe, the fewer of them. */
export function newsOnTimeframe(list, tf) {
  const size = TF_MS[tf];
  if (size > TF_MS['1D']) return [];
  if (size > TF_MS['4H']) return list.filter(({ kind }) => NEWS[kind].top);
  if (size > HOUR) return list.filter(({ kind }) => NEWS[kind].high);
  return list;
}

// ── Time ───────────────────────────────────────────────────────────────

/** Its result is known. At the exact minute of a release it is not. */
export const isOut = (event, clock) => event.at < clock;

/** Whether it may be on the screen at all: a rate cut nobody announced may not, until it happened. */
export const isKnown = (event, clock) => isOut(event, clock) || !NEWS[event.kind].sudden;

function firstFrom(list, at) {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid].at < at) low = mid + 1; else high = mid;
  }
  return low;
}

/** from <= at < to */
export const newsBetween = (list, from, to) => list.slice(firstFrom(list, from), firstFrom(list, to));

/** Midnight before `ms` on this device's clock, and the next one. */
export function localDay(ms) {
  const from = new Date(ms).setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from, to: to.getTime() };
}

/** The news of the day that `clock` is in, as far as they are known at `clock`. */
export function newsOfDay(list, clock) {
  const { from, to } = localDay(clock);
  return newsBetween(list, from, to).filter((e) => isKnown(e, clock));
}

/** Whether the table holds everything about the day of `ms`, so that an empty one really is one. */
export function newsCovered(table, symbol, ms) {
  const { from } = localDay(ms);
  return from < table.until && newsCurrencies(symbol).every((c) => from >= (c === 'USD' ? table.from.USD : table.from.other));
}

// ── The news of a trade ────────────────────────────────────────────────

export const MAX_TRADE_NEWS = 12;
const LEAD = HOUR;
const LONG_TRADE = 2 * DAY_MS;

/**
 * The news that go with a trade by themselves: out while it was open, or up to
 * an hour before it began. Of a trade that took days, only the strong ones.
 */
export function newsDuring(list, { from, to }) {
  return newsBetween(list, from - LEAD, to).filter(({ kind }) => to - from <= LONG_TRADE || NEWS[kind].high);
}

/** Whether it can be added to a trade by hand: on one of the days it was open. */
export function newsFits(event, { date, exitDate }) {
  const entry = Date.parse(date);
  const exit = Math.max(entry, Date.parse(exitDate) || entry);
  return event.at >= localDay(entry - LEAD).from && event.at < localDay(exit).to;
}

/** As many as one trade keeps: the most important ones, in order of time. */
export const mainNews = (list) => [...list].sort(byRank).slice(0, MAX_TRADE_NEWS).sort(byTime);

/** What is saved with a trade. A result that was still ahead when it closed is left out. */
export const savedNews = (event, clock = Infinity) => ({
  kind: event.kind,
  at: new Date(event.at).toISOString(),
  values: isOut(event, clock) ? event.values : [],
  previous: event.previous,
});

const numbers = (list) => (Array.isArray(list) ? list.map((v) => (Number.isFinite(v) ? v : null)) : []);

/** The news saved with a trade, as { id, kind, at, values, previous }. Drops whatever cannot be shown. */
export function readTradeNews(trade) {
  return (Array.isArray(trade?.news) ? trade.news : [])
    .map((n) => ({ kind: n?.kind, at: Date.parse(n?.at), values: numbers(n?.values), previous: numbers(n?.previous) }))
    .filter((n) => NEWS_NAMES.includes(n.kind) && Number.isFinite(n.at))
    .map((n) => ({ id: `${n.kind}@${new Date(n.at).toISOString().slice(0, 16)}Z`, ...n }))
    .sort(byTime);
}

/** Without the ones of a day that the trade was moved away from. */
export const fittingNews = (trade) => readTradeNews(trade).filter((e) => newsFits(e, trade));

/** The news of a saved trade, to save again, with one more or without one that is already there. */
export function toggledNews(trade, event, clock) {
  const now = readTradeNews(trade);
  const rest = now.filter((e) => e.id !== event.id);
  const news = rest.map((e) => savedNews(e));
  if (rest.length === now.length) news.push(savedNews(event, clock));
  return news.sort((a, b) => a.at.localeCompare(b.at));
}

// ── Words ──────────────────────────────────────────────────────────────

/** The name of a few releases of the same moment: 'CPI', 'CPI +1'. */
export function newsCode(events) {
  const [first] = [...events].sort(byRank);
  return events.length > 1 ? `${NEWS[first.kind].code} +${events.length - 1}` : NEWS[first.kind].code;
}

/** Its numbers as [{ label, value, previous }]. `out` false: only what was known before it. */
export function newsNumbers({ kind, values, previous }, out = true) {
  const write = (list, i, format) => (Number.isFinite(list[i]) ? format(list[i], list) : null);
  return NEWS[kind].fields
    .map(([label, format], i) => ({ label, value: out ? write(values, i, format) : null, previous: write(previous, i, format) }))
    .filter((x) => x.value || x.previous);
}

/** 25 דק׳, שעה ו-10 דק׳, 3 שעות, יומיים */
export function spanText(ms) {
  const minutes = Math.round(ms / MIN);
  if (minutes < 60) return minutes <= 1 ? 'דקה' : `${minutes} דק׳`;
  const say = (n, one, two, many) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return say(Math.round(hours / 24), 'יום', 'יומיים', 'ימים');
  const rest = minutes % 60;
  return `${say(hours, 'שעה', 'שעתיים', 'שעות')}${rest && hours < 6 ? ` ו-${rest} דק׳` : ''}`;
}

/** Where a release falls in a trade: '12 דק׳ אחרי הכניסה'. */
export function newsPlace(at, { date, exitDate, timeframe, orderType, exitReason }) {
  const entry = Date.parse(date);
  const exit = Date.parse(exitDate);
  if (!Number.isFinite(entry)) return '';
  if (at < entry) return `${spanText(entry - at)} לפני הכניסה`;
  // Of a level that was reached, the simulator knows the candle and not the minute.
  const step = TF_MS[timeframe] || MIN;
  const sameCandle = (time) => at >= time && at < (Math.floor(time / step) + 1) * step;
  if (exitReason && exitReason !== 'manual' && sameCandle(exit)) return 'בנר של היציאה';
  if (at >= exit) return at === exit ? 'ברגע היציאה' : `${spanText(at - exit)} אחרי היציאה`;
  if (orderType && orderType !== 'market' && sameCandle(entry)) return 'בנר של הכניסה';
  return at === entry ? 'ברגע הכניסה' : `${spanText(at - entry)} אחרי הכניסה`;
}
