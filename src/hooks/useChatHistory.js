import { useCallback, useMemo, useState } from 'react';
import { useDataChatLog } from './useDataChatLog';

// What the trader asked before, in one list: the conversations of this device, and the
// questions about the trades that were asked on another one (they are kept in the account).

const KEY = 'tradeos-ai-conversations';
/** One long conversation, from before there was a list. */
const FIRST_KEY = 'tradeos-ai-chat-history';
export const MAX_CONVERSATIONS = 30;

const isAsked = (messages) => Array.isArray(messages) && messages.some((message) => message?.role === 'user');
const titleOf = (messages) => (messages.find((message) => message.role === 'user')?.text || 'שיחה').slice(0, 60);

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function write(uid, conversations) {
  try {
    localStorage.setItem(`${KEY}:${uid}`, JSON.stringify(conversations));
    return true;
  } catch {
    return false; // private mode, or full
  }
}

// A conversation starts with a question. The old ones started with a greeting.
const clean = (list) => list
  .filter((conversation) => isAsked(conversation?.messages))
  .map((conversation) => ({ ...conversation, messages: conversation.messages.slice(conversation.messages.findIndex(({ role }) => role === 'user')) }));

// The list used to belong to the browser and not to a user. It goes to the one who is
// signed in now, once, so that the next user of this browser does not see it.
function load(uid) {
  const own = read(`${KEY}:${uid}`);
  if (Array.isArray(own)) return clean(own);
  const shared = read(KEY);
  const first = read(FIRST_KEY);
  const found = clean(Array.isArray(shared) ? shared
    : isAsked(first) ? [{ id: 'first', title: titleOf(first), messages: first, updatedAt: Date.now() }] : []);
  if (found.length && write(uid, found)) {
    localStorage.removeItem(KEY);
    localStorage.removeItem(FIRST_KEY);
  }
  return found;
}

// A picture would fill the storage of the browser by itself.
const light = ({ chart: _chart, image, ...message }) => (image ? { ...message, hadImage: true } : message);
const asked = (conversation) => conversation.messages.map((message) => message.data?.id).filter(Boolean);

export function useChatHistory(uid) {
  const { entries, add: addToLog, remove: removeFromLog } = useDataChatLog();
  const [conversations, setConversations] = useState(() => load(uid));

  const change = useCallback((update) => setConversations((list) => {
    const next = update(list);
    write(uid, next);
    return next;
  }), [uid]);

  const save = useCallback((id, messages) => change((list) => [
    { id, title: titleOf(messages), messages: messages.map(light), updatedAt: Date.now() },
    ...list.filter((conversation) => conversation.id !== id),
  ].slice(0, MAX_CONVERSATIONS)), [change]);

  const items = useMemo(() => {
    const here = new Set(conversations.flatMap(asked));
    return [
      ...conversations.map(({ id, title, updatedAt }) => ({ id, title, at: updatedAt })),
      ...entries.filter(({ id }) => !here.has(id)).map(({ id, q, at }) => ({ id, title: q, at, elsewhere: true })),
    ].sort((a, b) => b.at - a.at);
  }, [conversations, entries]);

  /** The messages of one item of the list. */
  const open = useCallback((id) => {
    const conversation = conversations.find((one) => one.id === id);
    if (conversation) return conversation.messages;
    const entry = entries.find((one) => one.id === id);
    if (!entry) return [];
    const { q, a, at, ...data } = entry;
    return [{ role: 'user', text: q, timestamp: at }, { role: 'model', text: a, timestamp: at + 1, data }];
  }, [conversations, entries]);

  // The questions inside a conversation leave the account with it.
  const remove = useCallback((id) => {
    const conversation = conversations.find((one) => one.id === id);
    const kept = new Set(entries.map((entry) => entry.id));
    const gone = (conversation ? asked(conversation) : [id]).filter((one) => kept.has(one));
    if (gone.length) removeFromLog(gone);
    if (conversation) change((list) => list.filter((one) => one.id !== id));
  }, [conversations, entries, change, removeFromLog]);

  const clear = useCallback(() => {
    if (entries.length) removeFromLog(entries.map(({ id }) => id));
    change(() => []);
  }, [entries, change, removeFromLog]);

  return { items, open, save, remove, clear, addToLog };
}
