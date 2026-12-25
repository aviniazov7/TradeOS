import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getUserSetting, setUserSetting } from '../services/firestoreService';
import { createDelayedSaver } from '../utils/delayedSaver';
import { readReplayPrefs } from '../utils/replayPrefs';
import { REPLAY_PREFS_ID, newestSaved, replaySettingId, toSavedReplay } from '../utils/replaySession';

// A copy on this device, so a closed tab loses nothing that was still waiting
// to be sent. The newer of the two copies wins when the replay opens.
const localKey = (uid, id) => `tradeos_${id}_${uid}`;
function readLocal(uid, id) {
  try { return JSON.parse(localStorage.getItem(localKey(uid, id))); } catch { return null; }
}
function writeLocal(uid, id, data) {
  try { localStorage.setItem(localKey(uid, id), JSON.stringify(data)); } catch { /* storage full or blocked: the account copy is enough */ }
}

/**
 * Where the replay of a backtest journal stopped, and how the user likes the
 * chart. Both are kept in the account (users/{uid}/settings), so the replay
 * opens at the same candle on any device.
 *
 * @returns { loading, place, prefs, setPrefs(patch | fn), savePlace(place, urgent) }
 */
export function useReplaySession(journalId) {
  const { user } = useAuth();
  const uid = user?.uid;
  const key = uid && journalId ? `${uid}:${journalId}` : null;
  const [loaded, setLoaded] = useState({ key: null, place: null, prefs: null });

  useEffect(() => {
    if (!key) return undefined;
    let left = false;
    const read = async (id) => {
      const remote = await getUserSetting(uid, id).catch(() => null); // offline: this device's copy
      return newestSaved(readLocal(uid, id), remote);
    };
    Promise.all([read(replaySettingId(journalId)), read(REPLAY_PREFS_ID)]).then(([place, prefs]) => {
      if (!left) setLoaded({ key, place, prefs: readReplayPrefs(prefs) });
    });
    return () => { left = true; };
  }, [key, uid, journalId]);

  // Each has two writers: this device within a second, the account more slowly.
  const savers = useMemo(() => {
    if (!key) return null;
    const pair = (id, times) => {
      const local = createDelayedSaver((data) => writeLocal(uid, id, toSavedReplay(data)), { soon: 1000, later: 1000 });
      const remote = createDelayedSaver((data) => {
        setUserSetting(uid, id, toSavedReplay(data)).catch((err) => console.warn('replay save:', err?.code || err));
      }, times);
      return {
        save: (data, urgent) => { local.save(data); remote.save(data, urgent); },
        flush: () => { local.flush(); remote.flush(); },
      };
    };
    return { place: pair(replaySettingId(journalId)), prefs: pair(REPLAY_PREFS_ID, { soon: 1500 }) };
  }, [key, uid, journalId]);

  const flush = useCallback(() => { savers?.place.flush(); savers?.prefs.flush(); }, [savers]);

  // Leaving the page, the tab or the journal: send what is still waiting.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const savePlace = useCallback((place, urgent = false) => savers?.place.save(place, urgent), [savers]);

  const prefsRef = useRef(null);
  useEffect(() => { prefsRef.current = loaded.prefs; }, [loaded.prefs]);
  const setPrefs = useCallback((change) => {
    if (!savers || !prefsRef.current) return;
    const next = { ...prefsRef.current, ...(typeof change === 'function' ? change(prefsRef.current) : change) };
    prefsRef.current = next;
    setLoaded((l) => ({ ...l, prefs: next }));
    savers.prefs.save(next, true);
  }, [savers]);

  const ready = key !== null && loaded.key === key;
  return {
    loading: key !== null && !ready,
    place: ready ? loaded.place : null,
    prefs: ready ? loaded.prefs : null,
    setPrefs,
    savePlace,
  };
}
