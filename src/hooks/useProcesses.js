import { useEffect } from 'react';
import {
  subscribeToUserCollection,
  addToUserCollection,
  updateUserDocument,
  deleteUserDocument,
  timestamp,
} from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useKeyedState } from './useKeyedState';

export function useProcesses() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [snap, setSnap] = useKeyedState(uid, (id) => ({ data: [], loading: !!id }));
  const processes = snap.data;
  const { loading } = snap;

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeToUserCollection(
      uid,
      'processes',
      {},
      (data) => setSnap({ data, loading: false }),
      (error) => {
        console.error('Firestore processes listener error:', error);
        setSnap((s) => ({ ...s, loading: false }));
      }
    );
  }, [uid, setSnap]);

  const addProcess = async (data) => {
    if (!user) return;
    await addToUserCollection(user.uid, 'processes', {
      ...data,
      createdAt: timestamp(),
    });
  };

  const updateProcess = async (id, data) => {
    if (!user) return;
    await updateUserDocument(user.uid, 'processes', id, {
      ...data,
      updatedAt: timestamp(),
    });
  };

  const deleteProcess = async (id) => {
    if (!user) return;
    await deleteUserDocument(user.uid, 'processes', id);
  };

  return { processes, loading, addProcess, updateProcess, deleteProcess };
}
