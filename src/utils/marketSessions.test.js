import { describe, expect, it } from 'vitest';
import { MARKETS, activeSession, marketState, sessionNow } from './marketSessions';

const utc = (text) => Date.parse(`${text}Z`);
const at = (ms) => new Date(ms).toISOString().slice(0, 16);
const open = (text) => Object.keys(MARKETS).filter((market) => marketState(market, utc(text)).open);
const session = (text) => activeSession((market) => marketState(market, utc(text)).open).session;

describe('which markets are open now', () => {
  it('none on Christmas, on a Friday afternoon', () => {
    expect(open('2026-12-25T12:22')).toEqual([]);
    expect(Object.fromEntries(Object.keys(MARKETS).map((market) => [market, marketState(market, utc('2026-12-25T12:22')).reason]))).toEqual({
      sydney: 'כריסמס', tokyo: null, frankfurt: 'כריסמס', london: 'כריסמס', newyork: 'כריסמס',
    });
    // Tokyo does trade on Christmas.
    expect(open('2026-12-25T01:00')).toEqual(['tokyo']);
  });

  it('opens again on the next trading day of each', () => {
    const from = (market, text) => at(marketState(market, utc(text)).from);
    expect(from('newyork', '2026-12-25T12:22')).toBe('2026-12-28T13:00');
    expect(from('tokyo', '2026-12-25T12:22')).toBe('2026-12-28T00:00');
    // Monday is a holiday in London and in Sydney.
    expect(from('london', '2026-12-25T12:22')).toBe('2026-12-29T08:00');
    expect(from('sydney', '2026-12-25T12:22')).toBe('2026-12-28T22:00');
    expect(marketState('london', utc('2026-12-26T12:00')).reason).toBe('סופ״ש');
  });

  it('keeps the hours of a winter day', () => {
    expect(open('2026-12-14T12:22')).toEqual(['frankfurt', 'london']);
    expect(open('2026-12-14T15:25')).toEqual(['frankfurt', 'london', 'newyork']);
    expect(open('2026-12-14T21:59')).toEqual(['newyork']);
    expect(open('2026-12-15T01:00')).toEqual(['sydney', 'tokyo']);
    // The week begins in Sydney.
    expect(open('2026-12-13T21:59')).toEqual([]);
    expect(open('2026-12-13T22:00')).toEqual(['sydney']);
  });

  it('follows the clock of each place in summer', () => {
    const hours = (market, text) => { const s = marketState(market, utc(text)); return `${at(s.from).slice(11)}-${at(s.until).slice(11)}`; };
    expect([hours('london', '2026-12-14T12:00'), hours('london', '2026-07-14T12:00')]).toEqual(['08:00-17:00', '07:00-16:00']);
    expect([hours('newyork', '2026-12-14T14:00'), hours('newyork', '2026-07-14T14:00')]).toEqual(['13:00-22:00', '12:00-21:00']);
    // Between the two changes of March, New York is an hour closer to London.
    expect(hours('newyork', '2026-03-11T14:00')).toBe('12:00-21:00');
    expect([hours('tokyo', '2026-12-14T01:00'), hours('tokyo', '2026-07-14T01:00')]).toEqual(['00:00-09:00', '00:00-09:00']);
  });

  it('closes early on Christmas Eve', () => {
    const london = marketState('london', utc('2026-12-24T12:00'));
    expect({ ...london, from: at(london.from), until: at(london.until) }).toEqual({ open: true, from: '2026-12-24T08:00', until: '2026-12-24T12:30', short: true, reason: null });
    expect(open('2026-12-24T12:31')).toEqual([]);
    expect(at(marketState('newyork', utc('2026-12-24T14:00')).until)).toBe('2026-12-24T18:00');
  });
});

describe('the live session', () => {
  it('is of the markets that are really open', () => {
    expect(session('2026-12-14T15:25')).toBe('London/NY Overlap');
    // 14:22 in Israel. New York opens at 15:00.
    expect(session('2026-12-14T12:22')).toBe('London');
    expect(session('2026-12-14T18:00')).toBe('New York');
    expect(session('2026-12-15T01:00')).toBe('Asia');
    expect(session('2026-12-25T12:22')).toBeNull();
    // Christmas in Sydney, and a working day in Tokyo.
    expect(activeSession((market) => marketState(market, utc('2026-12-25T01:00')).open)).toEqual({ session: 'Asia', markets: ['tokyo'] });
  });

  it('is Frankfurt only when London is on holiday', () => {
    expect(session('2026-12-28T09:00')).toBe('Frankfurt');
    expect(activeSession((market) => ['frankfurt', 'london'].includes(market))).toEqual({ session: 'London', markets: ['london'] });
  });
});

describe('the trading hours in one line', () => {
  const line = (iso) => { const { open, session, at: ms, reason } = sessionNow(Date.parse(iso)); return [open, session, at(ms), reason]; };

  it('names the live session and when it ends', () => {
    // A Thursday in winter. Israel is two hours ahead of these times.
    expect(line('2027-01-07T03:10:00Z')).toEqual([true, 'Asia', '2027-01-07T09:00', null]);
    expect(line('2027-01-07T10:00:00Z')).toEqual([true, 'London', '2027-01-07T17:00', null]);
    // The overlap ends when London closes, and New York goes on alone.
    expect(line('2027-01-07T14:10:00Z')).toEqual([true, 'London/NY Overlap', '2027-01-07T17:00', null]);
    expect(line('2027-01-07T18:00:00Z')).toEqual([true, 'New York', '2027-01-07T22:00', null]);
  });

  it('says why everything is closed, and what opens first', () => {
    // Saturday. Sydney has a holiday on Monday, so Tokyo opens the week.
    expect(line('2026-12-26T20:40:00Z')).toEqual([false, 'Asia', '2026-12-28T00:00', 'סופ״ש']);
    expect(line('2026-12-25T20:00:00Z').slice(0, 1)).toEqual([false]);
    expect(line('2026-12-25T20:00:00Z')[3]).toBe('כריסמס');
  });
});
