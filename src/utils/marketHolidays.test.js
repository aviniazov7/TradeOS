import { describe, expect, it } from 'vitest';
import { earlyClose, isTradingDay, marketHoliday } from './marketHolidays';

const DAY = 24 * 60 * 60 * 1000;
/** Every weekday of a year with no trading, as 'MM-DD MM-DD'. */
function closedDays(market, year, until = `${year}-12-31`) {
  const out = [];
  for (let ms = Date.UTC(year, 0, 1); ms <= Date.parse(until); ms += DAY) {
    const date = new Date(ms).toISOString().slice(0, 10);
    if (![0, 6].includes(new Date(ms).getUTCDay()) && !isTradingDay(market, date)) out.push(date.slice(5));
  }
  return out.join(' ');
}

// The weekdays that FTSE 100, DAX, S&P 500, Nikkei 225 and ASX 200 really have
// no price for. 09/01/2025 is missing for New York: a day of mourning, once.
const REAL = {
  london: {
    2024: '01-01 03-29 04-01 05-06 05-27 08-26 12-25 12-26',
    2025: '01-01 04-18 04-21 05-05 05-26 08-25 12-25 12-26',
    2026: '01-01 04-03 04-06 05-04 05-25 08-31 12-25',
  },
  frankfurt: {
    2024: '01-01 03-29 04-01 05-01 12-24 12-25 12-26 12-31',
    2025: '01-01 04-18 04-21 05-01 12-24 12-25 12-26 12-31',
    2026: '01-01 04-03 04-06 05-01 12-24 12-25',
  },
  newyork: {
    2024: '01-01 01-15 02-19 03-29 05-27 06-19 07-04 09-02 11-28 12-25',
    2025: '01-01 01-20 02-17 04-18 05-26 06-19 07-04 09-01 11-27 12-25',
    2026: '01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25',
  },
  tokyo: {
    2024: '01-01 01-02 01-03 01-08 02-12 02-23 03-20 04-29 05-03 05-06 07-15 08-12 09-16 09-23 10-14 11-04 12-31',
    2025: '01-01 01-02 01-03 01-13 02-11 02-24 03-20 04-29 05-05 05-06 07-21 08-11 09-15 09-23 10-13 11-03 11-24 12-31',
    2026: '01-01 01-02 01-12 02-11 02-23 03-20 04-29 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23',
  },
  sydney: {
    2024: '01-01 01-26 03-29 04-01 04-25 06-10 12-25 12-26',
    2025: '01-01 01-27 04-18 04-21 04-25 06-09 12-25 12-26',
    2026: '01-01 01-26 04-03 04-06 06-08 12-25',
  },
};

describe('the days an exchange is closed', () => {
  it.each(Object.keys(REAL))('are the real ones, %s', (market) => {
    for (const [year, days] of Object.entries(REAL[market])) {
      // The prices of 2026 end at Christmas.
      expect(`${year}: ${closedDays(market, Number(year), year === '2026' ? '2026-12-25' : undefined)}`).toBe(`${year}: ${days}`);
    }
  });

  it('knows what comes after this Christmas', () => {
    // 26/12/2026 is a Saturday: London and Sydney make up for it on Monday.
    expect(['london', 'sydney', 'frankfurt', 'newyork', 'tokyo'].map((market) => marketHoliday(market, '2026-12-28'))).toEqual(['בוקסינג דיי', 'בוקסינג דיי', null, null, null]);
    expect(['frankfurt', 'tokyo', 'newyork', 'london'].map((market) => isTradingDay(market, '2026-12-31'))).toEqual([false, false, true, true]);
    // Christmas 2027 is a Saturday, and Independence Day is a Sunday.
    expect(closedDays('newyork', 2027)).toBe('01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24');
    expect(closedDays('london', 2027)).toBe('01-01 03-26 03-29 05-03 05-31 08-30 12-27 12-28');
  });

  it('makes up for a weekend the way each exchange does', () => {
    // New Year on a Saturday: New York trades the Friday before, and London rests on Monday.
    expect(isTradingDay('newyork', '2021-12-31')).toBe(true);
    expect(isTradingDay('newyork', '2022-01-03')).toBe(true);
    expect(marketHoliday('london', '2022-01-03')).toBe('שנה חדשה');
    // Christmas on a Sunday.
    expect(marketHoliday('newyork', '2022-12-26')).toBe('כריסמס');
    expect([marketHoliday('london', '2022-12-26'), marketHoliday('london', '2022-12-27')]).toEqual(['בוקסינג דיי', 'כריסמס']);
  });

  it('has a name for every holiday, and none for a weekend', () => {
    expect(marketHoliday('newyork', '2026-12-25')).toBe('כריסמס');
    expect(marketHoliday('newyork', '2026-11-26')).toBe('חג ההודיה');
    expect(marketHoliday('newyork', '2026-12-26')).toBeNull();
    expect(isTradingDay('newyork', '2026-12-26')).toBe(false);
    expect(marketHoliday('tokyo', '2026-12-25')).toBeNull();
  });
});

describe('the days an exchange closes early', () => {
  const short = (market, year) => {
    const out = [];
    for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 0, 1); ms += DAY) {
      const date = new Date(ms).toISOString().slice(0, 10);
      const at = earlyClose(market, date);
      if (at !== null) out.push(`${date.slice(5)} ${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`);
    }
    return out.join(', ');
  };

  it('are the real ones', () => {
    expect(short('newyork', 2025)).toBe('07-03 13:00, 11-28 13:00, 12-24 13:00');
    expect(short('newyork', 2026)).toBe('11-27 13:00, 12-24 13:00');
    expect(short('london', 2026)).toBe('12-24 12:30, 12-31 12:30');
    expect(short('sydney', 2026)).toBe('12-24 14:10, 12-31 14:10');
    expect(short('frankfurt', 2025)).toBe('12-30 14:00');
    expect(short('tokyo', 2026)).toBe('');
  });

  it('move when the eve is on a weekend', () => {
    // 24/12/2022 was a Saturday.
    expect(short('london', 2022)).toBe('12-23 12:30, 12-30 12:30');
    // In New York the day before a holiday that is moved is a whole day.
    expect(short('newyork', 2027)).toBe('11-26 13:00');
  });
});
