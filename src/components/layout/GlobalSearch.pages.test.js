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
    expect(globalSearchPagePaths('לווייתנים')).toContain('/market?tab=whales');
  });
});
