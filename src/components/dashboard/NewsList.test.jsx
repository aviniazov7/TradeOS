// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { NewsList } from './NewsList';

vi.mock('../../services/newsService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    translateNews: vi.fn(async () => null),
  };
});

const HE_CACHE_KEY = 'tradeos_news_he_v1';
const BUG = 'જેપીמארגן מצפה שביטקוין יעלה';

describe('NewsList Hebrew cache', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('drops a cached headline in another script and shows the English title', async () => {
    localStorage.setItem(HE_CACHE_KEY, JSON.stringify({
      savedAt: Date.now(),
      map: {
        'https://example.com/a': { title: BUG, desc: '' },
        'https://example.com/b': { title: 'ביטקוין בשיא', desc: '' },
      },
    }));
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <NewsList
          items={[
            { link: 'https://example.com/a', title: 'JPMorgan expects bitcoin to rise', pubDate: new Date().toISOString() },
            { link: 'https://example.com/b', title: 'Bitcoin hits a high', pubDate: new Date().toISOString() },
          ]}
        />,
      );
    });
    expect(el.textContent).toContain('JPMorgan expects bitcoin to rise');
    expect(el.textContent).toContain('ביטקוין בשיא');
    expect(el.textContent).not.toContain('જેપી');
    const stored = JSON.parse(localStorage.getItem(HE_CACHE_KEY));
    expect(stored.map['https://example.com/a']).toBeUndefined();
    expect(stored.map['https://example.com/b'].title).toBe('ביטקוין בשיא');
    await act(async () => { root.unmount(); });
    el.remove();
  });
});

describe('NewsList empty states', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  async function render(node) {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => { root.render(node); });
    return { el, done: async () => { await act(async () => { root.unmount(); }); el.remove(); } };
  }

  it('says loading while there is nothing yet and the feed has not failed', async () => {
    const view = await render(<NewsList items={[]} />);
    expect(view.el.textContent).toContain('טוען חדשות');
    expect(view.el.querySelector('button')).toBeNull();
    await view.done();
  });

  it('says the news is unavailable and offers a retry once the feed failed', async () => {
    const onRetry = vi.fn();
    const view = await render(<NewsList items={[]} failed onRetry={onRetry} />);
    expect(view.el.textContent).toContain('החדשות לא זמינות כרגע');
    expect(view.el.textContent).not.toContain('טוען');
    expect(view.el.querySelector('[role="status"]')).toBeTruthy();
    const button = view.el.querySelector('button');
    expect(button.textContent).toBe('נסה שוב');
    await act(async () => { button.click(); });
    expect(onRetry).toHaveBeenCalledTimes(1);
    await view.done();
  });

  it('keeps headlines already on screen when a later refresh fails', async () => {
    const view = await render(
      <NewsList failed onRetry={() => {}} items={[{ link: 'https://example.com/k', title: 'Kept headline', pubDate: new Date().toISOString() }]} />,
    );
    expect(view.el.textContent).toContain('Kept headline');
    expect(view.el.textContent).not.toContain('החדשות לא זמינות כרגע');
    await view.done();
  });
});
