// Script for the landing page's TradeAI preview. The questions are the
// quick prompts the real coach offers (AICoachPanel), and every number in the
// answers comes from the public demo book, so the preview never shows a
// figure the demo journal does not have.

const money = (n) => `${n >= 0 ? '+' : '-'}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const pct = (n) => `${Math.round(n)}%`;
const tone = (n) => (n >= 0 ? 'profit' : 'loss');

// An answer is a list of parts: plain text, or a number shown left-to-right
// in a profit or loss colour. The preview types it out part by part.
const num = (text, t = 'neutral') => ({ n: text, tone: t });

// "פי 2.3 מהבאה אחריה, Breakout." Only when both made money; otherwise the
// ratio means nothing and the answer just recommends the leader.
function strategyCompare(best, second) {
  if (second && best.pnl > 0 && second.pnl > 0) {
    const ratio = Math.round((best.pnl / second.pnl) * 10) / 10;
    if (ratio >= 1.2) return ['פי ', num(String(ratio)), ' מהבאה אחריה, ', num(second.name), '.'];
  }
  return ['זו האסטרטגיה שכדאי לתת לה יותר מקום.'];
}

/** Characters in an answer, the unit the typing animation counts in. */
export function answerLength(parts) {
  return parts.reduce((s, p) => s + (typeof p === 'string' ? p.length : p.n.length), 0);
}

/**
 * Three exchanges built from a demo snapshot (demoSnapshot()). Each has the
 * question, the answer parts and a small bar chart ({ label, value }).
 */
export function buildCoachScript(snapshot) {
  const a = snapshot?.analytics;
  if (!a || !snapshot.count) return [];
  const script = [];

  // 1. Where am I losing the most? The worst bucket across timeframe,
  // strategy and pair (at least 3 trades, so one bad trade is not a pattern).
  const buckets = [
    ...a.byTimeframe.map((x) => ({ kind: 'tf', label: x.timeframe, pnl: x.pnl, n: x.total, wr: x.winRate, list: a.byTimeframe.map((y) => ({ label: y.timeframe, value: y.pnl })) })),
    ...a.byStrategy.map((x) => ({ kind: 'strategy', label: x.name, pnl: x.pnl, n: x.count, wr: x.winRate, list: a.byStrategy.map((y) => ({ label: y.name, value: y.pnl })) })),
    ...a.byPair.map((x) => ({ kind: 'pair', label: x.pair, pnl: x.pnl, n: x.total, wr: x.winRate, list: a.byPair.map((y) => ({ label: y.pair, value: y.pnl })) })),
  ].filter((b) => b.n >= 3 && b.label && b.label !== 'N/A');
  const worst = [...buckets].sort((x, y) => x.pnl - y.pnl)[0];
  if (worst) {
    const where = { tf: 'בטיים פריים ', strategy: 'באסטרטגיית ', pair: 'ב-' }[worst.kind];
    const others = worst.list.filter((x) => x.label !== worst.label).reduce((sum, x) => sum + x.value, 0);
    script.push({
      id: 'losses',
      q: 'איפה אני מפסיד הכי הרבה?',
      a: worst.pnl < 0
        ? [
          where, num(worst.label), ': ', num(money(worst.pnl), 'loss'), ` ב-${worst.n} עסקאות, רק `, num(pct(worst.wr)),
          ` הצלחה. ${{ tf: 'בשאר הטיים פריימים', strategy: 'בשאר האסטרטגיות', pair: 'בשאר הנכסים' }[worst.kind]} אתה ב-`,
          num(money(others), tone(others)), '. שם כדאי להקטין סיכון או לעצור עד שתבין מה שונה.',
        ]
        : ['אין אזור שנמצא בהפסד. הכי חלש הוא ', num(worst.label), ' עם ', num(money(worst.pnl), 'profit'), '.'],
      chart: [...worst.list].sort((x, y) => x.value - y.value).slice(0, 4),
    });
  }

  // 2. What is my most profitable instrument, next to the one traded most.
  const byPnl = [...a.byPair].sort((x, y) => y.pnl - x.pnl);
  const top = byPnl[0];
  const busiest = [...a.byPair].sort((x, y) => y.total - x.total)[0];
  if (top) {
    script.push({
      id: 'asset',
      q: 'מה הנכס הכי רווחי שלי?',
      a: [
        num(top.pair), ': ', num(money(top.pnl), tone(top.pnl)), ` מ-${top.total} עסקאות, `, num(pct(top.winRate)), ' הצלחה. ',
        ...(busiest && busiest.pair !== top.pair
          ? ['לעומת זאת, ב-', num(busiest.pair), ` עשית הכי הרבה עסקאות (${busiest.total}) והרווחת רק `, num(money(busiest.pnl), tone(busiest.pnl)), '.']
          : []),
      ],
      chart: byPnl.slice(0, 4).map((p) => ({ label: p.pair, value: p.pnl })),
    });
  }

  // 3. Which strategy works? The best setup by P&L.
  const strategies = [...a.byStrategy].sort((x, y) => y.pnl - x.pnl);
  const best = strategies[0];
  if (best) {
    script.push({
      id: 'strategy',
      q: 'איזו אסטרטגיה מצליחה?',
      a: [
        num(best.name), ' מובילה: ', num(money(best.pnl), tone(best.pnl)), ` מ-${best.count} עסקאות, `,
        num(pct(best.winRate)), ' הצלחה. ',
        ...strategyCompare(best, strategies[1]),
      ],
      chart: strategies.slice(0, 4).map((x) => ({ label: x.name, value: x.pnl })),
    });
  }
  return script;
}
