import { useEffect, useMemo } from 'react';
import {
  subscribeToUserCollection,
  seedUserCollection,
  addToUserCollection,
  addToUserCollectionBulk,
  updateUserDocument,
  deleteUserDocument,
  timestamp,
  dateToTimestamp,
  unsetField,
} from '../services/firestoreService';
import { getUsdRates, loadUsdRates } from '../services/fxService';
import { deleteTradeImages } from '../services/tradeImageService';
import { useAuth } from '../contexts/AuthContext';
import { useKeyedState } from './useKeyedState';
import { useUsdRates } from './useUsdRates';
import { computeTradeFields, usesContractMath } from '../utils/calculations';
import { buildStoredTrade } from '../utils/tradeDoc';
import {
  contractNotional, makeRateOn, rateYears, tradesInDollars, withDollarContract,
} from '../utils/tradeCurrency';
import { sanitizeCustomMap } from '../utils/customTradeFields';

/** Trades that are about to be saved, with their contracts in dollars. */
async function putInDollars(trades) {
  await Promise.all(rateYears(trades).map(loadUsdRates));
  const rateOn = makeRateOn(getUsdRates());
  return trades.map((trade) => withDollarContract(trade, rateOn));
}

export function useTrades(journalId = null) {
  const { user } = useAuth();
  const uid = user?.uid;
  // Keyed by user: a sign-out or account switch starts from that user's
  // cached rows (or empty and loading) in the same render.
  const [snap, setSnap] = useKeyedState(uid, (id) => seedUserCollection(id, 'trades'));
  const { data: stored, loading } = snap;
  // Every screen gets its trades here, so this is where an old trade in yen or
  // pounds becomes dollars.
  const rateOn = useUsdRates(stored);
  const allTrades = useMemo(() => tradesInDollars(stored, rateOn), [stored, rateOn]);

  // Subscribe to ALL trades once, filter client-side by journalId
  useEffect(() => {
    if (!uid) return undefined;
    return subscribeToUserCollection(
      uid,
      'trades',
      {},
      (data) => setSnap({ data, loading: false }),
      (error) => {
        console.error('Firestore trades listener error:', error);
        setSnap((s) => ({ ...s, loading: false }));
      }
    );
  }, [uid, setSnap]);

  // Client-side filter by journalId — instant switching, no re-subscription
  const trades = useMemo(() => {
    if (!journalId) return allTrades;
    return allTrades.filter((t) => t.journalId === journalId);
  }, [allTrades, journalId]);

  // Full document for a new trade: computed P&L fields + safe dates + journal
  // binding. Shared by the single-add and bulk-import paths so both write
  // identical documents.
  // Same document the public API writes (src/utils/tradeDoc.js). Dates are
  // turned into Firestore timestamps here; the Worker encodes the Dates itself.
  const buildTradeDoc = (tradeData) => {
    const stored = buildStoredTrade(tradeData, { journalId, now: new Date() });
    return {
      ...stored,
      createdAt: dateToTimestamp(stored.createdAt),
      updatedAt: timestamp(),
    };
  };

  const addTrade = async (tradeData) => {
    if (!user) throw new Error('No user');
    try {
      const [priced] = await putInDollars([tradeData]);
      await addToUserCollection(user.uid, 'trades', buildTradeDoc(priced));
    } catch (error) {
      console.error('Failed to add trade:', error);
      throw error;
    }
  };

  // Bulk insert for CSV import — batched Firestore writes (one round-trip per
  // 499 trades) instead of an awaited write per row, which made large imports
  // slow and failure-prone. onProgress(committedCount) fires per chunk.
  const addTradesBulk = async (tradesData, onProgress) => {
    if (!user) throw new Error('No user');
    try {
      return await addToUserCollectionBulk(
        user.uid,
        'trades',
        (await putInDollars(tradesData)).map(buildTradeDoc),
        onProgress
      );
    } catch (error) {
      console.error('Failed to bulk add trades:', error);
      throw error;
    }
  };

  const updateTrade = async (tradeId, tradeData) => {
    if (!user) throw new Error('No user');
    try {
      const hasCustom = Object.prototype.hasOwnProperty.call(tradeData, 'custom');
      const { custom, ...data } = tradeData;
      const [rest] = await putInDollars([data]);
      const { pnl, pnlPercent, rrRatio, netPnl, result } = computeTradeFields(rest);

      const isFutures = usesContractMath(rest);
      const notional = isFutures ? contractNotional(rest) : rest.entryPrice * rest.quantity;

      const cleaned = hasCustom ? sanitizeCustomMap(custom) : null;
      await updateUserDocument(user.uid, 'trades', tradeId, {
        ...rest,
        // An explicit empty custom removes the map. Omitting the key leaves
        // whatever the trade already stored (a save that never touched it).
        ...(hasCustom ? { custom: cleaned || unsetField() } : {}),
        pnl,
        pnlPercent,
        rrRatio,
        netPnl,
        result,
        positionSize: notional,
        margin: isFutures ? notional : notional / (rest.leverage || 1),
        updatedAt: timestamp(),
      });
    } catch (error) {
      console.error('Failed to update trade:', error);
      throw error;
    }
  };

  const deleteTrade = async (tradeId) => {
    if (!user) throw new Error('No user');
    try {
      await deleteUserDocument(user.uid, 'trades', tradeId);
      // Best-effort: drop legacy chart-screenshot docs too (separate
      // subcollection). Not awaited — a failure must not fail the delete.
      deleteTradeImages(user.uid, tradeId).catch((e) => console.warn('Trade screenshot cleanup failed:', e));
    } catch (error) {
      console.error('Failed to delete trade:', error);
      throw error;
    }
  };

  return { trades, loading, addTrade, addTradesBulk, updateTrade, deleteTrade };
}
