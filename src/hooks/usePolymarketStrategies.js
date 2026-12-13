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

// Per-user Polymarket strategies — a saved rule-set (probability band,
// liquidity/volume floors, runway, smart-money requirement) that the scan tab
// runs against the live market board.
export function usePolymarketStrategies() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [snap, setSnap] = useKeyedState(uid, (id) => ({ data: [], loading: !!id }));
  const strategies = snap.data;
  const { loading } = snap;

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeToUserCollection(
      uid, 'polymarketStrategies', {},
      (data) => setSnap({ data, loading: false }),
      (e) => { console.error('polymarketStrategies listener error:', e); setSnap((s) => ({ ...s, loading: false })); },
    );
  }, [uid, setSnap]);

  const addStrategy = async (data) => {
    if (!user) return;
    await addToUserCollection(user.uid, 'polymarketStrategies', { ...data, createdAt: timestamp() });
  };

  const updateStrategy = async (id, data) => {
    if (!user) return;
    await updateUserDocument(user.uid, 'polymarketStrategies', id, { ...data, updatedAt: timestamp() });
  };

  const deleteStrategy = async (id) => {
    if (!user) return;
    await deleteUserDocument(user.uid, 'polymarketStrategies', id);
  };

  return { strategies, loading, addStrategy, updateStrategy, deleteStrategy };
}
