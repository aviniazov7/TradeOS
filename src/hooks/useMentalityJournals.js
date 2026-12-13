import { useState, useEffect, useMemo } from 'react';
import { localDayKey } from '../utils/calculations';
import { findEntryForDay } from '../utils/mentalityJournalForm';
import {
  subscribeToUserCollection,
  seedUserCollection,
  addToUserCollection,
  updateUserDocument,
  deleteUserDocument,
  timestamp,
} from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useKeyedState } from './useKeyedState';

function seedBoth(uid) {
  const morning = seedUserCollection(uid, 'morningJournals');
  const evening = seedUserCollection(uid, 'eveningJournals');
  return {
    morning: morning.data,
    evening: evening.data,
    morningDone: !morning.loading,
    eveningDone: !evening.loading,
  };
}

export function useMentalityJournals() {
  const { user } = useAuth();
  const uid = user?.uid;
  // Loading ends once both collections have answered (data or error).
  const [snap, setSnap] = useKeyedState(uid, seedBoth);
  const morningEntries = snap.morning;
  const eveningEntries = snap.evening;
  const loading = !(snap.morningDone && snap.eveningDone);

  useEffect(() => {
    if (!uid) return undefined;

    const unsubMorning = subscribeToUserCollection(
      uid,
      'morningJournals',
      {},
      (data) => setSnap((s) => ({ ...s, morning: data, morningDone: true })),
      (error) => {
        console.error('Morning journals listener error:', error);
        setSnap((s) => ({ ...s, morningDone: true }));
      }
    );

    const unsubEvening = subscribeToUserCollection(
      uid,
      'eveningJournals',
      {},
      (data) => setSnap((s) => ({ ...s, evening: data, eveningDone: true })),
      (error) => {
        console.error('Evening journals listener error:', error);
        setSnap((s) => ({ ...s, eveningDone: true }));
      }
    );

    return () => {
      unsubMorning();
      unsubEvening();
    };
  }, [uid, setSnap]);

  const [todayStr, setTodayStr] = useState(() => localDayKey());

  // Update todayStr when date changes (midnight crossing)
  useEffect(() => {
    const checkDate = () => {
      const now = localDayKey();
      if (now !== todayStr) setTodayStr(now);
    };
    const interval = setInterval(checkDate, 60000);
    return () => clearInterval(interval);
  }, [todayStr]);

  // Today's entry by LOCAL day (see findEntryForDay: `date` first, else the
  // local day of createdAt; the newest edit wins over a duplicate).
  const todayMorning = useMemo(
    () => findEntryForDay(morningEntries, todayStr),
    [morningEntries, todayStr]
  );

  const todayEvening = useMemo(
    () => findEntryForDay(eveningEntries, todayStr),
    [eveningEntries, todayStr]
  );

  // Create-or-update for one local day. `id` (the entry being edited) wins;
  // otherwise the day's existing doc is updated, so saving twice never makes a
  // duplicate. Resolves with the doc id.
  const saveEntry = async (collectionName, entries, data, id) => {
    if (!user) throw new Error('No user');
    const existingId = id || findEntryForDay(entries, data.date)?.id;
    if (existingId) {
      await updateUserDocument(user.uid, collectionName, existingId, {
        ...data,
        updatedAt: timestamp(),
      });
      return existingId;
    }
    const ref = await addToUserCollection(user.uid, collectionName, {
      ...data,
      createdAt: timestamp(),
      updatedAt: timestamp(),
    });
    return ref?.id || null;
  };

  const saveMorningEntry = (data, id) => saveEntry('morningJournals', morningEntries, data, id);
  const saveEveningEntry = (data, id) => saveEntry('eveningJournals', eveningEntries, data, id);

  const deleteMorningEntry = async (id) => {
    if (!user) throw new Error('No user');
    await deleteUserDocument(user.uid, 'morningJournals', id);
  };

  const deleteEveningEntry = async (id) => {
    if (!user) throw new Error('No user');
    await deleteUserDocument(user.uid, 'eveningJournals', id);
  };

  return {
    morningEntries,
    eveningEntries,
    todayMorning,
    todayEvening,
    loading,
    saveMorningEntry,
    saveEveningEntry,
    deleteMorningEntry,
    deleteEveningEntry,
  };
}
