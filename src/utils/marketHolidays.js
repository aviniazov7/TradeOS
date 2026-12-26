// The days the exchanges of London, Frankfurt, New York, Tokyo and Sydney are
// closed, and the ones they close early. By the rules of each exchange and not
// from a list, so next year is known too. A day that was closed once, like the
// funeral of a queen, is not here.
//
// A date is the date where the exchange is, as 'YYYY-MM-DD'.

const DAY_MS = 24 * 60 * 60 * 1000;
const [SUN, MON, THU, SAT] = [0, 1, 4, 6];

const day = (year, month, date) => Date.UTC(year, month - 1, date);
const weekday = (ms) => new Date(ms).getUTCDay();
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const isWeekend = (ms) => weekday(ms) === SUN || weekday(ms) === SAT;

/** The nth Monday (or any other day) of a month. */
const nth = (n, wanted, year, month) => {
  const first = day(year, month, 1);
  return first + (((wanted - weekday(first) + 7) % 7) + (n - 1) * 7) * DAY_MS;
};
const lastMonday = (year, month) => {
  const last = day(year, month + 1, 0);
  return last - ((weekday(last) - MON + 7) % 7) * DAY_MS;
};

/** Easter Sunday of the western churches. */
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return day(year, Math.floor(n / 31), (n % 31) + 1);
}
const goodFriday = (year) => easter(year) - 2 * DAY_MS;
const easterMonday = (year) => easter(year) + DAY_MS;

// A holiday on a weekend is made up for on another day, or it is not.
const nextMonday = (ms) => (weekday(ms) === SAT ? ms + 2 * DAY_MS : weekday(ms) === SUN ? ms + DAY_MS : ms);
const nearestWeekday = (ms) => (weekday(ms) === SAT ? ms - DAY_MS : weekday(ms) === SUN ? ms + DAY_MS : ms);

const NEW_YEAR = 'שנה חדשה';
const CHRISTMAS = 'כריסמס';
const GOOD_FRIDAY = 'יום שישי הטוב';
const EASTER = 'פסחא';
const BOXING = 'בוקסינג דיי';

/** Christmas and the day after it, in countries that make up for both of them. */
function christmasAndBoxing(year) {
  const christmas = day(year, 12, 25);
  const boxing = day(year, 12, 26);
  // Sunday the 25th: the 26th stays the second day, and the 27th makes up for the first.
  if (weekday(christmas) === SUN) return [[christmas + 2 * DAY_MS, CHRISTMAS], [boxing, BOXING]];
  if (weekday(christmas) === SAT) return [[christmas + 2 * DAY_MS, CHRISTMAS], [boxing + 2 * DAY_MS, BOXING]];
  return [[christmas, CHRISTMAS], [nextMonday(boxing), BOXING]];
}

function newYork(year) {
  const newYear = day(year, 1, 1);
  return [
    // On a Saturday it is not made up for: that Friday is still last year.
    ...(weekday(newYear) === SAT ? [] : [[nextMonday(newYear), NEW_YEAR]]),
    [nth(3, MON, year, 1), 'יום מרטין לותר קינג'],
    [nth(3, MON, year, 2), 'יום הנשיאים'],
    [goodFriday(year), GOOD_FRIDAY],
    [lastMonday(year, 5), 'יום הזיכרון'],
    ...(year >= 2022 ? [[nearestWeekday(day(year, 6, 19)), 'ג׳ונטינת׳']] : []),
    [nearestWeekday(day(year, 7, 4)), 'יום העצמאות'],
    [nth(1, MON, year, 9), 'יום העבודה'],
    [nth(4, THU, year, 11), 'חג ההודיה'],
    [nearestWeekday(day(year, 12, 25)), CHRISTMAS],
  ];
}

const london = (year) => [
  [nextMonday(day(year, 1, 1)), NEW_YEAR],
  [goodFriday(year), GOOD_FRIDAY],
  [easterMonday(year), EASTER],
  [nth(1, MON, year, 5), 'יום חופשה'],
  [lastMonday(year, 5), 'יום חופשה'],
  [lastMonday(year, 8), 'יום חופשה'],
  ...christmasAndBoxing(year),
];

const frankfurt = (year) => [
  [day(year, 1, 1), NEW_YEAR],
  [goodFriday(year), GOOD_FRIDAY],
  [easterMonday(year), EASTER],
  [day(year, 5, 1), 'אחד במאי'],
  [day(year, 12, 24), 'ערב כריסמס'],
  [day(year, 12, 25), CHRISTMAS],
  [day(year, 12, 26), CHRISTMAS],
  [day(year, 12, 31), 'ערב השנה החדשה'],
];

const sydney = (year) => [
  [nextMonday(day(year, 1, 1)), NEW_YEAR],
  [nextMonday(day(year, 1, 26)), 'יום אוסטרליה'],
  [goodFriday(year), GOOD_FRIDAY],
  [easterMonday(year), EASTER],
  [day(year, 4, 25), 'יום אנזק'],
  [nth(2, MON, year, 6), 'יום הולדת המלך'],
  ...christmasAndBoxing(year),
];

function tokyo(year) {
  // The equinoxes, as the observatory of Japan sets them. Right until 2099.
  const equinox = (base) => Math.floor(base + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
  const JAPAN = 'חג ביפן';
  const national = [
    day(year, 1, 1), nth(2, MON, year, 1), day(year, 2, 11), day(year, 2, 23), day(year, 3, equinox(20.8431)), day(year, 4, 29), day(year, 5, 3), day(year, 5, 4), day(year, 5, 5),
    nth(3, MON, year, 7), day(year, 8, 11), nth(3, MON, year, 9), day(year, 9, equinox(23.2488)), nth(2, MON, year, 10), day(year, 11, 3), day(year, 11, 23),
  ];
  const off = new Set(national);
  for (const ms of national) {
    // A Sunday is made up for on the first day after it that is not a holiday itself.
    if (weekday(ms) === SUN) {
      let next = ms + DAY_MS;
      while (off.has(next)) next += DAY_MS;
      off.add(next);
    }
    // A single day between two holidays is one too.
    if (off.has(ms + 2 * DAY_MS)) off.add(ms + DAY_MS);
  }
  return [
    ...[...off].map((ms) => [ms, JAPAN]),
    [day(year, 1, 1), NEW_YEAR],
    [day(year, 1, 2), NEW_YEAR],
    [day(year, 1, 3), NEW_YEAR],
    [day(year, 12, 31), 'ערב השנה החדשה'],
  ];
}

const RULES = { newyork: newYork, london, frankfurt, sydney, tokyo };
const years = new Map(); // 'london:2026' → Map(date → name)

function holidays(market, year) {
  const id = `${market}:${year}`;
  if (!years.has(id)) years.set(id, new Map(RULES[market](year).map(([ms, name]) => [keyOf(ms), name])));
  return years.get(id);
}

/** Why an exchange is closed on a date, in Hebrew, or null. A weekend is not a holiday. */
export const marketHoliday = (market, date) => holidays(market, Number(date.slice(0, 4))).get(date) ?? null;

/** Whether an exchange trades on a date. */
export const isTradingDay = (market, date) => !isWeekend(Date.parse(date)) && !marketHoliday(market, date);

/** The last trading day before a date. */
function tradingDayBefore(market, ms) {
  let at = ms - DAY_MS;
  while (!isTradingDay(market, keyOf(at))) at -= DAY_MS;
  return keyOf(at);
}

const NOON = 12 * 60;

/** When an exchange closes on a short day, in minutes after midnight there. Null on any other day. */
export function earlyClose(market, date) {
  if (!isTradingDay(market, date)) return null;
  const year = Number(date.slice(0, 4));
  const before = (month, dayOfMonth) => tradingDayBefore(market, day(year, month, dayOfMonth)) === date;
  const lastOfYear = tradingDayBefore(market, day(year + 1, 1, 1)) === date;
  if (market === 'newyork') {
    const afterThanksgiving = keyOf(nth(4, THU, year, 11) + DAY_MS) === date;
    // The eve of a holiday that has a day of its own. When it falls on a weekend, its eve is the day off.
    const eve = (month, dayOfMonth) => !isWeekend(day(year, month, dayOfMonth)) && keyOf(day(year, month, dayOfMonth) - DAY_MS) === date;
    return afterThanksgiving || eve(7, 4) || eve(12, 25) ? NOON + 60 : null;
  }
  if (market === 'london') return before(12, 25) || lastOfYear ? NOON + 30 : null;
  if (market === 'sydney') return before(12, 25) || lastOfYear ? 14 * 60 + 10 : null;
  if (market === 'frankfurt') return lastOfYear ? 14 * 60 : null;
  return null;
}
