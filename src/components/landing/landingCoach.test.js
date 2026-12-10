import { describe, expect, it } from 'vitest';
import { buildPublicDemoTrades, demoSnapshot } from '../../utils/publicDemo';
import { answerLength, buildCoachScript } from './landingCoach';

const text = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.n)).join('');
const snapshot = demoSnapshot(buildPublicDemoTrades(), 'all');
const script = buildCoachScript(snapshot);

describe('buildCoachScript', () => {
  it('asks the real coach prompts, in order', () => {
    expect(script.map((s) => s.q)).toEqual([
      'איפה אני מפסיד הכי הרבה?',
      'מה הנכס הכי רווחי שלי?',
      'איזו אסטרטגיה מצליחה?',
    ]);
  });

  it('names the worst bucket with its real loss and trade count', () => {
    const a = snapshot.analytics;
    const all = [
      ...a.byTimeframe.map((x) => ({ label: x.timeframe, pnl: x.pnl, n: x.total })),
      ...a.byStrategy.map((x) => ({ label: x.name, pnl: x.pnl, n: x.count })),
      ...a.byPair.map((x) => ({ label: x.pair, pnl: x.pnl, n: x.total })),
    ].filter((b) => b.n >= 3);
    const worst = all.sort((x, y) => x.pnl - y.pnl)[0];
    const answer = text(script[0].a);
    expect(answer).toContain(worst.label);
    expect(answer).toContain(`-$${Math.abs(Math.round(worst.pnl)).toLocaleString('en-US')}`);
    expect(answer).toContain(`ב-${worst.n} עסקאות`);
    expect(script[0].chart.some((r) => r.label === worst.label && r.value === worst.pnl)).toBe(true);
  });

  it('names the most profitable instrument and the most traded one', () => {
    const pairs = snapshot.analytics.byPair;
    const top = [...pairs].sort((x, y) => y.pnl - x.pnl)[0];
    const busiest = [...pairs].sort((x, y) => y.total - x.total)[0];
    const answer = text(script[1].a);
    expect(answer.startsWith(top.pair)).toBe(true);
    if (busiest.pair !== top.pair) expect(answer).toContain(`(${busiest.total})`);
  });

  it('only compares strategies with a ratio that is true', () => {
    const s = [...snapshot.analytics.byStrategy].sort((x, y) => y.pnl - x.pnl);
    const answer = text(script[2].a);
    expect(answer.startsWith(s[0].name)).toBe(true);
    const m = answer.match(/פי ([\d.]+) מהבאה אחריה, (\S+)\./);
    if (m) {
      expect(m[2]).toBe(s[1].name);
      expect(Number(m[1])).toBeCloseTo(s[0].pnl / s[1].pnl, 1);
    }
  });

  it('counts characters for the typing animation', () => {
    expect(answerLength(['ab', { n: '+$1', tone: 'profit' }])).toBe(5);
    for (const s of script) expect(answerLength(s.a)).toBe(text(s.a).length);
  });

  it('has nothing to say about an empty book', () => {
    expect(buildCoachScript(null)).toEqual([]);
    expect(buildCoachScript(demoSnapshot([], 'all'))).toEqual([]);
  });
});
