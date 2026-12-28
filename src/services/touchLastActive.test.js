import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  setDoc,
  doc: (_db, ...path) => path.join('/'),
  serverTimestamp: () => 'now',
}));
vi.mock('./firebaseDb', () => ({ db: {} }));

import { touchLastActive } from './firestoreService';
import { APP_VERSION } from '../utils/constants';

beforeEach(() => setDoc.mockClear());

describe('touchLastActive', () => {
  it('stamps the visit and the version, and leaves the picture alone', async () => {
    await touchLastActive('user1');
    expect(setDoc).toHaveBeenCalledWith('users/user1', { lastActive: 'now', appVersion: APP_VERSION }, { merge: true });
  });

  it('saves the new picture in the same write', async () => {
    await touchLastActive('user1', { photoURL: 'https://example.com/new.jpg' });
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(setDoc.mock.calls[0][1]).toEqual({ lastActive: 'now', appVersion: APP_VERSION, photoURL: 'https://example.com/new.jpg' });
  });
});
