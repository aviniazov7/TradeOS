import { useCallback, useEffect, useRef, useState } from 'react';
import { followR } from '../../../utils/replayEngine';
import { replayTradeRecord } from '../../../utils/replaySession';
import { tradeChart } from '../../../utils/replaySnapshot';

const NOTICEABLE_R = 0.1;

/**
 * Saves every closed trade to the backtest journal, and keeps its "how far
 * would it have gone" number up to date while the replay moves on.
 *
 * @param tags     { strategy, trigger } chosen in the panel
 * @param newsOf   ({ from, to }) → the economic news of a trade that was open between them
 * @param trades   the journal's trades, live
 * @param onSave   (record) → promise
 * @param onUpdate (id, fields) → promise
 * @returns { last, saved, failed, retry, clear, settle }
 */
export function useReplayTrades({ replay, runId, tags, newsOf, trades, onSave, onUpdate }) {
  const [last, setLast] = useState(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef({});
  useEffect(() => { latest.current = { tags, newsOf, trades, onSave, onUpdate }; });
  const written = useRef(new Map()); // trade id → potentialR in the account

  const save = useCallback((record) => {
    setLast(record);
    setFailed(false);
    written.current.set(record.replayId, record.potentialR);
    Promise.resolve(latest.current.onSave(record)).catch(() => setFailed(true));
  }, []);

  /** Write how far the last trades went on, when it changed enough to matter. */
  const settle = useCallback((follows = replay.snapshot().follows) => {
    for (const follow of follows) {
      const { trades: known, onUpdate: update } = latest.current;
      const trade = known.find((t) => t.replayId === follow.id);
      if (!trade) continue; // deleted, or not saved yet
      const r = Number(followR(follow).toFixed(2));
      const before = written.current.get(follow.id) ?? trade.potentialR ?? 0;
      if (r - before < NOTICEABLE_R) continue;
      written.current.set(follow.id, r);
      Promise.resolve(update(trade.id, { potentialR: r })).catch(() => written.current.set(follow.id, before));
    }
  }, [replay]);

  useEffect(() => replay.onChange(({ events = [], followed = [], decimals, clock }) => {
    if (followed.length) settle(followed);
    const closed = events.find((e) => e.type === 'closed');
    if (!closed) return;
    const { trade: position, follow } = closed;
    save(replayTradeRecord({
      position,
      follow,
      decimals,
      runId,
      symbol: replay.market.symbol,
      feed: replay.source.label,
      timeframe: position.timeframe,
      ...latest.current.tags,
      // Up to the end of the candle it closed in: the news of that candle may be what closed it.
      clock,
      news: latest.current.newsOf({ from: position.entryAt, to: clock }),
      chart: tradeChart({ tf: position.timeframe, entryAt: position.entryAt, exitAt: closed.at, decimals, candlesOf: replay.candles }),
    }));
  }), [replay, runId, save, settle]);

  // Leaving the replay: what was followed so far is still worth keeping.
  useEffect(() => () => settle(), [settle]);

  return {
    last,
    failed,
    saved: Boolean(last && trades.some((t) => t.replayId === last.replayId)),
    retry: useCallback(() => { if (last) save(last); }, [last, save]),
    clear: useCallback(() => setLast(null), []),
    settle,
  };
}
