// View model for the admin mailbox. No Firebase. The Worker writes the messages.

export const INBOX_TYPE_LABELS = {
  feedback: 'משוב',
  churn: 'נטישה',
  digest: 'דוח שבועי',
  coupon: 'קופון',
  payment: 'תשלום',
  error: 'שגיאה',
  system: 'מערכת',
};

export function inboxPreview(body, max = 140) {
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

export function inboxCreatedMs(value) {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime() || 0;
  if (typeof value.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date ? d.getTime() || 0 : 0;
  }
  if (typeof value === 'object') {
    const s = value.seconds ?? value._seconds;
    if (typeof s === 'number') return s * 1000;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function inboxDocToItem(doc) {
  if (!doc?.id) return null;
  const kind = doc.kind === 'system' ? 'system' : 'feedback';
  const body = String(doc.body || '');
  return {
    id: `inbox:${doc.id}`,
    docId: doc.id,
    kind,
    type: doc.type || (kind === 'system' ? 'system' : 'feedback'),
    title: doc.title || INBOX_TYPE_LABELS[doc.type] || 'הודעה',
    body,
    preview: doc.preview || inboxPreview(body || doc.title),
    userId: doc.userId || null,
    userName: doc.userName || null,
    userEmail: doc.userEmail || null,
    read: doc.read === true,
    archived: doc.archived === true,
    createdAt: doc.createdAt ?? null,
  };
}

/** The messages for the list, newest first. */
export function inboxItems(docs) {
  return (docs || []).map(inboxDocToItem).filter(Boolean)
    .sort((a, b) => inboxCreatedMs(b.createdAt) - inboxCreatedMs(a.createdAt));
}

export function filterInbox(items, { kind, archived = false } = {}) {
  return (items || []).filter((item) => item.kind === kind && item.archived === archived);
}

export function unreadInboxCount(items) {
  return (items || []).filter((item) => !item.read && !item.archived).length;
}

export function unreadByKind(items, kind) {
  return (items || []).filter((item) => item.kind === kind && !item.read && !item.archived).length;
}
