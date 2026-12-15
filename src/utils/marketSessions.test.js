import { describe, expect, it } from 'vitest';
import { activeJournalSession } from './marketSessions';

// December: Israel is UTC+2.
const utc = (h, m = 0) => new Date(Date.UTC(2026, 11, 14, h, m));

describe('activeJournalSession', () => {
  it('17:25 Israel is the London/NY overlap: London and New York', () => {
    expect(activeJournalSession(utc(15, 25), false)).toEqual({ session: 'London/NY Overlap', keys: ['london', 'newyork'] });
  });

  it('10:00 Israel is London only (Frankfurt is never highlighted)', () => {
    expect(activeJournalSession(utc(8), false)).toEqual({ session: 'London', keys: ['london'] });
  });

  it('20:00 Israel is New York only', () => {
    expect(activeJournalSession(utc(18), false)).toEqual({ session: 'New York', keys: ['newyork'] });
  });

  it('03:00 Israel is Asia: Tokyo and Sydney', () => {
    expect(activeJournalSession(utc(1), false)).toEqual({ session: 'Asia', keys: ['tokyo', 'sydney'] });
  });

  it('highlights nothing on the weekend', () => {
    expect(activeJournalSession(utc(12), true)).toEqual({ session: null, keys: [] });
  });
});
