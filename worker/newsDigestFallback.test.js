import { describe, expect, it } from 'vitest';
import { digestFromArticles } from './newsDigestFallback';

describe('headline digest fallback', () => {
  it('turns feed articles into digest stories without a model', () => {
    const digest = digestFromArticles('crypto', {
      updatedAt: 100,
      items: [
        { title: 'ETF outflows', link: 'https://example.com/a', sourceLabel: 'CoinDesk' },
        { title: '  ', link: 'https://example.com/skip', sourceLabel: 'X' },
        { title: 'Rate decision', link: 'https://example.com/b', sourceLabel: 'The Block' },
      ],
    });
    expect(digest).toMatchObject({ market: 'crypto', updatedAt: 100, source: 'headlines' });
    expect(digest.stories).toHaveLength(2);
    expect(digest.stories[0].headline).toBe('ETF outflows');
    expect(digest.stories[0].why).toContain('המקור');
    expect(digest.stories[0].sources[0].link).toBe('https://example.com/a');
  });

  it('keeps the whole-market key and each item\'s asset tags', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      title: `Headline ${i}`,
      link: `https://example.com/${i}`,
      sourceLabel: 'Investing.com',
      assets: i === 0 ? ['forex', 'junk', 'bonds'] : ['stocks'],
    }));
    const digest = digestFromArticles('all', { items });
    expect(digest.market).toBe('all');
    expect(digest.stories).toHaveLength(10);
    expect(digest.stories[0].assets).toEqual(['bonds', 'forex']);
    expect(digestFromArticles('crypto', { items }).stories).toHaveLength(6);
    expect(digestFromArticles('other', { items }).market).toBe('crypto');
  });

  it('returns null when there is nothing to show', () => {
    expect(digestFromArticles('stocks', { items: [] })).toBeNull();
    expect(digestFromArticles('stocks', null)).toBeNull();
  });
});