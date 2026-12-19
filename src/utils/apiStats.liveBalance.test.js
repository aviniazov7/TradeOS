import { describe, expect, it } from 'vitest';
import { computeApiStats } from './apiStats';

const NOW = new Date('2026-06-15T12:00:00.000Z');

const trade = (over) => ({
  status: 'closed',
  result: 'win',
  direction: 'long',
  entryPrice: 100,
  exitPrice: 110,
  quantity: 1,
  netPnl: 0,
  pnl: 0,
  entryDate: '2026-06-01T10:00:00.000Z',
  exitDate: '2026-06-01T12:00:00.000Z',
  ...over,
});

const trades = [
  trade({ netPnl: 100, pnl: 100, entryDate: '2026-05-10T10:00:00.000Z', exitDate: '2026-05-10T12:00:00.000Z' }),
  trade({ netPnl: -40, pnl: -40, result: 'loss', exitPrice: 96 }),
  trade({ status: 'open', exitPrice: 0, netPnl: 0, pnl: 0 }),
];

describe('computeApiStats with a live wallet', () => {
  it('keeps the saved opening balance when there is no wallet', () => {
    const stats = computeApiStats(trades, 0, { now: NOW });
    expect(stats.initialBalance).toBe(0);
    expect(stats.startBalance).toBe(0);
    expect(stats.currentBalance).toBe(60);
  });

  it('makes currentBalance equal the wallet for period=all', () => {
    const stats = computeApiStats(trades, 0, { now: NOW, liveBalance: 1419.96 });
    expect(stats.initialBalance).toBe(0);
    expect(stats.startBalance).toBeCloseTo(1359.96);
    expect(stats.currentBalance).toBeCloseTo(1419.96);
    expect(stats.totalPnl).toBe(60);
  });

  it('opens a period at the wallet minus later closed P&L', () => {
    const stats = computeApiStats(trades, 0, { now: NOW, period: 'month', liveBalance: 1419.96 });
    expect(stats.totalPnl).toBe(-40);
    expect(stats.startBalance).toBeCloseTo(1459.96);
    expect(stats.currentBalance).toBeCloseTo(1419.96);
  });

  it('uses the saved opening balance for returnPercent when one is set', () => {
    const withWallet = computeApiStats(trades, 1000, { now: NOW, liveBalance: 1419.96 });
    const saved = computeApiStats(trades, 1000, { now: NOW });
    expect(withWallet.initialBalance).toBe(1000);
    expect(withWallet.returnPercent).toBeCloseTo(saved.returnPercent);
    expect(withWallet.currentBalance).toBeCloseTo(1419.96);
  });

  it('ignores a wallet that is not a finite number', () => {
    const stats = computeApiStats(trades, 0, { now: NOW, liveBalance: Number.NaN });
    expect(stats.currentBalance).toBe(60);
  });
});
