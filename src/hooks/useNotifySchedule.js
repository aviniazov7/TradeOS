import { useCallback, useEffect, useState } from 'react';
import { setUserSetting } from '../services/firestoreService';
import { getNotifySchedule, saveNotifySchedule } from '../services/pushService';
import { withScheduleDefaults } from '../utils/notifySchedule';
import { useKeyedState } from './useKeyedState';

const LOADING = { status: 'loading', schedule: null, weeklyReady: false };

const ready = (settings) => ({
  status: 'ready',
  schedule: withScheduleDefaults(settings),
  // A Worker from before the weekly summary leaves it out of its answer.
  weeklyReady: !!settings?.weekly,
});

/**
 * The scheduled notifications of a user, for every screen with a switch.
 * Loads nothing while `uid` is empty.
 *
 * A save always sends the whole schedule, so nothing may be saved before it
 * was loaded: a screen that filled in defaults after a failed load would turn
 * off every notification it does not show.
 *
 *   status       'loading' | 'ready' | 'failed'
 *   save(patch)  saves the changed sections, and throws when it did not work
 */
export function useNotifySchedule(uid) {
  const [state, setState] = useKeyedState(uid, () => LOADING);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    getNotifySchedule()
      .then((settings) => { if (!cancelled) setState(ready(settings)); })
      .catch(() => { if (!cancelled) setState({ ...LOADING, status: 'failed' }); });
    return () => { cancelled = true; };
  }, [uid, attempt, setState]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, [setState]);

  const save = async (patch) => {
    if (state.status !== 'ready') throw new Error('ההגדרות עוד לא נטענו. נסה שוב בעוד רגע.');
    const next = { ...state.schedule, ...patch };
    setSaving(true);
    setState({ ...state, schedule: next });
    try {
      const saved = await saveNotifySchedule(next);
      if (saved) setState(ready(saved));
      // A copy for the user's other devices. The Worker's is the one that counts.
      setUserSetting(uid, 'notifications', { schedule: next }, true).catch(() => {});
    } catch (error) {
      setState(state);
      throw error;
    } finally {
      setSaving(false);
    }
  };

  return { ...state, saving, save, retry };
}
