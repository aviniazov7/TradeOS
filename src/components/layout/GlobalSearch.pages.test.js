import { describe, expect, it } from 'vitest';
import { globalSearchPagePaths } from './globalSearchPages';

describe('global page search', () => {
  it('sends a search for custom trade fields to the journal', () => {
    for (const query of ['שדות', 'שדות מותאמים', 'שדות נוספים לעסקה', 'שדה משלך', 'custom fields']) {
      const paths = globalSearchPagePaths(query);
      expect(paths).toContain('/journal');
      expect(paths).not.toContain('/profile');
    }
  });
});

describe('global page search, market tabs', () => {
  it('has no entry for the removed coin-analysis tab', () => {
    for (const query of ['ניתוח מטבע', 'analysis']) {
      expect(globalSearchPagePaths(query)).not.toContain('/market?tab=analysis');
    }
  });
});

describe('global page search, big money', () => {
  it('finds the "כסף גדול" tab by its new and old names', () => {
    for (const query of ['כסף גדול', 'לווייתנים', 'insider']) {
      expect(globalSearchPagePaths(query)).toContain('/market?tab=money');
    }
  });
});

describe('global page search, questions about the trader\'s own data', () => {
  it('finds them by their name and by what a trader would ask', () => {
    for (const query of ['הנתונים שלי', 'שאלות', "צ'אט", 'צ׳אט', 'איפה אני מפסיד', 'אסטרטגיה', 'ai']) {
      expect(globalSearchPagePaths(query)).toContain('/trade-ai?tab=data');
    }
  });

  it('still finds TradeAI itself first', () => {
    expect(globalSearchPagePaths('ai').filter((path) => path.startsWith('/trade-ai'))).toEqual(['/trade-ai', '/trade-ai?tab=data']);
  });
});

describe('global page search, weekly summary', () => {
  it('finds it by what a trader would type', () => {
    for (const query of ['סיכום שבועי', 'הסיכום השבועי', 'לשפר', 'weekly']) {
      expect(globalSearchPagePaths(query)).toContain('/weekly');
    }
  });
});
