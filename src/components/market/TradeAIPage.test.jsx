// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';

const auth = { user: { uid: 'user-a' } };
const J1 = { id: 'j1', name: 'היומן הראשי' };
const J2 = { id: 'j2', name: 'Bybit' };
const journal = { journals: [J1, J2], activeJournalId: 'j1', activeJournal: J1, setActiveJournalId: vi.fn(), loading: false };
const book = { trades: [{ id: 't1', journalId: 'j1' }, { id: 't2', journalId: 'j2' }], loading: false };
const space = { ref: { current: null }, room: null, slack: 0 };
const chatProps = vi.fn();

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../contexts/JournalContext', () => ({ useJournalContext: () => journal }));
vi.mock('../../hooks/useTrades', () => ({ useTrades: vi.fn(() => book) }));
vi.mock('../../hooks/useRoomBelow', () => ({ useRoomBelow: () => space }));
vi.mock('./AIChat', () => ({
  default: function ChatStandIn(props) {
    chatProps(props);
    const [asked, setAsked] = useState(0);
    return <button type="button" onClick={() => setAsked(asked + 1)}>asked {asked}</button>;
  },
}));

const { useTrades } = await import('../../hooks/useTrades');
const { default: TradeAIPage } = await import('./TradeAIPage');

let root;
let el;
const show = (path = '/trade-ai') => act(async () => {
  root.render(
    <MemoryRouter initialEntries={[path]}>
      <LazyMotion features={domAnimation} strict><TradeAIPage /></LazyMotion>
    </MemoryRouter>,
  );
});
const chat = () => el.querySelector('button');

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  window.HTMLElement.prototype.animate = () => ({
    cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
    finished: Promise.resolve(), ready: Promise.resolve(), currentTime: 0, playState: 'finished',
  });
});
beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { uid: 'user-a' };
  localStorage.clear();
  Object.assign(journal, { journals: [J1, J2], loading: false });
  book.loading = false;
  Object.assign(space, { room: null, slack: 0 });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

describe('TradeAI', () => {
  it.each(['/trade-ai', '/trade-ai?tab=analyze'])('is one chat and nothing else, at %s too', async (path) => {
    await show(path);
    expect(el.textContent).toBe('asked 0');
    expect(el.querySelector('[role="tab"]')).toBeNull();
  });

  it('gives the chat all the journals together and each one, and starts at all of them', async () => {
    await show();
    expect(useTrades).toHaveBeenCalledWith();
    const { uid, books, bookId, loading } = chatProps.mock.lastCall[0];
    expect({ uid, bookId, loading }).toEqual({ uid: 'user-a', bookId: null, loading: false });
    expect(books.map(({ name, trades }) => [name, trades.map(({ id }) => id)])).toEqual([
      ['כל היומנים', ['t1', 't2']], ['היומן הראשי', ['t1']], ['Bybit', ['t2']],
    ]);
  });

  it('remembers the journal that was chosen here, for this user, and leaves the journal page as it is', async () => {
    await show();
    await act(async () => { chatProps.mock.lastCall[0].onBook('j2'); });
    expect(chatProps.mock.lastCall[0].bookId).toBe('j2');
    expect(journal.setActiveJournalId).not.toHaveBeenCalled();

    await act(async () => { root.render(null); });
    await show();
    expect(chatProps.mock.lastCall[0].bookId).toBe('j2');

    auth.user = { uid: 'user-b' };
    await show();
    expect(chatProps.mock.lastCall[0].bookId).toBeNull();
  });

  it('does not let a question start before the journal and its trades are loaded', async () => {
    book.loading = true;
    await show();
    expect(chatProps).toHaveBeenLastCalledWith(expect.objectContaining({ loading: true }));
    book.loading = false;
    journal.loading = true;
    await show();
    expect(chatProps).toHaveBeenLastCalledWith(expect.objectContaining({ loading: true }));
  });

  it('starts a new chat for another user', async () => {
    await show();
    await act(async () => { chat().click(); });
    expect(chat().textContent).toBe('asked 1');
    auth.user = { uid: 'user-b' };
    await show();
    expect(chat().textContent).toBe('asked 0');
  });

  it('gives the chat all the room down to the bottom bar', async () => {
    Object.assign(space, { room: 514, slack: 81 });
    await show();
    const box = [...el.querySelectorAll('div')].find((node) => node.style.getPropertyValue('--chat-room'));
    expect(box.style.getPropertyValue('--chat-room')).toBe('514px');
    expect(box.parentElement.style.marginBottom).toBe('-81px');
  });

  it('lets the page scroll again when it is left', async () => {
    await show();
    expect(document.body.style.position).toBe('fixed');
    await act(async () => { root.render(null); });
    expect(document.body.style.position).toBe('');
  });
});
