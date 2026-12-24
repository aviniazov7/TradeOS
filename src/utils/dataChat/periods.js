// Reads the dates in a trader's question ("החודש", "בנובמבר", "30 הימים האחרונים",
// "מ-01/12 עד 15/12") as real dates on their own calendar. A week starts on Sunday.
//
// A period is { kind, from, to, name }: `from` is included and `to` is not. Both are
// null in the period that covers everything.

const MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');
const dayAt = (date, shift = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift);
const daysBetween = (a, b) => Math.round((dayAt(b) - dayAt(a)) / DAY_MS);

/** dd/mm/yyyy, on the trader's own calendar. */
export const dayText = (date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
/** A month with its year: "נובמבר 2026". */
export const monthText = (date) => `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

export const ALL_TIME = { kind: 'all', from: null, to: null, name: 'כל התקופה' };

// The day, week, month, quarter or year a date falls in.
const AROUND = {
  day(date, now) {
    const from = dayAt(date);
    const name = { 0: 'היום', '-1': 'אתמול' }[daysBetween(now, from)];
    return { from, to: dayAt(from, 1), name: name || dayText(from) };
  },
  week(date, now) {
    const from = dayAt(date, -date.getDay());
    const name = { 0: 'השבוע', '-7': 'שבוע שעבר' }[daysBetween(dayAt(now, -now.getDay()), from)];
    return { from, to: dayAt(from, 7), name: name || `השבוע של ${dayText(from)}` };
  },
  month(date, now) {
    const from = new Date(date.getFullYear(), date.getMonth(), 1);
    const shift = (from.getFullYear() - now.getFullYear()) * 12 + from.getMonth() - now.getMonth();
    const name = { 0: 'החודש', '-1': 'חודש שעבר' }[shift];
    return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 1), name: name || monthText(from) };
  },
  quarter(date, now) {
    const quarterOf = (d) => Math.floor(d.getMonth() / 3);
    const from = new Date(date.getFullYear(), quarterOf(date) * 3, 1);
    const shift = (from.getFullYear() - now.getFullYear()) * 4 + quarterOf(from) - quarterOf(now);
    const name = { 0: 'הרבעון', '-1': 'רבעון שעבר' }[shift];
    return {
      from, to: new Date(from.getFullYear(), from.getMonth() + 3, 1),
      name: name || `רבעון ${quarterOf(from) + 1} של ${from.getFullYear()}`,
    };
  },
  year(date, now) {
    const year = date.getFullYear();
    const name = { 0: 'השנה', '-1': 'שנה שעברה' }[year - now.getFullYear()];
    return { from: new Date(year, 0, 1), to: new Date(year + 1, 0, 1), name: name || `שנת ${year}` };
  },
};
const around = (kind, date, now) => ({ kind, ...AROUND[kind](date, now) });

const LAST_NAMES = {
  day: ['היממה', 'היומיים', 'הימים'],
  week: ['השבוע', 'השבועיים', 'השבועות'],
  month: ['החודש', 'החודשיים', 'החודשים'],
  year: ['השנה', 'השנתיים', 'השנים'],
};
const isFemale = (unit, n) => unit === 'year' || (unit === 'day' && n === 1);
const lastName = (unit, n) => `${n > 2 ? `${n} ` : ''}${LAST_NAMES[unit][Math.min(n, 3) - 1]}`;

// The last n whole days, weeks, months or years, with today in them.
function last(unit, n, now) {
  const to = dayAt(now, 1);
  const from = {
    day: () => dayAt(to, -n),
    week: () => dayAt(to, -7 * n),
    month: () => new Date(to.getFullYear(), to.getMonth() - n, to.getDate()),
    year: () => new Date(to.getFullYear() - n, to.getMonth(), to.getDate()),
  }[unit]();
  const female = isFemale(unit, n);
  const ending = n === 1 ? (female ? 'האחרונה' : 'האחרון') : (female ? 'האחרונות' : 'האחרונים');
  return { kind: 'last', unit, n, from, to, name: `${lastName(unit, n)} ${ending}` };
}

/** The last 30 days, for a question about lately that has no date. */
export const lately = (now) => last('day', 30, now);

function range(from, to) {
  return { kind: 'range', from, to, name: `${dayText(from)} - ${dayText(dayAt(to, -1))}` };
}

/** The period of the same length just before this one. Null for the whole time. */
export function previousPeriod(period, now) {
  const { kind, from, to } = period;
  if (!from) return null;
  if (AROUND[kind]) return around(kind, dayAt(from, -1), now);
  if (kind === 'last') return { ...last(period.unit, period.n, dayAt(from, -1)), name: `${lastName(period.unit, period.n)} שלפני כן` };
  const days = daysBetween(from, to);
  return { ...range(dayAt(from, -days), dayAt(from)), name: `${days} הימים שלפני כן` };
}

/** The period of the same kind just after this one: this month, for the last one. */
export function nextPeriod({ kind, to }, now) {
  return AROUND[kind] ? around(kind, to, now) : range(to, dayAt(now, 1));
}

/** Not over yet: a comparison with a whole period has to say so. */
export const isRunning = (period, now) => Boolean(AROUND[period.kind]) && period.kind !== 'day' && period.to > now;

/** When a period was, inside a sentence: "החודש", "בחודש שעבר", "ב-30 הימים האחרונים". */
export function whenText({ kind, name }) {
  if (kind === 'all' || /^(?:היום|אתמול|השבוע|החודש|הרבעון|השנה)$/.test(name)) return kind === 'all' ? '' : name;
  if (kind === 'range') return /^\d+ /.test(name) ? `ב-${name}` : `בתאריכים ${name}`;
  if (/^\d/.test(name)) return `ב-${name}`;
  return `ב${name.replace(/^ה/, '')}`;
}

/** The dates of a period as shown to the trader. A period that is not over ends today. */
export function periodDates(period, now) {
  if (!period.from) return '';
  const end = dayAt(period.to, -1);
  const lastDay = end > now ? dayAt(now) : end;
  return daysBetween(period.from, lastDay) <= 0
    ? dayText(period.from)
    : `${dayText(period.from)} - ${dayText(lastDay)}`;
}

const UNIT_WORDS = { day: 'יום', week: 'שבוע', month: 'חודש', quarter: 'רבעון', year: 'שנה' };

/** What two periods that are compared are called in a sentence about both of them. */
export function comparedNames(period, before) {
  const names = ({ kind, from, name }) => [name, ...(kind === 'month' ? [monthText(from), MONTHS[from.getMonth()]] : [])];
  const unit = UNIT_WORDS[period.kind];
  const female = period.kind === 'year';
  const current = unit && period.name === `ה${unit}`;
  return {
    now: [...names(period), 'התקופה הנוכחית', ...(current ? [`ה${unit} ${female ? 'הנוכחית' : 'הנוכחי'}`, `ה${unit} ${female ? 'הזאת' : 'הזה'}`] : [])],
    past: [
      ...names(before), 'התקופה הקודמת', 'שלפני כן', 'לפני כן',
      ...(unit ? [`${unit} ${female ? 'קודמת' : 'קודם'}`, `ה${unit} ${female ? 'הקודמת' : 'הקודם'}`] : []),
    ],
  };
}

/* ---------- reading the words ---------- */

const NUMBER_WORDS = {
  שני: 2, שתי: 2, שלושה: 3, שלוש: 3, שלושת: 3, ארבעה: 4, ארבע: 4, ארבעת: 4, חמישה: 5, חמש: 5, חמשת: 5,
  שישה: 6, שש: 6, ששת: 6, שבעה: 7, שבע: 7, שבעת: 7, עשרה: 10, עשר: 10, עשרת: 10,
};
const UNITS = {
  יום: 'day', ימים: 'day', שבוע: 'week', שבועות: 'week', חודש: 'month', חודשים: 'month', שנה: 'year', שנים: 'year',
};
const PAIRS = { יומיים: 'day', שבועיים: 'week', חודשיים: 'month', שנתיים: 'year' };
const THIS = { יום: 'day', שבוע: 'week', חודש: 'month', רבעון: 'quarter', שנה: 'year' };
const QUARTERS = { ראשון: 0, שני: 1, שלישי: 2, רביעי: 3 };

const any = (words) => Object.keys(words).join('|');
const DATE = '(?:20\\d{2}-\\d{1,2}-\\d{1,2}|\\d{1,2}[./]\\d{1,2}(?:[./](?:20)?\\d{2})?)(?![\\d./]\\d|\\d)';
const MONTH = [...MONTHS, 'מרס', 'מארס'].join('|');
// The letters Hebrew glues to the start of a word (ו, ש, ה, ב, ל, מ, כ), with "ב-30" too.
const GLUED = '(?<![א-ת\\d./])(?:[ושהבלמכ]{1,3}-?)?';
const END = '(?![א-ת\\d])';
const rule = (body, read) => [new RegExp(`${GLUED}(?:${body})${END}`, 'g'), read];

// "היום הכי טוב שלי" is a day to look for, not today. "החודש הכי הרבה" is this month.
const NOT_BEST = '(?! (?:הכי (?!הרבה|פחות|מעט)|ה(?:טוב|גרוע|רווחי|חזק|חלש|מוצלח|מפסיד)|בשבוע))';
const CURRENT = 'ה?(?:זה|זו|זאת|נוכחי|נוכחית)';

/** The latest such day, month or quarter that is not in the future. */
const notAhead = (make, now) => {
  const date = make(now.getFullYear());
  return date > now ? make(now.getFullYear() - 1) : date;
};

function readDate(text, now, after = null) {
  const parts = text.split(/[-./]/).map(Number);
  let [d, m, y] = parts;
  if (parts[0] > 31) [y, m, d] = parts;
  if (y !== undefined && y < 100) y += 2000;
  const make = (year) => new Date(year, m - 1, d);
  let date = y === undefined ? notAhead(make, now) : make(y);
  // The end of a range follows its start: "מ-20/12 עד 10/01".
  if (y === undefined && after) date = make(after.getFullYear()) < after ? make(after.getFullYear() + 1) : make(after.getFullYear());
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

function readMonth(name, yearText, now) {
  const index = MONTHS.indexOf(name.replace(/^(?:מרס|מארס)$/, 'מרץ'));
  if (yearText) return new Date(yearText.startsWith("'") ? 2000 + Number(yearText.slice(1)) : Number(yearText), index, 1);
  return notAhead((year) => new Date(year, index, 1), now);
}

const RULES = [
  rule(`(${DATE})\\s*(?:-|ועד|עד|לבין|ל)[\\s-]*(${DATE})`, (now, a, b) => {
    const from = readDate(a, now);
    const to = from && readDate(b, now, from);
    return to && to >= from ? range(from, dayAt(to, 1)) : null;
  }),
  rule(`(?:מאז|החל מ|מתאריך|מ)[\\s-]*(?:ה-?)?(${DATE})`, (now, a) => {
    const from = readDate(a, now);
    return from && from <= now ? range(from, dayAt(now, 1)) : null;
  }),
  rule(`(?:מאז|החל מ|מאז תחילת|תחילת)[\\s-]*(${MONTH})(?: (20\\d{2}))?`, (now, name, y) => {
    const from = readMonth(name, y, now);
    return from <= now ? range(from, dayAt(now, 1)) : null;
  }),
  rule(`(${DATE})`, (now, a) => {
    const date = readDate(a, now);
    return date && around('day', date, now);
  }),
  rule('(\\d{1,2})[./](20\\d{2})', (now, m, y) => (m >= 1 && m <= 12 ? around('month', new Date(y, m - 1, 1), now) : null)),
  rule(`(\\d{1,3}|${any(NUMBER_WORDS)}) ה?(ימים|יום|שבועות|חודשים|שנים) ה?אחרונ(?:ים|ות)`, (now, n, unit) => {
    const count = NUMBER_WORDS[n] || Number(n);
    return count ? last(UNITS[unit], count, now) : null;
  }),
  rule(`(${any(PAIRS)}) ה?אחרונ(?:ים|ות)`, (now, pair) => last(PAIRS[pair], 2, now)),
  rule('חצי ה?שנה ה?אחרונה', (now) => last('month', 6, now)),
  rule('רבעון ה?אחרון', (now) => last('month', 3, now)),
  rule('(שבוע|חודש|שנה) ה?אחרו(?:ן|נה)', (now, unit) => last(UNITS[unit], 1, now)),
  rule('(שבוע|חודש|רבעון|שנה) (?:שעברה?|ה?קוד(?:ם|מת))', (now, unit) => {
    const kind = THIS[unit];
    return around(kind, dayAt(around(kind, now, now).from, -1), now);
  }),
  rule('שלשום', (now) => around('day', dayAt(now, -2), now)),
  rule('אתמול', (now) => around('day', dayAt(now, -1), now)),
  // "מתחילת השנה עד היום" is the year so far, and not also today.
  rule('עד (?:היום|עכשיו)', () => 'nothing'),
  rule('תחילת ה(שבוע|חודש|רבעון|שנה)', (now, unit) => around(THIS[unit], now, now)),
  rule(`(שבוע|חודש|רבעון|שנה|יום) ${CURRENT}`, (now, unit) => around(THIS[unit], now, now)),
  rule('רבעון ה?(ראשון|שני|שלישי|רביעי|[1-4])(?:(?: של)? (20\\d{2}))?', (now, q, y) => {
    const index = QUARTERS[q] ?? Number(q) - 1;
    const make = (year) => new Date(year, index * 3, 1);
    return around('quarter', y ? make(Number(y)) : notAhead(make, now), now);
  }),
  rule('q([1-4])(?:[ -]?(20\\d{2}))?', (now, q, y) => {
    const make = (year) => new Date(year, (q - 1) * 3, 1);
    return around('quarter', y ? make(Number(y)) : notAhead(make, now), now);
  }),
  rule(`(${MONTH})(?:,? ?(?:של )?(20\\d{2}|'\\d{2}))?`, (now, name, y) => around('month', readMonth(name, y, now), now)),
  rule('(?:שנת )?(20[0-4]\\d)', (now, y) => around('year', new Date(Number(y), 0, 1), now)),
  rule('לאחרונה|זמן האחרון|תקופה האחרונה', (now) => lately(now)),
  rule('כל הזמנים|מאז ומתמיד|תחילת הדרך|התחלה|כל התקופה|מאז שהתחלתי', () => ALL_TIME),
  // Last, because the words above start with the same letters. The ה belongs to the word here.
  [new RegExp(`(?<![א-ת])[ושלמכ]?ה(שבוע|חודש|רבעון|שנה|יום)${END}${NOT_BEST}`, 'g'), (now, unit) => around(THIS[unit], now, now)],
];

/**
 * The periods a question names, in the order they are written, and the question
 * without them, so that the number in "30 הימים האחרונים" is not read again.
 * @param {string} text a normalized question (see question.js)
 */
export function findPeriods(text, now) {
  const periods = [];
  let rest = text;
  for (const [pattern, read] of RULES) {
    rest = rest.replace(pattern, (match, ...args) => {
      const index = args.find((arg) => typeof arg === 'number');
      const groups = args.slice(0, args.indexOf(index));
      const period = read(now, ...groups);
      if (!period) return match;
      if (period.kind) periods.push({ ...period, index });
      return ' '.repeat(match.length);
    });
  }
  periods.sort((a, b) => a.index - b.index);
  return { periods, rest };
}
