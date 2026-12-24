import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { setUserSetting, subscribeToUserSetting, unsetField } from '../services/firestoreService';
import { LOG_SIZE, readLog, storedEntry } from '../utils/dataChat/log';
import { useKeyedState } from './useKeyedState';

const LOG = 'aiDataLog';
const NONE = [];

// The questions and answers of the data chat, kept in the settings of the signed-in user
// (users/{uid}/settings/aiDataLog). The rules let only that user read them.
export function useDataChatLog() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [entries, setEntries] = useKeyedState(uid, () => NONE);
  const latest = useRef(entries);
  useEffect(() => { latest.current = entries; }, [entries]);

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeToUserSetting(uid, LOG, (data) => setEntries(readLog(data)));
  }, [uid, setEntries]);

  // Only the entries that change are sent. Two devices can write at the same time.
  const change = useCallback(async (changes) => {
    if (!uid) return;
    try {
      await setUserSetting(uid, LOG, { entries: changes }, true);
    } catch (error) {
      console.error('The question log was not saved:', error?.code || error?.message);
    }
  }, [uid]);

  const remove = useCallback(
    (ids) => change(Object.fromEntries(ids.map((id) => [id, unsetField()]))),
    [change],
  );
  const add = useCallback((entry) => change({
    ...Object.fromEntries(latest.current.slice(LOG_SIZE - 1).map(({ id }) => [id, unsetField()])),
    [entry.id]: storedEntry(entry),
  }), [change]);

  return { entries, add, remove };
}
