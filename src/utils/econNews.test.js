import { describe, expect, it } from 'vitest';
import table from '../data/econNews.json';
import {
  MAX_TRADE_NEWS, NEWS, NEWS_NAMES, fittingNews, isKnown, isOut, localDay, mainNews, newsBetween, newsCode, newsCovered, newsCurrencies,
  newsDuring, newsFits, newsFor, newsNumbers, newsOfDay, newsOnTimeframe, newsPlace, readNewsTable, readTradeNews, savedNews, spanText, toggledNews,
} from './econNews';

const utc = (text) => Date.parse(`${text}Z`);
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const news = readNewsTable({
  updated: '2026-12-22',
  from: { USD: '2010-05-01', other: '2024-01-01' },
  events: {
    cpi: [['2026-11-10T13:30Z', 0.2, 3.8, 0.2, 3], ['2026-12-10T13:30Z', -0.1, 3.7, 0.2, 2.9]],
    claims: [['2026-12-10T13:30Z', 193], ['2026-12-17T13:30Z', 181], ['2026-12-24T13:30Z']],
    fomc: [['2020-01-29T19:00Z', 1.5, 1.75], ['2026-12-09T19:00Z', 4, 4.25]],
    fomcExtra: [['2020-03-03T15:00Z', 1, 1.25]],
    gdp: [['2026-10-29T12:30Z', 2.1]],
    gdp2: [['2026-11-25T13:30Z', 2.3]],
    gdp3: [['2026-12-23T13:30Z']],
    ecb: [['2026-12-17T13:15Z', 2.75]],
    boj: [['2026-12-18T03:00Z', 1.5]],
  },
});
const find = (kind, day) => news.list.find((e) => e.kind === kind && e.id.includes(day));
const kinds = (list) => list.map((e) => e.kind);

describe('the table that ships with the app', () => {
  // What each number of a row may be. A typing mistake falls outside of it.
  const LIMITS = {
    fomc: [0, 8], fomcExtra: [0, 8], ecb: [-1, 6], boe: [0, 7], boj: [-1, 4], snb: [-1, 4], boc: [0, 7], rba: [0, 7], rbnz: [0, 8],
    cpi: [-3, 12], ppi: [-3, 20], pce: [-2, 10], retail: [-20, 20], durable: [-30, 40], gdp: [-40, 40], gdp2: [-40, 40], gdp3: [-40, 40],
    nfp: [-25000, 8000], jolts: [1500, 13000], claims: [150, 7000], housing: [300, 3000], homes: [150, 1300],
  };

  it('knows every kind in it, and lists each release once and in order', () => {
    expect(Object.keys(table.events).sort()).toEqual([...NEWS_NAMES].sort());
    for (const rows of Object.values(table.events)) {
      const times = rows.map(([at]) => at);
      expect(times.every((at) => /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(at) && Number.isFinite(Date.parse(at)))).toBe(true);
      expect(times).toEqual([...new Set(times)].sort());
    }
  });

  it('has numbers that make sense, and none for a release that is still ahead', () => {
    const until = Date.parse(table.updated) + DAY;
    for (const [kind, rows] of Object.entries(table.events)) {
      const { fields } = NEWS[kind];
      const most = kind.startsWith('fomc') ? 2 : fields.length;
      const [low, high] = LIMITS[kind] || [0, 0];
      for (const [at, ...values] of rows) {
        const wrong = `${kind} ${at} ${values}`;
        expect(values.length, wrong).toBeLessThanOrEqual(most);
        for (const v of values) expect(v === null || (v >= low && v <= high), wrong).toBe(true);
        if (Date.parse(at) >= until) expect(values, wrong).toEqual([]);
      }
    }
  });

  it('starts where it says it does', () => {
    const { list, from } = readNewsTable(table);
    const US = ['fomc', 'nfp', 'cpi', 'pce', 'ppi', 'retail', 'jolts', 'claims', 'durable', 'housing', 'homes'];
    for (const kind of US) expect(list.find((e) => e.kind === kind).at - from.USD, kind).toBeLessThan(45 * DAY);
    for (const kind of ['ecb', 'boe', 'boj', 'snb', 'boc', 'rba', 'rbnz']) expect(list.find((e) => e.kind === kind).at - from.other, kind).toBeLessThan(95 * DAY);
  });

  it('remembers days that a trader remembers', () => {
    const { list } = readNewsTable(table);
    const at = (kind, time) => list.find((e) => e.kind === kind && e.at === utc(time));
    // 13/10/2022: core inflation at a forty year high. 05/02/2021: 49 thousand jobs. 18/09/2024: half a percent less.
    expect(newsNumbers(at('cpi', '2022-10-13T12:30'))).toEqual([
      { label: 'חודשי', value: '0.4%', previous: '0.1%' }, { label: 'שנתי', value: '8.2%', previous: '8.3%' },
      { label: 'ליבה, חודשי', value: '0.6%', previous: '0.6%' }, { label: 'ליבה, שנתי', value: '6.6%', previous: '6.3%' },
    ]);
    expect(newsNumbers(at('nfp', '2021-02-05T13:30'))[0]).toEqual({ label: 'משרות חדשות', value: '49K', previous: '-140K' });
    expect(newsNumbers(at('fomc', '2024-09-18T18:00'))).toEqual([{ label: 'ריבית', value: '4.75%-5%', previous: '5.25%-5.5%' }]);
  });
});

describe('what came before a release', () => {
  it('is the release before it, also when that one goes by another name', () => {
    expect(find('cpi', '2026-12').previous).toEqual([0.2, 3.8, 0.2, 3]);
    expect(find('fomcExtra', '2020-03').previous).toEqual([1.5, 1.75]);
    expect(find('gdp3', '2026-12').previous).toEqual([2.3]);
    expect(find('cpi', '2026-11').previous).toEqual([]);
  });

  it('is empty after a release with no result, not an older number', () => {
    const { list } = readNewsTable({ updated: '2026-12-22', from: news.from, events: { claims: [['2026-12-03T13:30Z', 200], ['2026-12-10T13:30Z'], ['2026-12-17T13:30Z', 190]] } });
    expect(list.map((e) => e.previous)).toEqual([[], [200], []]);
  });
});

describe('the news of a symbol', () => {
  it('are of its own currencies', () => {
    expect(newsCurrencies('XAUUSD')).toEqual(['USD']);
    expect(newsCurrencies('BTCUSDT')).toEqual(['USD']);
    expect(newsCurrencies('NAS100')).toEqual(['USD']);
    expect(newsCurrencies('AAPL')).toEqual(['USD']);
    expect(newsCurrencies('eur/jpy')).toEqual(['EUR', 'JPY']);
    expect(newsCurrencies('GER40')).toEqual(['EUR', 'USD']); // it can be typed in the manual form
    expect(newsCurrencies('')).toEqual(['USD']);
    expect(kinds(newsFor(news, 'EURJPY'))).toEqual(['ecb', 'boj']);
    expect(kinds(newsFor(news, 'XAUUSD'))).not.toContain('ecb');
  });

  it('can be only the strong ones', () => {
    expect(kinds(newsFor(news, 'XAUUSD', false))).toEqual(['fomc', 'fomcExtra', 'gdp', 'cpi', 'fomc', 'cpi']);
  });

  it('thin out on higher timeframes', () => {
    const list = newsFor(news, 'XAUUSD');
    expect(newsOnTimeframe(list, '1H')).toHaveLength(list.length);
    expect(kinds(newsOnTimeframe(list, '2H'))).not.toContain('claims');
    expect(kinds(newsOnTimeframe(list, '4H'))).toContain('gdp');
    expect(new Set(kinds(newsOnTimeframe(list, '1D')))).toEqual(new Set(['fomc', 'fomcExtra', 'cpi']));
    expect(newsOnTimeframe(list, '1W')).toEqual([]);
  });
});

describe('nothing is told before its time', () => {
  it('a result is out only after its minute', () => {
    const cpi = find('cpi', '2026-12');
    expect(isOut(cpi, cpi.at - 1)).toBe(false);
    expect(isOut(cpi, cpi.at)).toBe(false);
    expect(isOut(cpi, cpi.at + MIN)).toBe(true);
    expect(newsNumbers(cpi, false).every((x) => x.value === null)).toBe(true);
    expect(newsNumbers(cpi, false)[0]).toEqual({ label: 'חודשי', value: null, previous: '0.2%' });
  });

  it('a decision that was not on the calendar stays a secret until it happens', () => {
    const cut = find('fomcExtra', '2020-03');
    expect(isKnown(cut, cut.at - HOUR)).toBe(false);
    expect(isKnown(cut, cut.at + MIN)).toBe(true);
    expect(isKnown(find('cpi', '2026-12'), 0)).toBe(true);
    expect(newsOfDay(news.list, cut.at - HOUR)).toEqual([]);
    expect(kinds(newsOfDay(news.list, cut.at + HOUR))).toEqual(['fomcExtra']);
  });

  it('a result that was still ahead is not saved with a trade', () => {
    const cpi = find('cpi', '2026-12');
    expect(savedNews(cpi, cpi.at - HOUR)).toEqual({ kind: 'cpi', at: '2026-12-10T13:30:00.000Z', values: [], previous: [0.2, 3.8, 0.2, 3] });
    expect(savedNews(cpi, cpi.at + HOUR).values).toEqual([-0.1, 3.7, 0.2, 2.9]);
  });
});

describe('days', () => {
  it('follow the clock of the user, like the times on the chart', () => {
    const noon = new Date(2026, 11, 10, 12).getTime();
    const { from, to } = localDay(noon);
    expect([new Date(from).getHours(), new Date(from).getDate(), new Date(to).getDate()]).toEqual([0, 10, 11]);
    expect(localDay(from).from).toBe(from);
    expect(localDay(to).from).toBe(to);
  });

  it('are known to be empty only where the table is complete', () => {
    const at = (text) => new Date(`${text}T12:00:00`).getTime();
    expect(newsCovered(news, 'XAUUSD', at('2026-12-21'))).toBe(true);
    expect(newsCovered(news, 'XAUUSD', at('2015-06-01'))).toBe(true);
    expect(newsCovered(news, 'EURUSD', at('2015-06-01'))).toBe(false);
    expect(newsCovered(news, 'EURUSD', at('2025-06-02'))).toBe(true);
    expect(newsCovered(news, 'XAUUSD', at('2009-06-01'))).toBe(false);
    expect(newsCovered(news, 'XAUUSD', at('2027-02-01'))).toBe(false);
  });

  it('are found by their edges', () => {
    const { at } = find('cpi', '2026-12');
    expect(kinds(newsBetween(news.list, at, at + 1))).toEqual(['cpi', 'claims']);
    expect(newsBetween(news.list, at - 1, at)).toEqual([]);
  });
});

describe('the news of a trade', () => {
  const usd = newsFor(news, 'XAUUSD');

  it('are those that came while it was open, or in the hour before it', () => {
    const { at } = find('cpi', '2026-12');
    const during = (from, to) => kinds(newsDuring(usd, { from: at + from, to: at + to }));
    expect(during(-10 * MIN, 30 * MIN)).toEqual(['cpi', 'claims']);
    expect(during(30 * MIN, 90 * MIN)).toEqual(['cpi', 'claims']);
    expect(during(61 * MIN, 90 * MIN)).toEqual([]);
    expect(during(-2 * HOUR, 0)).toEqual([]); // out at the minute of the release
  });

  it('are only the strong ones when it took days', () => {
    const { at } = find('cpi', '2026-12');
    expect(kinds(newsDuring(usd, { from: at - 2 * DAY, to: at + DAY }))).toEqual(['fomc', 'cpi']);
  });

  it('can be added by hand from the days it was open', () => {
    const cpi = find('cpi', '2026-12');
    const midnight = localDay(cpi.at).from;
    const fits = (from, to) => newsFits(cpi, { date: new Date(from).toISOString(), exitDate: to && new Date(to).toISOString() });
    expect(fits(midnight + MIN, midnight + 2 * MIN)).toBe(true);
    expect(fits(midnight + MIN)).toBe(true); // the manual form does not ask when it was closed
    expect(fits(midnight - 3 * DAY, midnight - MIN)).toBe(false);
    expect(fits(midnight - 3 * DAY, midnight + MIN)).toBe(true);
    // It was moved to a later day than the exit it had: only its new day counts.
    expect(fits(midnight + MIN, midnight - 3 * DAY)).toBe(true);
    // Right after midnight, the last hour of the day before counts too.
    expect(fits(localDay(cpi.at).to + MIN)).toBe(true);
    expect(fits(localDay(cpi.at).to + 61 * MIN)).toBe(false);
    expect(newsFits(cpi, { date: '' })).toBe(false);
  });

  it('are limited to the most important ones', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ kind: i % 2 ? 'claims' : 'cpi', at: i }));
    const kept = mainNews(many);
    expect(kept).toHaveLength(MAX_TRADE_NEWS);
    expect(kept.filter((e) => e.kind === 'cpi')).toHaveLength(10);
    expect(kept.map((e) => e.at)).toEqual(kept.map((e) => e.at).sort((a, b) => a - b));
  });

  it('come back from the account the way they were saved', () => {
    const [cpi, claims] = [find('cpi', '2026-12'), find('claims', '2026-12-17')];
    const saved = JSON.parse(JSON.stringify({ news: [claims, cpi].map((e) => savedNews(e)) }));
    expect(readTradeNews(saved)).toEqual([cpi, claims]);
  });

  it('are added and taken off one at a time, in order, and the rest stay as they were saved', () => {
    const [cpi, claims] = [find('cpi', '2026-12'), find('claims', '2026-12-10')];
    const old = { kind: 'claims', at: '2026-12-17T13:30:00.000Z', values: [], previous: [193] }; // its result was still ahead
    const trade = { news: [old] };
    const both = toggledNews(trade, cpi, cpi.at + MIN);
    expect(both).toEqual([savedNews(cpi), old]);
    expect(toggledNews({ news: both }, cpi)).toEqual([old]);
    expect(toggledNews({ news: both }, claims, claims.at)).toEqual([both[0], { ...savedNews(claims), values: [] }, old].sort((a, b) => a.at.localeCompare(b.at)));
    expect(toggledNews({}, claims)).toEqual([savedNews(claims)]);
  });

  it('of a day that the trade was moved away from are left behind', () => {
    const news = [savedNews(find('cpi', '2026-12')), savedNews(find('claims', '2026-12-17'))];
    const kept = (date) => kinds(fittingNews({ date, news }));
    expect(kept('2026-12-10T14:00:00Z')).toEqual(['cpi']);
    expect(kept('2026-12-17T14:00:00Z')).toEqual(['claims']);
    expect(kept('2026-12-14T14:00:00Z')).toEqual([]);
    expect(kept('')).toEqual([]);
  });

  it('drops what it cannot show', () => {
    expect(readTradeNews({})).toEqual([]);
    expect(readTradeNews(null)).toEqual([]);
    expect(readTradeNews({ news: 'cpi' })).toEqual([]);
    expect(readTradeNews({ news: [null, { kind: 'moon', at: '2026-12-10T13:30Z' }, { kind: 'toString', at: '2026-12-10T13:30Z' }, { kind: 'cpi', at: 'soon' }] })).toEqual([]);
    expect(readTradeNews({ news: [{ kind: 'cpi', at: '2026-12-10T13:30Z', values: ['0.1', 3.7, null], previous: 5 }] })).toEqual([
      { id: 'cpi@2026-12-10T13:30Z', kind: 'cpi', at: utc('2026-12-10T13:30'), values: [null, 3.7, null], previous: [] },
    ]);
  });
});

describe('words', () => {
  it('the most important release gives its name to the rest', () => {
    const { at } = find('cpi', '2026-12');
    const both = newsBetween(news.list, at, at + 1);
    expect(newsCode(both)).toBe('CPI +1');
    expect(newsCode([...both].reverse())).toBe('CPI +1');
    expect(newsCode([find('claims', '2026-12-17')])).toBe('Claims');
  });

  it('numbers look the way they are published', () => {
    const show = (kind, values, previous = []) => newsNumbers({ kind, values, previous }).map((x) => x.value);
    expect(show('cpi', [0, 3, 0.2, 2.9])).toEqual(['0.0%', '3.0%', '0.2%', '2.9%']);
    expect(show('fomc', [3.75, 4])).toEqual(['3.75%-4%']);
    expect(show('fomc', [0, 0.25])).toEqual(['0%-0.25%']);
    expect(show('ecb', [2.75])).toEqual(['2.75%']);
    expect(show('nfp', [-92, 4.4, 0.2])).toEqual(['-92K', '4.4%', '0.2%']);
    expect(show('nfp', [-20500, 14.7, 4.7])[0]).toBe('-20.50M');
    expect(show('jolts', [7739])).toEqual(['7.74M']);
    expect(show('minutes', [])).toEqual([]);
    // A number that was not found is left out. One with only the time before stays.
    expect(newsNumbers({ kind: 'cpi', values: [0.1, null], previous: [null, 3.1] })).toEqual([
      { label: 'חודשי', value: '0.1%', previous: null }, { label: 'שנתי', value: null, previous: '3.1%' },
    ]);
  });

  it('time is said the way people say it', () => {
    expect([0, 1, 12, 59.4].map((m) => spanText(m * MIN))).toEqual(['דקה', 'דקה', '12 דק׳', '59 דק׳']);
    expect([1, 2, 3, 7.5, 24, 49, 100].map((h) => spanText(h * HOUR))).toEqual(['שעה', 'שעתיים', '3 שעות', '7 שעות', 'יום', 'יומיים', '4 ימים']);
    expect(spanText(70 * MIN)).toBe('שעה ו-10 דק׳');
  });

  it('says where a release falls in a trade', () => {
    const trade = { date: '2026-12-10T13:18:00Z', exitDate: '2026-12-10T14:00:00Z' };
    const place = (text, t = trade) => newsPlace(utc(`2026-12-10T${text}`), t);
    expect(place('13:30')).toBe('12 דק׳ אחרי הכניסה');
    expect(place('13:00')).toBe('18 דק׳ לפני הכניסה');
    expect(place('13:18')).toBe('ברגע הכניסה');
    expect(place('14:00')).toBe('ברגע היציאה');
    expect(place('15:00')).toBe('שעה אחרי היציאה');
    expect(place('15:00', { date: trade.date })).toBe('שעה ו-42 דק׳ אחרי הכניסה');
    expect(place('15:00', {})).toBe('');
  });

  it('does not say a minute it cannot know: a level is reached somewhere in its candle', () => {
    const trade = { date: '2026-12-10T13:30:00Z', exitDate: '2026-12-10T14:30:00Z', timeframe: '5m', orderType: 'stop', exitReason: 'stop' };
    const place = (text, more) => newsPlace(utc(`2026-12-10T${text}`), { ...trade, ...more });
    expect(place('13:30')).toBe('בנר של הכניסה');
    expect(place('14:32')).toBe('בנר של היציאה');
    expect(place('14:35')).toBe('5 דק׳ אחרי היציאה');
    // Pressed by the user, at that very minute.
    expect(place('13:30', { orderType: 'market' })).toBe('ברגע הכניסה');
    expect(place('14:30', { exitReason: 'manual' })).toBe('ברגע היציאה');
    // In and out in one candle: what happened last says it.
    expect(place('13:30', { exitDate: trade.date })).toBe('בנר של היציאה');
  });
});
