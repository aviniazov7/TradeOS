import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildPublicDemoTrades, demoSnapshot, DEMO_PERIODS, PUBLIC_DEMO_BALANCE } from './publicDemo';

const NOW = new Date('2026-12-09T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

describe('public demo book', () => {
  const trades = buildPublicDemoTrades(NOW.getTime());

  it('is the same on every load', () => {
    expect(buildPublicDemoTrades(NOW.getTime())).toEqual(trades);
  });

  it('holds 64 closed sample trades inside the last 120 days', () => {
    expect(trades).toHaveLength(64);
    for (const t of trades) {
      expect(t.status).toBe('closed');
      expect(t.demo).toBe(true);
      expect(['win', 'loss', 'breakeven']).toContain(t.result);
      expect(Math.sign(t.netPnl) === 1 ? 'win' : Math.sign(t.netPnl) === -1 ? 'loss' : 'breakeven').toBe(t.result);
      const age = NOW.getTime() - new Date(t.exitDate).getTime();
      expect(age).toBeGreaterThan(-DAY);
      expect(age).toBeLessThan(121 * DAY);
      expect(new Date(t.entryDate).getTime()).toBeLessThan(new Date(t.exitDate).getTime());
    }
  });

  it('prices the stop and exit on the right side for each direction', () => {
    for (const t of trades) {
      if (t.direction === 'long') expect(t.stopLoss).toBeLessThan(t.entryPrice);
      else expect(t.stopLoss).toBeGreaterThan(t.entryPrice);
    }
  });

  it('ends in profit with a real drawdown, like a believable account', () => {
    const s = demoSnapshot(trades, 'all', NOW);
    expect(s.count).toBe(64);
    expect(s.net).toBeGreaterThan(0);
    expect(s.balance).toBeCloseTo(PUBLIC_DEMO_BALANCE + s.net, 6);
    expect(s.profitFactor).toBeGreaterThan(1);
    expect(s.winRate).toBeGreaterThan(35);
    expect(s.winRate).toBeLessThan(70);
    expect(s.maxDrawdown.maxDrawdownAbs).toBeGreaterThan(300);
    expect(s.maxDrawdown.maxDrawdownPct).toBeGreaterThan(2);
    expect(s.equity).toHaveLength(65);
    expect(s.equityChart).toHaveLength(64);
    expect(s.equityChart[0].date).toMatch(/^\d{2}\/\d{2}$/);
    expect(s.analytics.byPair.length).toBeGreaterThan(3);
  });

  it('narrows each period and starts its curve from the balance before it', () => {
    const all = demoSnapshot(trades, 'all', NOW);
    const month = demoSnapshot(trades, 'month', NOW);
    const week = demoSnapshot(trades, 'week', NOW);
    expect(month.count).toBeLessThan(all.count);
    expect(week.count).toBeLessThanOrEqual(month.count);
    expect(month.balance).toBeCloseTo(all.balance, 6);
    expect(month.equity[0].balance).toBeCloseTo(all.balance - month.net, 6);
    expect(DEMO_PERIODS.map((p) => p.id)).toEqual(['week', 'month', 'all']);
  });

  it('handles an empty period without throwing', () => {
    const s = demoSnapshot([], 'all', NOW);
    expect(s.count).toBe(0);
    expect(s.profitFactor).toBeNull();
    expect(s.balance).toBe(PUBLIC_DEMO_BALANCE);
  });

  it('does not touch Firebase or any service', () => {
    const src = readFileSync(fileURLToPath(new URL('./publicDemo.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/firebase|services\//);
  });
});
