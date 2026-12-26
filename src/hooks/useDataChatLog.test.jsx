// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const auth = { user: { uid: 'user-a' } };
const listeners = {};
const DELETE = { delete: true };

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../services/firestoreService', () => ({
  subscribeToUserSetting: vi.fn((uid, id, onData) => {
    listeners[uid] = onData;
    return () => { delete listeners[uid]; };
  }),
  setUserSetting: vi.fn(async () => {}),
  unsetField: () => DELETE,
}));

const { setUserSetting, subscribeToUserSetting } = await import('../services/firestoreService');
const { useDataChatLog } = await import('./useDataChatLog');

const entry = (id, at) => ({ id, at, q: `שאלה ${id}`, a: `תשובה ${id}`, by: 'code', why: '', names: [], table: null, basis: [], caveats: [] });
const stored = (id, at) => ({ at, q: `שאלה ${id}`, a: `תשובה ${id}`, by: 'code', why: '', names: [], table: '', basis: [], caveats: [] });
const many = (count) => ({ entries: Object.fromEntries(Array.from({ length: count }, (_, i) => [`e${i}`, stored(`e${i}`, i + 1)])) });

let root;
let el;
let log;
function Probe({ onLog }) {
  onLog(useDataChatLog());
  return null;
}
const show = () => act(async () => { root.render(<Probe onLog={(value) => { log = value; }} />); });
const arrive = (uid, data) => act(async () => { listeners[uid](data); });

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(async () => {
  vi.clearAllMocks();
  auth.user = { uid: 'user-a' };
  el = document.createElement('div');
  root = createRoot(el);
  await show();
});
afterEach(async () => { await act(async () => { root.unmount(); }); });

describe('useDataChatLog', () => {
  it('reads the questions from the settings of the signed-in user, newest first', async () => {
    expect(subscribeToUserSetting).toHaveBeenCalledWith('user-a', 'aiDataLog', expect.any(Function));
    expect(log.entries).toEqual([]);
    await arrive('user-a', many(3));
    expect(log.entries.map(({ id }) => id)).toEqual(['e2', 'e1', 'e0']);
  });

  it('writes only the new question, next to the ones that are there', async () => {
    await arrive('user-a', many(3));
    await act(async () => { await log.add(entry('new', 99)); });
    expect(setUserSetting).toHaveBeenCalledTimes(1);
    expect(setUserSetting).toHaveBeenCalledWith('user-a', 'aiDataLog', { entries: { new: stored('new', 99) } }, true);
  });

  it('keeps 40 questions: a new one takes the place of the oldest', async () => {
    await arrive('user-a', many(39));
    await act(async () => { await log.add(entry('new', 99)); });
    expect(Object.keys(setUserSetting.mock.calls[0][2].entries)).toEqual(['new']);

    await arrive('user-a', many(42));
    await act(async () => { await log.add(entry('new', 99)); });
    expect(setUserSetting.mock.calls[1][2].entries).toEqual({ e0: DELETE, e1: DELETE, e2: DELETE, new: stored('new', 99) });
  });

  it('deletes the questions it is asked to', async () => {
    await arrive('user-a', many(3));
    await act(async () => { await log.remove(['e0', 'e2']); });
    expect(setUserSetting).toHaveBeenCalledWith('user-a', 'aiDataLog', { entries: { e0: DELETE, e2: DELETE } }, true);
  });

  it('shows nothing of one user to the next one', async () => {
    await arrive('user-a', many(3));
    auth.user = { uid: 'user-b' };
    await show();
    expect(log.entries).toEqual([]);
    expect(listeners['user-a']).toBeUndefined();
    await arrive('user-b', many(1));
    expect(log.entries.map(({ id }) => id)).toEqual(['e0']);
    await act(async () => { await log.add(entry('new', 99)); });
    expect(setUserSetting.mock.calls[0][0]).toBe('user-b');
  });

  it('writes nothing when nobody is signed in', async () => {
    auth.user = null;
    await show();
    await act(async () => { await log.add(entry('new', 99)); });
    expect(setUserSetting).not.toHaveBeenCalled();
    expect(log.entries).toEqual([]);
  });

  it('does not break the chat when a question cannot be saved', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    setUserSetting.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'permission-denied' }));
    await act(async () => { await expect(log.add(entry('new', 99))).resolves.toBeUndefined(); });
    expect(report).toHaveBeenCalledWith(expect.any(String), 'permission-denied');
    report.mockRestore();
  });
});
