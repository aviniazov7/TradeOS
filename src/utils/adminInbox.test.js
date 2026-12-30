import { describe, expect, it } from 'vitest';
import {
  filterInbox, inboxDocToItem, inboxItems, unreadByKind, unreadInboxCount,
} from './adminInbox';

const feedback = {
  id: 'm1',
  kind: 'feedback',
  type: 'feedback',
  title: 'משוב מ-דנה',
  body: 'הגרף נתקע אחרי רענון של העמוד',
  userId: 'dana',
  userName: 'דנה',
  userEmail: 'dana@example.com',
  read: false,
  archived: false,
  createdAt: '2026-10-30T09:00:00Z',
};

const churn = {
  id: 'm2',
  kind: 'system',
  type: 'churn',
  title: 'לקוח בסיכון נטישה',
  body: 'רון לא נכנס 12 ימים',
  userId: 'ron',
  userName: 'רון',
  read: true,
  archived: false,
  createdAt: '2026-10-29T09:00:00Z',
};

describe('admin inbox view model', () => {
  it('lists the messages newest first, and skips a row without an id', () => {
    const items = inboxItems([churn, null, {}, feedback]);
    expect(items.map((item) => item.id)).toEqual(['inbox:m1', 'inbox:m2']);
    expect(items[0]).toMatchObject({ docId: 'm1', kind: 'feedback', type: 'feedback', read: false });
    expect(items[1]).toMatchObject({ docId: 'm2', kind: 'system', type: 'churn', read: true });
    expect(inboxItems(undefined)).toEqual([]);
  });

  it('filters by tab and archive, and counts only open unread', () => {
    const archived = inboxDocToItem({ ...feedback, id: 'old', archived: true, read: false, createdAt: '2026-10-01T00:00:00Z' });
    const items = inboxItems([feedback, churn]).concat(archived);
    expect(filterInbox(items, { kind: 'feedback', archived: false }).map((i) => i.id)).toEqual(['inbox:m1']);
    expect(filterInbox(items, { kind: 'feedback', archived: true }).map((i) => i.id)).toEqual(['inbox:old']);
    expect(filterInbox(items, { kind: 'system', archived: false }).map((i) => i.id)).toEqual(['inbox:m2']);
    expect(unreadInboxCount(items)).toBe(1);
    expect(unreadByKind(items, 'feedback')).toBe(1);
    expect(unreadByKind(items, 'system')).toBe(0);
  });
});
