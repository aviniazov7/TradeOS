// Which "שעות מסחר" cards to highlight: the markets of the journal session
// that is live right now (same Israel-time rule the trade form uses), so the
// card and the journal agree. Frankfurt has no journal session of its own and
// is never highlighted. Nothing is highlighted on the weekend.

import { getSessionFromDate } from './sessions';

export const SESSION_MARKETS = {
  London: ['london'],
  'New York': ['newyork'],
  'London/NY Overlap': ['london', 'newyork'],
  Asia: ['tokyo', 'sydney'],
};

export const SESSION_LABELS_HE = {
  London: 'לונדון',
  'New York': 'ניו יורק',
  'London/NY Overlap': 'חפיפת לונדון / ניו יורק',
  Asia: 'אסיה',
};

/**
 * @param {Date} date
 * @param {boolean} weekend markets are closed for the weekend
 * @returns {{ session: string|null, keys: string[] }}
 */
export function activeJournalSession(date, weekend) {
  if (weekend) return { session: null, keys: [] };
  const session = getSessionFromDate(date);
  return { session, keys: SESSION_MARKETS[session] || [] };
}
