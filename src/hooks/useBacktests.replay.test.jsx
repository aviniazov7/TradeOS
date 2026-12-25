// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../services/firestoreService', () => ({
  seedUserCollection: () => ({ data: [], loading: false }),
  subscribeToUserCollection: () => () => {},
  addToUserCollection: vi.fn(async () => {}), setUserDocument: vi.fn(async () => {}), updateUserDocument: vi.fn(async () => {}), deleteUserDocument: vi.fn(async () => {}),
  timestamp: () => 'now',
}));

import { addToUserCollection, setUserDocument } from '../services/firestoreService';
import { useBacktests } from './useBacktests';

describe('saving a trade of the simulator', () => {
  let root;
  const seen = {};
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root.unmount()); vi.clearAllMocks(); });
  const open = (journalId) => {
    const Probe = () => {
      const api = useBacktests(journalId);
      useEffect(() => { seen.api = api; });
      return null;
    };
    root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
  };

  it('writes it under its own id, so saving it again does not add it twice', async () => {
    open('j1');
    const record = { replayId: 'r-1', pair: 'BTCUSDT', rResult: 2 };
    await seen.api.saveReplayTrade(record);
    await seen.api.saveReplayTrade(record);
    expect(setUserDocument.mock.calls).toEqual(Array(2).fill(['u1', 'backtests', 'r-1', { ...record, backtestJournalId: 'j1', createdAt: 'now' }]));
    expect(addToUserCollection).not.toHaveBeenCalled();
  });

  it('refuses without a journal to save it in', async () => {
    open(null);
    await expect(seen.api.saveReplayTrade({ replayId: 'r-1' })).rejects.toThrow('No journal');
  });
});
