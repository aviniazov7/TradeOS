// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const log = { entries: [], add: vi.fn(), remove: vi.fn() };
vi.mock('./useDataChatLog', () => ({ useDataChatLog: () => log }));
const { useChatHistory } = await import('./useChatHistory');

const OLD = 'tradeos-ai-conversations';
const user = (text, extra = {}) => ({ role: 'user', text, timestamp: 1, ...extra });
const model = (text, extra = {}) => ({ role: 'model', text, timestamp: 2, ...extra });
const entry = (id, at) => ({ id, at, q: `שאלה ${id}`, a: `תשובה ${id}`, by: 'code', why: '', names: [], table: null, basis: ['3 עסקאות סגורות'], caveats: [] });
const stored = (key) => JSON.parse(localStorage.getItem(key));

let root;
let history;
function Probe({ uid, onHistory }) {
  onHistory(useChatHistory(uid));
  return null;
}
const show = (uid = 'a') => act(async () => { root.render(<Probe key={uid} uid={uid} onHistory={(value) => { history = value; }} />); });
const change = (run) => act(async () => { run(); });

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  log.entries = [];
  root = createRoot(document.createElement('div'));
});
afterEach(async () => { await act(async () => { root.unmount(); }); });

describe('useChatHistory', () => {
  it('keeps the conversations of each user apart, without the heavy parts', async () => {
    await show();
    await change(() => history.save('c1', [user('נתח', { image: 'data:x' }), model('הניתוח', { chart: { prices: [1] } })]));
    expect(history.items).toMatchObject([{ id: 'c1', title: 'נתח' }]);
    expect(stored(`${OLD}:a`)[0].messages).toEqual([user('נתח', { hadImage: true }), model('הניתוח')]);
    await show('b');
    expect(history.items).toEqual([]);
  });

  it('holds 30 conversations, and the last one that was used is first', async () => {
    await show();
    for (let i = 0; i < 32; i += 1) await change(() => history.save(`c${i}`, [user(`שאלה ${i}`), model('כן')]));
    expect(stored(`${OLD}:a`)).toHaveLength(30);
    await change(() => history.save('c5', [user('שאלה 5'), model('כן'), user('ועוד'), model('כן')]));
    expect(stored(`${OLD}:a`)[0].id).toBe('c5');
    expect(stored(`${OLD}:a`)).toHaveLength(30);
  });

  // They belonged to the browser, and any user of it saw them.
  it('gives the old conversations to the user who is here now, without the greeting, once', async () => {
    localStorage.setItem(OLD, JSON.stringify([
      { id: 'x', title: 'ביטקוין', messages: [model('שלום! אני TradeAI'), user('ביטקוין'), model('תשובה')], updatedAt: 5 },
      { id: 'y', title: 'ריק', messages: [model('שלום! אני TradeAI')], updatedAt: 4 },
    ]));
    await show();
    expect(history.items.map(({ id }) => id)).toEqual(['x']);
    expect(history.open('x').map(({ text }) => text)).toEqual(['ביטקוין', 'תשובה']);
    expect(localStorage.getItem(OLD)).toBeNull();
    await show('b');
    expect(history.items).toEqual([]);
  });

  it('reads the one long conversation from before there was a list', async () => {
    localStorage.setItem('tradeos-ai-chat-history', JSON.stringify([user('ראשונה'), model('תשובה')]));
    await show();
    expect(history.items).toMatchObject([{ title: 'ראשונה' }]);
  });

  it('leaves the old ones where they are when the browser cannot store', async () => {
    const kept = { [OLD]: JSON.stringify([{ id: 'x', title: 'א', messages: [user('א'), model('ב')], updatedAt: 5 }]) };
    vi.stubGlobal('localStorage', { getItem: (key) => kept[key] ?? null, setItem() { throw new Error('full'); }, removeItem(key) { delete kept[key]; } });
    await show();
    expect(history.items).toHaveLength(1);
    expect(kept[OLD]).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('adds the questions that were asked on another device, and only those', async () => {
    log.entries = [entry('here', 20), entry('there', 30)];
    await show();
    await change(() => history.save('c1', [user('שאלה here'), model('תשובה here', { data: { id: 'here' } })]));
    expect(history.items.map(({ id, elsewhere }) => [id, !!elsewhere])).toEqual([['c1', false], ['there', true]]);
    expect(history.open('there')).toEqual([
      user('שאלה there', { timestamp: 30 }),
      model('תשובה there', { timestamp: 31, data: expect.objectContaining({ id: 'there', basis: ['3 עסקאות סגורות'] }) }),
    ]);
    expect(history.open('nothing')).toEqual([]);
  });

  it('deletes a conversation with its questions in the account', async () => {
    log.entries = [entry('q1', 20), entry('q2', 30)];
    await show();
    await change(() => history.save('c1', [user('1'), model('1', { data: { id: 'q1' } }), user('2'), model('2')]));
    await change(() => history.remove('c1'));
    expect(log.remove).toHaveBeenCalledWith(['q1']);
    expect(history.items.map(({ id }) => id)).toEqual(['q2', 'q1']);
    await change(() => history.remove('q2'));
    expect(log.remove).toHaveBeenLastCalledWith(['q2']);
  });

  it('deletes everything, here and in the account', async () => {
    log.entries = [entry('q1', 20)];
    await show();
    await change(() => history.save('c1', [user('1'), model('1')]));
    await change(() => history.clear());
    expect(log.remove).toHaveBeenCalledWith(['q1']);
    expect(stored(`${OLD}:a`)).toEqual([]);
  });
});
